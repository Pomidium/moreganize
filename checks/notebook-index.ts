import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { append, materialize, pen, type Op, type State } from '../kernel/log.ts';
import { titleOf } from '../kernel/find.ts';
import {
  handoutsForSheet,
  indexNotebookSheets,
  placedItemsBySheet,
  type PlacedSheetItem,
  type SheetHandout,
} from '../kernel/notebookIndex.ts';

const ITEM_COUNT = 4500;
const NOTEBOOK_PAGES = 40;
const OTHER_SHEETS = 80;
const INK_PER_SHEET = 160;
const PINNED_COUNT = 160;
const RUNS = 15;

const cleanLabel = (text: string) =>
  text.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();

function buildFixture(): { state: State; pages: string[] } {
  const p = pen('bench');
  const ops: Op[] = [];
  const pages: string[] = [];

  for (let i = 0; i < NOTEBOOK_PAGES; i++) {
    const id = `sheet:nb:${i}`;
    pages.push(id);
    ops.push({ op: 'add', node: { id, kind: 'board', title: `Page ${i + 1}`, text: '', meta: {} } });
    for (let s = 0; s < INK_PER_SHEET; s++) {
      ops.push({ op: 'set', node: id, field: `ink:e${s}`, value: '{"type":"freedraw"}' });
    }
  }

  for (let i = 0; i < OTHER_SHEETS; i++) {
    const id = `sheet:other:${i}`;
    ops.push({ op: 'add', node: { id, kind: 'board', title: `Other ${i}`, text: '', meta: {} } });
    for (let s = 0; s < INK_PER_SHEET; s++) {
      ops.push({ op: 'set', node: id, field: `ink:o${s}`, value: '{"type":"freedraw"}' });
    }
  }

  for (let i = 0; i < ITEM_COUNT; i++) {
    const id = `item:${i}`;
    const kind = i % 3 === 0 ? 'file' : i % 3 === 1 ? 'scan' : 'note';
    const meta: Record<string, string> = kind === 'note' ? {} : { name: `doc-${i}.pdf` };
    ops.push({
      op: 'add',
      node: { id, kind, title: `Item ${i}`, text: '', meta },
    });
    ops.push({ op: 'set', node: id, field: 'added', value: String(1700000000000 + i) });
    ops.push({ op: 'set', node: id, field: 'workflow', value: 'Reference' });
    if (i < PINNED_COUNT) {
      const target = pages[i % NOTEBOOK_PAGES];
      ops.push({ op: 'set', node: id, field: 'at:' + target, value: `${(i * 37) % 600},${(i * 53) % 800}` });
    }
  }

  const state = materialize(append(new Map(), ...ops.map((op) => p('user', op))));
  return { state, pages };
}

/** Baseline: original notebookPDF.ts per-sheet full scan of state.fields. */
function baselinePdfPlaced(state: State, pages: readonly string[]): Map<string, PlacedSheetItem[]> {
  const out = new Map<string, PlacedSheetItem[]>();
  for (const pageId of pages) {
    const key = 'at:' + pageId;
    const items: PlacedSheetItem[] = [];
    for (const [id, fields] of state.fields) {
      const at = fields.get(key);
      if (!at) continue;
      const node = state.nodes.get(id);
      if (!node) continue;
      const [x, y] = at.split(',').map(Number);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const title = cleanLabel(titleOf(state, node) || node.meta.name || node.title || id);
      const filename = cleanLabel(node.meta.name ?? '');
      const label =
        filename && filename.toLowerCase() !== title.toLowerCase() ? `${title} (${filename})` : title;
      items.push({ x, y, label });
    }
    items.sort((a, b) => a.y - b.y || a.x - b.x || a.label.localeCompare(b.label));
    if (items.length) out.set(pageId, items);
  }
  return out;
}

/** Baseline: original Contents.tsx full field-entry scan across every node (including ink:*). */
function baselineContentsHandouts(state: State, pages: readonly string[]): Map<string, SheetHandout[]> {
  const pageSet = new Set(pages);
  const byPage = new Map<string, SheetHandout[]>();
  for (const [id, fields] of state.fields) {
    const node = state.nodes.get(id);
    if (!node) continue;
    for (const [k, v] of fields) {
      if (!v || !k.startsWith('at:')) continue;
      const target = k.slice(3);
      if (!pageSet.has(target)) continue;
      const list = byPage.get(target) ?? [];
      list.push({ id, title: titleOf(state, node) || '(untitled)', kind: node.kind });
      byPage.set(target, list);
    }
  }
  for (const list of byPage.values()) {
    list.sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }),
    );
  }
  return byPage;
}

function measure(fn: () => unknown): { medianMs: number; meanMs: number } {
  fn(); // warmup
  fn();
  const times: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const medianMs = times[Math.floor(times.length / 2)];
  const meanMs = times.reduce((s, x) => s + x, 0) / times.length;
  return { medianMs, meanMs };
}

const { state, pages } = buildFixture();

// Verify exact output equivalence first
const pdfBeforeRes = baselinePdfPlaced(state, pages);
const pdfAfterRes = placedItemsBySheet(state, pages);
assert.deepEqual(pdfAfterRes, pdfBeforeRes, 'PDF placed items must match baseline exactly');

const contentsBeforeRes = baselineContentsHandouts(state, pages);
const contentsAfterRes = (() => {
  const { placements } = indexNotebookSheets(state, pages, { includeHandwriting: true });
  const out = new Map<string, SheetHandout[]>();
  for (const pageId of pages) {
    const h = handoutsForSheet(state, placements.get(pageId));
    if (h.length) out.set(pageId, h);
  }
  return out;
})();
assert.deepEqual(contentsAfterRes, contentsBeforeRes, 'Contents handouts must match baseline exactly');

const pdfBefore = measure(() => baselinePdfPlaced(state, pages));
const pdfAfter = measure(() => placedItemsBySheet(state, pages));

const contentsBefore = measure(() => baselineContentsHandouts(state, pages));
const contentsAfter = measure(() => {
  const { placements } = indexNotebookSheets(state, pages, { includeHandwriting: true });
  for (const pageId of pages) handoutsForSheet(state, placements.get(pageId));
});

const fmt = (n: number) => n.toFixed(2);
console.log(`Fixture: ${state.nodes.size} nodes, ${pages.length} notebook sheets, ${INK_PER_SHEET} ink fields/sheet, ${PINNED_COUNT} pinned items (${RUNS} runs)`);
console.log(
  `notebookPDF placements: before=${fmt(pdfBefore.medianMs)}ms  after=${fmt(pdfAfter.medianMs)}ms  speedup=${(pdfBefore.medianMs / pdfAfter.medianMs).toFixed(1)}x`,
);
console.log(
  `Contents handouts:      before=${fmt(contentsBefore.medianMs)}ms  after=${fmt(contentsAfter.medianMs)}ms  speedup=${(contentsBefore.medianMs / contentsAfter.medianMs).toFixed(1)}x`,
);

assert.ok(pdfAfter.medianMs < pdfBefore.medianMs, 'Expected PDF placement indexing to be faster than per-sheet scan');
assert.ok(contentsAfter.medianMs < contentsBefore.medianMs, 'Expected Contents indexing to be faster than full ink-field scan');
