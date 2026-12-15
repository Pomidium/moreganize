import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {append,materialize,pen,type Event,type Log,type Node,type Op} from '../kernel/log.ts';
import {capture,membership,organize} from '../kernel/organizer.ts';

const VISIBLE_COUNT = 5200;
const NOTEBOOK_COUNT = 60;
const SHEETS_PER_NOTEBOOK = 5;
const CLOCK = new Date(2026, 8, 20, 15, 0, 0, 0).getTime(); // 2026-09-20 15:00 local

const KINDS = ['note', 'scan', 'file', 'email', 'assignment', 'handwriting'] as const;
const COURSES = ['biology', 'chemistry', 'physics', 'algebra', 'history', 'english', 'computer-science'];
const TOPICS = ['lab-notes', 'reading', 'review', 'project-plan', 'meeting', 'outline'];
const PROJECTS = ['Alpha', 'Beta', 'Travel', 'Research', 'Quarterly', 'Home', 'Reading List', 'Archive', 'Design', 'Sprint'];
const WORKFLOWS = ['Inbox', 'Next', 'Waiting', 'Reference'] as const;
const TEXTS = [
  'Unit 3 Chapter 7: cellular respiration and glycolysis overview for lab quiz.',
  'Stoichiometry worksheet with limiting reactant and molar mass problems.',
  'Quarterly budget notes, vendor follow-up, and schedule milestones.',
  'Meeting summary with action items, blockers, and next steps for release.',
  'Kinematics equations for velocity, acceleration, and displacement graphs.',
  'Draft outline for history essay on treaty negotiations and primary sources.',
  'Binary search tree traversal notes and recursion complexity analysis.',
  'Quick reminder to confirm appointment and gather receipts before Friday.',
];

function buildDataset(seedPrefix: string): {log: Log; next: ReturnType<typeof pen>; sampleIds: {undated: string; dated: string; notebook: string; sheet: string}} {
  const p = pen(seedPrefix);
  const events: Event[] = [];
  const push = (op: Op, actor: 'user' | 'source' = 'user', batch?: string) => {
    events.push(p(actor, op, batch));
  };

  let undated = '';
  let dated = '';
  let notebook = '';
  let sheet = '';

  const nonNotebookCount = VISIBLE_COUNT - NOTEBOOK_COUNT;
  for (let i = 0; i < nonNotebookCount; i++) {
    const id = `${seedPrefix}:item:${i}`;
    const kind = KINDS[i % KINDS.length];
    const title = `${kind[0].toUpperCase()}${kind.slice(1)} item ${i} ${TOPICS[i % TOPICS.length]}`;
    const text = `${TEXTS[i % TEXTS.length]} Ref token-${i}.`;
    const meta: Record<string, string> = {};
    if (kind === 'email') meta.sender = `sender${i % 40}@example.test`;
    if (kind === 'file' || kind === 'scan') meta.name = `doc-${i}.pdf`;
    if (i % 7 === 0) meta.location = `Room ${(i % 20) + 1}`;
    if (i % 9 === 0) meta.date = '2026-09-10';

    const node: Node = {id, kind, title, text, meta};
    push({op: 'add', node}, 'source');
    push({op: 'set', node: id, field: 'added', value: String(CLOCK - (i % 120) * 3600_000)});

    if (i % 3 !== 0) {
      const wf = WORKFLOWS[i % WORKFLOWS.length];
      push({op: 'set', node: id, field: 'workflow', value: wf});
    }

    // Due dates: mix of overdue, today, tomorrow/week, later, and undated
    const dueMod = i % 10;
    if (dueMod === 0) {
      push({op: 'set', node: id, field: 'due', value: String(CLOCK - 3600_000 * ((i % 48) + 1))}); // overdue
    } else if (dueMod === 1) {
      push({op: 'set', node: id, field: 'due', value: String(CLOCK + 3600_000 * 2)}); // today
      if (!dated) dated = id;
    } else if (dueMod === 2) {
      push({op: 'set', node: id, field: 'due', value: String(CLOCK + 86400_000 * 2)}); // this week
    } else if (dueMod === 3) {
      push({op: 'set', node: id, field: 'due', value: String(CLOCK + 86400_000 * 14)}); // later
    } else if (!undated && i % 3 === 0) {
      undated = id;
    }

    if (i % 11 === 0) push({op: 'set', node: id, field: 'done', value: '1'});
    if (i % 29 === 0) push({op: 'set', node: id, field: 'dismissed', value: '1'});
    if (i % 4 === 0) push({op: 'tag', node: id, tag: 'course/' + COURSES[i % COURSES.length]});
    if (i % 5 === 0) push({op: 'tag', node: id, tag: 'topic/' + TOPICS[i % TOPICS.length]});
    if (i % 6 === 0) {
      for (const op of membership([id], PROJECTS[i % PROJECTS.length])) push(op);
      if (i % 12 === 0) {
        for (const op of membership([id], PROJECTS[(i + 3) % PROJECTS.length])) push(op);
      }
    }
    if (i > 0 && i % 25 === 0) {
      push({op: 'link', from: id, label: 'related', to: `${seedPrefix}:item:${i - 1}`});
    }
  }

  // Notebooks + hidden sheet boards with pageTitle, section, and Excalidraw ink elements
  for (let nb = 0; nb < NOTEBOOK_COUNT; nb++) {
    const nbId = `${seedPrefix}:nb:${nb}`;
    if (!notebook) notebook = nbId;
    push({op: 'add', node: {id: nbId, kind: 'notebook', title: `Notebook ${nb}`, text: '', meta: {}}}, 'source');
    push({op: 'set', node: nbId, field: 'added', value: String(CLOCK - nb * 1000)});
    push({op: 'tag', node: nbId, tag: 'course/' + COURSES[nb % COURSES.length]});

    for (let s = 0; s < SHEETS_PER_NOTEBOOK; s++) {
      const sheetId = `${seedPrefix}:sheet:${nb}:${s}`;
      if (!sheet) sheet = sheetId;
      push({op: 'add', node: {id: sheetId, kind: 'board', title: `Page ${s + 1}`, text: '', meta: {notebook: nbId}}}, 'source');
      push({op: 'set', node: sheetId, field: 'pageTitle', value: `Lecture ${nb}-${s}`});
      push({op: 'set', node: sheetId, field: 'section', value: `Unit ${s + 1}`});
      // Typed Excalidraw text element
      push({
        op: 'set',
        node: sheetId,
        field: `ink:txt-${nb}-${s}`,
        value: JSON.stringify({id: `txt-${nb}-${s}`, type: 'text', text: `CanvasTerm-${nb}-${s} summary`, isDeleted: false}),
      });
      // Freedraw stroke element (should not pollute text)
      push({
        op: 'set',
        node: sheetId,
        field: `ink:stroke-${nb}-${s}`,
        value: JSON.stringify({id: `stroke-${nb}-${s}`, type: 'freedraw', points: [[0, 0], [10, 12], [20, 25]], isDeleted: false}),
      });
    }
  }

  const log = append(new Map(), ...events);
  return {log, next: p, sampleIds: {undated, dated, notebook, sheet}};
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function verifyInvariants(res: ReturnType<typeof organize>, expectedVisible: number) {
  const all = res.groups.get('All items')!;
  assert.equal(all.length, expectedVisible, `Expected ${expectedVisible} visible items, got ${all.length}`);
  const stageTotal =
    res.groups.get('Inbox')!.length +
    res.groups.get('Next')!.length +
    res.groups.get('Waiting')!.length +
    res.groups.get('Reference')!.length +
    res.groups.get('Done')!.length;
  assert.equal(stageTotal, expectedVisible, 'Stage + Done counts must equal All items');
  const today = res.groups.get('Today')!;
  for (const item of today) {
    assert.equal(item.done, false);
    assert.equal(item.today, true);
    assert.ok(item.status === 'Overdue' || item.status === 'Today');
  }
}

function run() {
  // 1. Cold benchmark: 5 completely fresh datasets/states (distinct Node instances)
  const coldTimes: number[] = [];
  let base!: ReturnType<typeof buildDataset>;
  let baseState!: ReturnType<typeof materialize>;
  let baseRes!: ReturnType<typeof organize>;

  for (let r = 0; r < 5; r++) {
    const ds = buildDataset(`cold${r}`);
    const st = materialize(ds.log);
    const t0 = performance.now();
    const res = organize(st, CLOCK);
    const dt = performance.now() - t0;
    coldTimes.push(dt);
    verifyInvariants(res, VISIBLE_COUNT);
    if (r === 4) {
      base = ds;
      baseState = st;
      baseRes = res;
    }
  }

  // 2. Clock refresh benchmark: 15 ticks (+30s each) on the same state
  const clockTimes: number[] = [];
  let tickClock = CLOCK;
  for (let r = 0; r < 15; r++) {
    tickClock += 30_000;
    const t0 = performance.now();
    const res = organize(baseState, tickClock);
    const dt = performance.now() - t0;
    clockTimes.push(dt);
    verifyInvariants(res, VISIBLE_COUNT);
  }

  // Verify clock jump across local midnight updates Today & status
  const twoDaysLater = CLOCK + 86400_000 * 2 + 3600_000;
  const futureRes = organize(baseState, twoDaysLater);
  verifyInvariants(futureRes, VISIBLE_COUNT);
  assert.notEqual(
    futureRes.groups.get('Today')!.length,
    baseRes.groups.get('Today')!.length,
    'Clock jump across days should update Today count',
  );

  // 3. Single item change benchmark: 15 single-item mutations materialized via real log
  const editTimes: number[] = [];
  let curLog = base.log;
  const p = base.next;
  let expectedCount = VISIBLE_COUNT;
  for (let r = 0; r < 15; r++) {
    const targetId = `cold4:item:${r + 1}`;
    const ops: Op[] =
      r % 3 === 0
        ? [{op: 'set', node: targetId, field: 'title', value: `Edited title ${r}`}]
        : r % 3 === 1
          ? membership([targetId], `TempProj${r % 4}`)
          : [{op: 'set', node: targetId, field: 'done', value: '1'}];
    const batch = `edit:${r}`;
    curLog = append(curLog, ...ops.map(op => p('user', op, batch)));
    const nextState = materialize(curLog);
    const t0 = performance.now();
    const res = organize(nextState, tickClock);
    const dt = performance.now() - t0;
    editTimes.push(dt);
    verifyInvariants(res, expectedCount);

    // Spot-check that the edit actually propagated
    const found = res.groups.get('All items')!.find(i => i.id === targetId)!;
    if (r % 3 === 0) assert.equal(found.title, `Edited title ${r}`);
    else if (r % 3 === 1) assert.ok(found.names.includes(`TempProj${r % 4}`));
    else assert.equal(found.done, true);
  }

  // Verify capture + undo (revert) updates counts accurately
  const capId = 'cold4:captured:1';
  const capBatch = 'cap:1';
  const withCap = append(curLog, ...capture(capId, 'Bench captured task', tickClock).map(op => p('user', op, capBatch)));
  const capRes = organize(materialize(withCap), tickClock);
  verifyInvariants(capRes, expectedCount + 1);
  assert.ok(capRes.groups.get('Inbox')!.some(i => i.id === capId));

  const reverted = append(withCap, p('user', {op: 'revert', batch: capBatch}));
  const revRes = organize(materialize(reverted), tickClock);
  verifyInvariants(revRes, expectedCount);
  assert.ok(!revRes.groups.get('All items')!.some(i => i.id === capId));

  // Verify notebook sheet typed Excalidraw text is in parent notebook search (not freedraw)
  const nbItem = revRes.groups.get('All items')!.find(i => i.id === base.sampleIds.notebook)!;
  assert.ok(nbItem.search.includes('canvasterm-0-0 summary'), 'Expected Excalidraw typed text in notebook search');
  assert.ok(!nbItem.search.includes('freedraw'), 'Freedraw stroke metadata must not pollute notebook search');

  // Verify implicit workflow fix: adding a project keeps undated work in Inbox
  const impId = 'cold4:implicit:1';
  const withImp = append(
    reverted,
    p('source', {op: 'add', node: {id: impId, kind: 'note', title: 'Implicit inbox item', text: '', meta: {}}}),
    ...membership([impId], 'Alpha').map(op => p('user', op)),
  );
  const impRes = organize(materialize(withImp), tickClock);
  assert.ok(impRes.groups.get('Inbox')!.some(i => i.id === impId), 'Project membership must not hide undated work from Inbox');
  assert.ok(impRes.groups.get('Project Alpha')!.some(i => i.id === impId));

  console.log(`Dataset: ${VISIBLE_COUNT} visible items + ${NOTEBOOK_COUNT * SHEETS_PER_NOTEBOOK} notebook sheets (${VISIBLE_COUNT + NOTEBOOK_COUNT * SHEETS_PER_NOTEBOOK} nodes)`);
  console.log(`Cold median:          ${median(coldTimes).toFixed(2)} ms  (runs: ${coldTimes.map(n => n.toFixed(1)).join(', ')})`);
  console.log(`Clock refresh median: ${median(clockTimes).toFixed(2)} ms  (runs: ${clockTimes.map(n => n.toFixed(1)).join(', ')})`);
  console.log(`Single edit median:   ${median(editTimes).toFixed(2)} ms  (runs: ${editTimes.map(n => n.toFixed(1)).join(', ')})`);
}

run();
