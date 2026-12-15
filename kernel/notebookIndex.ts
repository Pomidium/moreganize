import type { Node, State } from './log.ts';
import { titleOf } from './find.ts';

const AT_PREFIX = 'at:';

export type SheetPlacement = {
  id: string;
  node: Node;
  rawPos: string;
};

export type SheetHandout = {
  id: string;
  title: string;
  kind: string;
};

export type PlacedSheetItem = {
  x: number;
  y: number;
  label: string;
};

export type NotebookSheetIndex = {
  placements: Map<string, SheetPlacement[]>;
  handwriting: Map<string, string[]>;
};

const cleanLabel = (text: string) =>
  text.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Single-pass pure index of all pinned placements (and optionally indexed handwriting)
 * across a notebook's sheets. Adapts per-node lookup to min(fields.size, pageCount)
 * so sheets with many ink:* fields do not cause unnecessary scans.
 */
export function indexNotebookSheets(
  state: State,
  pageIds: readonly string[],
  options?: { includeHandwriting?: boolean },
): NotebookSheetIndex {
  const placements = new Map<string, SheetPlacement[]>();
  const handwriting = new Map<string, string[]>();
  if (!pageIds.length) return { placements, handwriting };

  const pageSet = new Set(pageIds);
  const uniquePages = [...pageSet];
  const pageKeys = uniquePages.map(id => AT_PREFIX + id);
  const pageCount = uniquePages.length;
  const includeHandwriting = !!options?.includeHandwriting;

  const pushPlacement = (pageId: string, id: string, node: Node, rawPos: string) => {
    let list = placements.get(pageId);
    if (!list) {
      list = [];
      placements.set(pageId, list);
    }
    list.push({ id, node, rawPos });
  };

  for (const [id, fields] of state.fields) {
    if (!fields.size) continue;
    const node = state.nodes.get(id);
    if (!node) continue;

    if (fields.size <= pageCount) {
      for (const [k, v] of fields) {
        if (!v || !k.startsWith(AT_PREFIX)) continue;
        const target = k.slice(AT_PREFIX.length);
        if (!pageSet.has(target)) continue;
        pushPlacement(target, id, node, v);
      }
    } else {
      for (let i = 0; i < pageCount; i++) {
        const v = fields.get(pageKeys[i]);
        if (!v) continue;
        pushPlacement(uniquePages[i], id, node, v);
      }
    }

    if (includeHandwriting && node.kind === 'handwriting') {
      const raw = fields.get('inkSource');
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as unknown;
          const target = Array.isArray(parsed) && typeof parsed[0] === 'string' ? parsed[0] : '';
          if (target && pageSet.has(target)) {
            const text = (node.text || titleOf(state, node)).replace(/\s+/g, ' ').trim();
            if (text) {
              let list = handwriting.get(target);
              if (!list) {
                list = [];
                handwriting.set(target, list);
              }
              list.push(text);
            }
          }
        } catch { /* ignore invalid inkSource */ }
      }
    }
  }

  return { placements, handwriting };
}

/** Format and sort pinned handouts for a single sheet (Contents drawer order & fallback). */
export function handoutsForSheet(
  state: State,
  raw: readonly SheetPlacement[] | undefined,
): SheetHandout[] {
  if (!raw?.length) return [];
  const items: SheetHandout[] = raw.map(({ id, node }) => ({
    id,
    title: titleOf(state, node) || '(untitled)',
    kind: node.kind,
  }));
  items.sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }),
  );
  return items;
}

/** Single-pass handouts index for all sheets of a notebook. */
export function handoutsBySheet(
  state: State,
  pageIds: readonly string[],
): Map<string, SheetHandout[]> {
  const { placements } = indexNotebookSheets(state, pageIds);
  const out = new Map<string, SheetHandout[]>();
  for (const [pageId, list] of placements) {
    const items = handoutsForSheet(state, list);
    if (items.length) out.set(pageId, items);
  }
  return out;
}

/** Format, filter (finite x,y), and spatially sort placed items for PDF export. */
export function placedItemsForSheet(
  state: State,
  raw: readonly SheetPlacement[] | undefined,
): PlacedSheetItem[] {
  if (!raw?.length) return [];
  const items: PlacedSheetItem[] = [];
  for (const { id, node, rawPos } of raw) {
    const [x, y] = rawPos.split(',').map(Number);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const title = cleanLabel(titleOf(state, node) || node.meta.name || node.title || id);
    const filename = cleanLabel(node.meta.name ?? '');
    const label =
      filename && filename.toLowerCase() !== title.toLowerCase() ? `${title} (${filename})` : title;
    items.push({ x, y, label });
  }
  items.sort((a, b) => a.y - b.y || a.x - b.x || a.label.localeCompare(b.label));
  return items;
}

/** Single-pass placed items index for all sheets of a notebook (PDF export). */
export function placedItemsBySheet(
  state: State,
  pageIds: readonly string[],
): Map<string, PlacedSheetItem[]> {
  const { placements } = indexNotebookSheets(state, pageIds);
  const out = new Map<string, PlacedSheetItem[]>();
  for (const [pageId, list] of placements) {
    const items = placedItemsForSheet(state, list);
    if (items.length) out.set(pageId, items);
  }
  return out;
}
