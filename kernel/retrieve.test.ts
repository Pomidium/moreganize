import { test } from 'node:test';
import assert from 'node:assert/strict';
import { append, materialize, pen, type Op } from './log.ts';
import { clean, membership, organize } from './organizer.ts';
import { retrieve, type Retrievable } from './retrieve.ts';

const CLOCK = new Date(2026, 8, 20, 15, 0, 0, 0).getTime(); // 2026-09-20 15:00 local
const p = pen('retrieve-test');

type Seed = {
  id: string;
  title: string;
  kind?: string;
  text?: string;
  added?: number;
  workflow?: string;
  done?: boolean;
  dismissed?: boolean;
  due?: number;
  projects?: string[];
  tags?: string[];
};

function buildAll(seeds: Seed[], clock = CLOCK) {
  const ops: Op[] = [];
  for (const s of seeds) {
    ops.push({
      op: 'add',
      node: { id: s.id, title: s.title, kind: s.kind ?? 'note', text: s.text ?? '', meta: {} },
    });
    if (s.added !== undefined) ops.push({ op: 'set', node: s.id, field: 'added', value: String(s.added) });
    if (s.workflow) ops.push({ op: 'set', node: s.id, field: 'workflow', value: s.workflow });
    if (s.done) ops.push({ op: 'set', node: s.id, field: 'done', value: '1' });
    if (s.dismissed) ops.push({ op: 'set', node: s.id, field: 'dismissed', value: '1' });
    if (s.due !== undefined) ops.push({ op: 'set', node: s.id, field: 'due', value: String(s.due) });
    for (const proj of s.projects ?? []) ops.push(...membership([s.id], proj));
    for (const tag of s.tags ?? []) ops.push({ op: 'tag', node: s.id, tag });
  }
  const state = materialize(append(new Map(), ...ops.map(op => p('user', op))));
  return organize(state, clock).groups.get('All items')!;
}

test('empty/whitespace query returns shallow copy in original order without mutating input', () => {
  const all = buildAll([
    { id: 'a', title: 'First', added: CLOCK - 1000 },
    { id: 'b', title: 'Second', added: CLOCK },
  ]);
  const snapshot = all.map(x => x.id);
  const r1 = retrieve(all, '', CLOCK);
  const r2 = retrieve(all, '   \t\n  ', CLOCK);
  assert.notEqual(r1, all);
  assert.deepEqual(r1.map(x => x.id), snapshot);
  assert.deepEqual(r2.map(x => x.id), snapshot);
  assert.deepEqual(all.map(x => x.id), snapshot);
});

test('all-term unstructured substring matching on row.search and CJK/Kana preservation', () => {
  const all = buildAll([
    { id: '1', title: 'Calculus Midterm', text: 'review integration by parts', added: CLOCK - 10 },
    { id: '2', title: '家族の予定', text: '旅行の準備', added: CLOCK - 20 },
    { id: '3', title: 'がっこう', text: '学校メモ', added: CLOCK - 30 },
    { id: '4', title: 'かっこう', text: '鳥のメモ', added: CLOCK - 40 },
  ]);
  assert.deepEqual(retrieve(all, 'calc parts', CLOCK).map(x => x.id), ['1']);
  assert.deepEqual(retrieve(all, '家族 旅行', CLOCK).map(x => x.id), ['2']);
  // Japanese dakuten must not be stripped by Latin accent folding
  assert.deepEqual(retrieve(all, 'がっこう', CLOCK).map(x => x.id), ['3']);
  assert.deepEqual(retrieve(all, 'かっこう', CLOCK).map(x => x.id), ['4']);
});

test('accent folding works bidirectionally across title, body, and project names', () => {
  const all = buildAll([
    { id: '1', title: 'Café Menu', text: 'espresso and crème brûlée', projects: ['François Trip'], added: CLOCK - 100 },
    { id: '2', title: 'Resume Draft', text: 'naive approach to uber problems', added: CLOCK - 50 },
    { id: '3', title: 'Résumé', text: 'final CV for applications', added: CLOCK - 200 },
  ]);

  assert.deepEqual(retrieve(all, 'cafe', CLOCK).map(x => x.id), ['1']);
  assert.deepEqual(retrieve(all, 'creme brulee', CLOCK).map(x => x.id), ['1']);
  assert.deepEqual(retrieve(all, 'project:"Francois Trip"', CLOCK).map(x => x.id), ['1']);
  assert.deepEqual(retrieve(all, 'naïve über', CLOCK).map(x => x.id), ['2']);
  // Exact accented title outranks newer unaccented prefix title
  assert.deepEqual(retrieve(all, 'resume', CLOCK).map(x => x.id), ['3', '2']);
  assert.deepEqual(retrieve(all, 'résumé', CLOCK).map(x => x.id), ['3', '2']);
});

test('quoted phrases, whitespace normalization, unclosed and escaped quotes', () => {
  const all = buildAll([
    { id: '1', title: 'Biology Notes', text: 'mitosis is a form of cell\n  division in eukaryotes', added: CLOCK - 10 },
    { id: '2', title: 'Division of Cells', text: 'division happens inside every cell', added: CLOCK - 5 },
    { id: '3', title: 'Quotes', text: 'he said "alpha beta" clearly', added: CLOCK - 1 },
  ]);

  // Phrase matches item 1 (even across newline + double space) but NOT item 2
  assert.deepEqual(retrieve(all, '"cell division"', CLOCK).map(x => x.id), ['1']);
  // Unclosed quote degrades gracefully
  assert.deepEqual(retrieve(all, '"cell division', CLOCK).map(x => x.id), ['1']);
  // Escaped quote inside phrase
  assert.deepEqual(retrieve(all, '"\\"alpha beta\\""', CLOCK).map(x => x.id), ['3']);
  // Empty quotes ignored
  assert.equal(retrieve(all, '""', CLOCK).length, 3);
});

test('exclusions: -word, -"phrase", negated filters, bare hyphen, internal hyphens', () => {
  const all = buildAll([
    { id: '1', title: 'Self-contained essay', text: 'draft version for review', workflow: 'Inbox', added: CLOCK - 10 },
    { id: '2', title: 'Self-contained notes', text: 'final version archived', workflow: 'Reference', done: true, added: CLOCK - 20 },
    { id: '3', title: 'Meeting', text: 'draft notes about launch', workflow: 'Next', projects: ['Q3 Launch'], added: CLOCK - 30 },
  ]);

  assert.deepEqual(retrieve(all, 'self-contained -archived', CLOCK).map(x => x.id), ['1']);
  assert.deepEqual(retrieve(all, '-"final version" self-contained', CLOCK).map(x => x.id), ['1']);
  assert.deepEqual(retrieve(all, '-is:done', CLOCK).map(x => x.id), ['1', '3']);
  assert.deepEqual(retrieve(all, '-project:"Q3 Launch" -is:done', CLOCK).map(x => x.id), ['1']);
  // Bare hyphen is ignored rather than excluding everything
  assert.deepEqual(retrieve(all, 'self-contained - essay', CLOCK).map(x => x.id), ['1']);
});

test('exact project:"name here" and project:name filters', () => {
  const all = buildAll([
    { id: '1', title: 'Flights', projects: ['Summer Vacation'], added: CLOCK - 10 },
    { id: '2', title: 'Packing', projects: ['Vacation'], added: CLOCK - 20 },
    { id: '3', title: 'Budget', projects: ['Summer Vacation', 'Finance'], added: CLOCK - 30 },
  ]);

  assert.deepEqual(retrieve(all, 'project:vacation', CLOCK).map(x => x.id), ['2']);
  assert.deepEqual(retrieve(all, 'project:"Summer Vacation"', CLOCK).map(x => x.id), ['1', '3']);
  // Multiple project filters are ANDed
  assert.deepEqual(retrieve(all, 'project:"Summer Vacation" project:finance', CLOCK).map(x => x.id), ['3']);
  // Empty quoted project matches nothing
  assert.deepEqual(retrieve(all, 'project:""', CLOCK).map(x => x.id), []);
});

test('is: status and workflow filters', () => {
  const all = buildAll([
    { id: 'inbox', title: 'New idea', workflow: 'Inbox', added: CLOCK - 10 },
    { id: 'next', title: 'Start report', workflow: 'Next', added: CLOCK - 20 },
    { id: 'waiting', title: 'Reply from advisor', workflow: 'Waiting', added: CLOCK - 30 },
    { id: 'ref', title: 'Handbook', workflow: 'Reference', added: CLOCK - 40 },
    { id: 'done', title: 'Finished waiting task', workflow: 'Waiting', done: true, due: CLOCK - 3600_000, added: CLOCK - 50 },
    { id: 'overdue', title: 'Late bill', workflow: 'Next', due: CLOCK - 3600_000, added: CLOCK - 60 },
    { id: 'today', title: 'Call dentist', workflow: 'Next', due: new Date(2026, 8, 20, 20, 0).getTime(), added: CLOCK - 70 },
    { id: 'dismissed', title: 'Old reminder', workflow: 'Reference', dismissed: true, due: CLOCK - 86400_000, added: CLOCK - 80 },
  ]);

  assert.deepEqual(retrieve(all, 'is:inbox', CLOCK).map(x => x.id), ['inbox']);
  assert.deepEqual(retrieve(all, 'is:waiting', CLOCK).map(x => x.id), ['waiting']);
  assert.deepEqual(retrieve(all, 'is:done', CLOCK).map(x => x.id), ['done']);
  assert.deepEqual(retrieve(all, 'is:reference', CLOCK).map(x => x.id), ['ref', 'dismissed']);
  assert.deepEqual(retrieve(all, 'is:overdue', CLOCK).map(x => x.id), ['overdue']);
  assert.deepEqual(retrieve(all, 'is:today', CLOCK).map(x => x.id), ['overdue', 'today']);
  assert.deepEqual(retrieve(all, 'is:next', CLOCK).map(x => x.id), ['overdue', 'today', 'next']);
  assert.equal(retrieve(all, 'is:open', CLOCK).some(x => x.id === 'done'), false);
  assert.equal(retrieve(all, 'is:open', CLOCK).length, 7);
  // Unknown is: value falls back to unstructured search
  assert.deepEqual(retrieve(all, 'is:nonexistent', CLOCK), []);
});

test('type: filter matches item.kind case-insensitively', () => {
  const all = buildAll([
    { id: 'n1', title: 'Quick note', kind: 'note', added: CLOCK - 10 },
    { id: 'a1', title: 'Problem Set 1', kind: 'assignment', added: CLOCK - 20 },
    { id: 'p1', title: 'Syllabus PDF', kind: 'pdf', added: CLOCK - 30 },
  ]);

  assert.deepEqual(retrieve(all, 'type:assignment', CLOCK).map(x => x.id), ['a1']);
  assert.deepEqual(retrieve(all, 'TYPE:PDF', CLOCK).map(x => x.id), ['p1']);
  assert.deepEqual(retrieve(all, '-type:note', CLOCK).map(x => x.id), ['a1', 'p1']);
});

test('before: and after: local date filters on due', () => {
  const sep19End = new Date(2026, 8, 19, 23, 59, 59, 999).getTime();
  const sep20Start = new Date(2026, 8, 20, 0, 0, 0, 0).getTime();
  const sep20Noon = new Date(2026, 8, 20, 12, 0, 0, 0).getTime();
  const sep20End = new Date(2026, 8, 20, 23, 59, 59, 999).getTime();
  const sep21Start = new Date(2026, 8, 21, 0, 0, 0, 0).getTime();

  const all = buildAll([
    { id: 'yest', title: 'Yesterday end', due: sep19End, added: CLOCK - 10 },
    { id: 't0', title: 'Today start', due: sep20Start, added: CLOCK - 20 },
    { id: 't12', title: 'Today noon', due: sep20Noon, added: CLOCK - 30 },
    { id: 't24', title: 'Today end', due: sep20End, added: CLOCK - 40 },
    { id: 'tom', title: 'Tomorrow start', due: sep21Start, added: CLOCK - 50 },
    { id: 'none', title: 'No due date', added: CLOCK - 60 },
  ]);

  // Day-granularity: strict before start of day, strict after end of day
  assert.deepEqual(retrieve(all, 'before:2026-09-20', CLOCK).map(x => x.id), ['yest']);
  assert.deepEqual(retrieve(all, 'before:today', CLOCK).map(x => x.id), ['yest']);
  assert.deepEqual(retrieve(all, 'after:2026-09-20', CLOCK).map(x => x.id), ['tom']);
  assert.deepEqual(retrieve(all, 'after:today', CLOCK).map(x => x.id), ['tom']);
  assert.deepEqual(retrieve(all, 'after:yesterday before:tomorrow', CLOCK).map(x => x.id), ['t0', 't12', 't24']);

  // Datetime-granularity: strict < and >
  assert.deepEqual(retrieve(all, 'before:2026-09-20T12:00', CLOCK).map(x => x.id), ['yest', 't0']);
  assert.deepEqual(retrieve(all, 'after:"2026-09-20 12:00"', CLOCK).map(x => x.id), ['t24', 'tom']);

  // Invalid dates match nothing and never throw
  assert.deepEqual(retrieve(all, 'before:2026-02-30', CLOCK), []);
  assert.deepEqual(retrieve(all, 'after:not-a-date', CLOCK), []);

  // NaN clock falls back safely without throwing
  assert.doesNotThrow(() => retrieve(all, 'before:today', Number.NaN));
});

test('combined structured filters + text ranking + unknown colon terms (URLs)', () => {
  const all = buildAll([
    { id: '1', title: 'Flight Confirmation', kind: 'pdf', text: 'https://airline.example/abc', projects: ['Summer Vacation'], workflow: 'Next', due: new Date(2026, 8, 25, 10, 0).getTime(), added: CLOCK - 10 },
    { id: '2', title: 'Book Flights', kind: 'note', text: 'compare fares at https://airline.example/search', projects: ['Summer Vacation'], workflow: 'Next', due: new Date(2026, 8, 24, 10, 0).getTime(), added: CLOCK - 20 },
    { id: '3', title: 'Flights', kind: 'note', text: 'canonical flights checklist', projects: ['Summer Vacation'], workflow: 'Next', due: new Date(2026, 8, 26, 10, 0).getTime(), added: CLOCK - 50 },
    { id: '4', title: 'Flights', kind: 'note', text: 'completed flights task', projects: ['Summer Vacation'], workflow: 'Next', done: true, due: new Date(2026, 8, 22, 10, 0).getTime(), added: CLOCK - 5 },
  ]);

  // Exact title 'Flights' (id 3) outranks newer 'Book Flights' (id 2), excluding pdf (id 1) and done (id 4)
  assert.deepEqual(
    retrieve(all, 'project:"Summer Vacation" is:open -type:pdf before:2026-09-30 flights', CLOCK).map(x => x.id),
    ['3', '2'],
  );
  // Unknown colon prefix (URL) stays an unstructured term
  assert.deepEqual(retrieve(all, 'https://airline.example/abc', CLOCK).map(x => x.id), ['1']);
});

test('ranking: exact titles outrank prefixes, whole words, metadata, and body mentions; ties are stable', () => {
  // Intentionally order incidental mentions FIRST in input so ranking must actively promote exact titles
  const rows: Retrievable[] = [
    { id: 'body-sub', title: 'Misc 1', kind: 'note', names: [], stage: 'Inbox', done: false, today: false, due: null, status: '', search: 'misc 1 read metaphysics chapter' },
    { id: 'body-word', title: 'Misc 2', kind: 'note', names: [], stage: 'Inbox', done: false, today: false, due: null, status: '', search: 'misc 2 ask tutor about physics' },
    { id: 'meta-exact', title: 'Weekly Plan', kind: 'note', names: ['Physics'], stage: 'Inbox', done: false, today: false, due: null, status: '', search: 'weekly plan physics' },
    { id: 'title-sub', title: 'Metaphysics Essay', kind: 'note', names: [], stage: 'Inbox', done: false, today: false, due: null, status: '', search: 'metaphysics essay' },
    { id: 'title-word', title: 'AP Physics Notes', kind: 'note', names: [], stage: 'Inbox', done: false, today: false, due: null, status: '', search: 'ap physics notes' },
    { id: 'title-prefix-a', title: 'Physics Lab', kind: 'note', names: [], stage: 'Inbox', done: false, today: false, due: null, status: '', search: 'physics lab' },
    { id: 'title-prefix-b', title: 'Physics Homework', kind: 'note', names: [], stage: 'Inbox', done: false, today: false, due: null, status: '', search: 'physics homework' },
    { id: 'title-exact', title: 'Physics', kind: 'note', names: [], stage: 'Inbox', done: false, today: false, due: null, status: '', search: 'physics' },
  ];

  const ranked = retrieve(rows, 'physics', CLOCK).map(r => r.id);
  assert.deepEqual(ranked, [
    'title-exact',
    'title-prefix-a', // tie with title-prefix-b preserved in original order
    'title-prefix-b',
    'title-word',
    'title-sub',
    'meta-exact',
    'body-word',
    'body-sub',
  ]);
});

test('realistic retrieval quality benchmark: top-1 hits baseline substring vs ranked retrieve', () => {
  // Build a realistic 120-item personal/academic collection through the real organize() pipeline.
  // Canonical reference/target items were created earlier; newer daily logs, meeting notes,
  // and tasks incidentally mention those topics (so organize()'s recency/today sort places
  // incidental mentions ABOVE the canonical items in All items).
  const seeds: Seed[] = [];
  let t = CLOCK - 90 * 86400_000;
  const nextTime = () => (t += 3600_000);

  // 20 canonical target items (older, realistic titles, projects, accents, types)
  const targets: Seed[] = [
    { id: 't01', title: 'Physics', kind: 'notebook', text: 'core mechanics and electromagnetism reference', projects: ['Fall Semester'], tags: ['course/physics'], added: nextTime() },
    { id: 't02', title: 'Tax Return', kind: 'pdf', text: '2025 federal filing documents and receipts', projects: ['Finance'], workflow: 'Reference', added: nextTime() },
    { id: 't03', title: 'Résumé', kind: 'note', text: 'updated experience, skills, and publications', projects: ['Career'], workflow: 'Reference', added: nextTime() },
    { id: 't04', title: 'Cell Division', kind: 'note', text: 'mitosis and meiosis phases diagram summary', tags: ['course/biology'], added: nextTime() },
    { id: 't05', title: 'Tokyo Itinerary', kind: 'note', text: 'flights, shinkansen, hotels, ramen spots', projects: ['Japan Trip'], added: nextTime() },
    { id: 't06', title: 'Linear Algebra', kind: 'notebook', text: 'eigenvalues, SVD, orthogonality proofs', tags: ['course/math'], added: nextTime() },
    { id: 't07', title: 'Café Recommendations', kind: 'note', text: 'best pour-over and espresso bars downtown', workflow: 'Reference', added: nextTime() },
    { id: 't08', title: 'Rent Lease', kind: 'pdf', text: 'apartment agreement, deposit, renewal terms', projects: ['Housing'], workflow: 'Reference', added: nextTime() },
    { id: 't09', title: 'OAuth Architecture', kind: 'note', text: 'PKCE flow, token rotation, refresh scopes', projects: ['Backend API'], added: nextTime() },
    { id: 't10', title: 'Grocery List', kind: 'note', text: 'milk, oats, spinach, olive oil, lemons', workflow: 'Next', added: nextTime() },
    { id: 't11', title: 'Organic Chemistry', kind: 'notebook', text: 'reaction mechanisms, stereochemistry, NMR', tags: ['course/chemistry'], added: nextTime() },
    { id: 't12', title: 'Insurance Policy', kind: 'pdf', text: 'health and dental coverage summary', projects: ['Finance'], workflow: 'Reference', added: nextTime() },
    { id: 't13', title: 'Book Club', kind: 'note', text: 'reading schedule and discussion questions', workflow: 'Reference', added: nextTime() },
    { id: 't14', title: 'Workout Routine', kind: 'note', text: 'push pull legs progression and mobility', workflow: 'Reference', added: nextTime() },
    { id: 't15', title: 'Naïve Bayes', kind: 'note', text: 'conditional independence and Laplace smoothing', tags: ['course/ml'], added: nextTime() },
    { id: 't16', title: 'Passport Renewal', kind: 'assignment', text: 'submit DS-82 form and photos', projects: ['Japan Trip'], workflow: 'Waiting', due: new Date(2026, 8, 25, 17, 0).getTime(), added: nextTime() },
    { id: 't17', title: 'Guitar Chords', kind: 'note', text: 'barre voicings and jazz ii-V-I progressions', workflow: 'Reference', added: nextTime() },
    { id: 't18', title: 'Database Indexes', kind: 'note', text: 'B-tree vs LSM-tree write amplification notes', projects: ['Backend API'], added: nextTime() },
    { id: 't19', title: 'Emergency Contacts', kind: 'note', text: 'family numbers, doctor, building maintenance', workflow: 'Reference', added: nextTime() },
    { id: 't20', title: 'Sourdough Starter', kind: 'note', text: 'feeding ratio 1:2:2 hydration schedule', workflow: 'Reference', added: nextTime() },
  ];
  seeds.push(...targets);

  // 100 newer daily notes, meeting logs, and tasks that incidentally mention the canonical topics
  const mentions = [
    'need to review physics problem set before Friday',
    'call accountant about tax return extension questions',
    'send updated resume link to recruiter after editing',
    'professor mentioned cell division will be on quiz 3',
    'compare train pass prices for tokyo itinerary options',
    'office hours covered linear algebra homework 5',
    'meet Sam at the cafe recommendations spot near campus',
    'email landlord a question about the rent lease clause',
    'security review flagged oauth architecture token expiry',
    'add coffee beans to the grocery list tonight',
    'lab partner shared organic chemistry titration data',
    'check dental reimbursement under insurance policy',
    'bring snacks to book club meeting on Thursday',
    'adjust squat weight in workout routine next week',
    'compare naive bayes baseline with logistic regression',
    'check status of passport renewal tracking number',
    'practice guitar chords transitions for 15 minutes',
    'benchmark query plan after adding database indexes',
    'share emergency contacts sheet with roommate',
    'feed sourdough starter before leaving for class',
  ];

  for (let i = 0; i < 100; i++) {
    const topic = mentions[i % mentions.length];
    const isUrgent = i >= 80; // latest 20 items are due today / very recent
    seeds.push({
      id: `log-${i}`,
      title: `Daily Log #${i + 1}`,
      kind: i % 5 === 0 ? 'assignment' : 'note',
      text: `Quick standup and thoughts: ${topic}. Also follow up on misc admin tasks.`,
      workflow: i % 4 === 0 ? 'Next' : 'Inbox',
      due: isUrgent ? new Date(2026, 8, 20, 18, i % 60).getTime() : undefined,
      added: nextTime(),
    });
  }

  const all = buildAll(seeds, CLOCK);
  assert.equal(all.length, 120);

  const queries: { query: string; expected: string }[] = [
    { query: 'physics', expected: 't01' },
    { query: 'tax return', expected: 't02' },
    { query: 'resume', expected: 't03' },
    { query: 'cell division', expected: 't04' },
    { query: 'tokyo itinerary', expected: 't05' },
    { query: 'linear algebra', expected: 't06' },
    { query: 'cafe recommendations', expected: 't07' },
    { query: 'rent lease', expected: 't08' },
    { query: 'oauth architecture', expected: 't09' },
    { query: 'grocery list', expected: 't10' },
    { query: 'organic chemistry', expected: 't11' },
    { query: 'insurance policy', expected: 't12' },
    { query: 'book club', expected: 't13' },
    { query: 'workout routine', expected: 't14' },
    { query: 'naive bayes', expected: 't15' },
    { query: 'passport renewal', expected: 't16' },
    { query: 'guitar chords', expected: 't17' },
    { query: 'database indexes', expected: 't18' },
    { query: 'emergency contacts', expected: 't19' },
    { query: 'sourdough starter', expected: 't20' },
  ];

  const baselineSearch = (q: string) => {
    const terms = clean(q).toLowerCase().split(' ').filter(Boolean);
    return all.filter(e => terms.every(term => e.search.includes(term)));
  };

  let baselineTop1 = 0;
  let rankedTop1 = 0;

  for (const { query, expected } of queries) {
    const baseHit = baselineSearch(query)[0]?.id;
    const rankHit = retrieve(all, query, CLOCK)[0]?.id;
    if (baseHit === expected) baselineTop1++;
    if (rankHit === expected) rankedTop1++;
  }

  console.log(
    `[retrieve benchmark] Top-1 hits over ${queries.length} queries (120 items): ` +
      `baseline=${baselineTop1}/${queries.length} (${((baselineTop1 / queries.length) * 100).toFixed(1)}%), ` +
      `ranked=${rankedTop1}/${queries.length} (${((rankedTop1 / queries.length) * 100).toFixed(1)}%)`,
  );

  assert.equal(rankedTop1, queries.length);
  assert.ok(rankedTop1 > baselineTop1);
});

test('5,000-row performance check stays snappy and returns accurate results', () => {
  const N = 5000;
  const rows: Retrievable[] = new Array(N);
  const stages = ['Inbox', 'Next', 'Waiting', 'Reference'];
  const kinds = ['note', 'assignment', 'pdf', 'notebook'];
  const projects = ['Alpha Launch', 'Beta Research', 'Finance', 'Fall Semester', 'Personal'];

  for (let i = 0; i < N; i++) {
    const stage = stages[i % stages.length];
    const kind = kinds[i % kinds.length];
    const proj = projects[i % projects.length];
    const title = i === 4321 ? 'Quantum Mechanics' : `Item ${i} ${proj} notes`;
    const due = i % 3 === 0 ? CLOCK + ((i % 20) - 10) * 86400_000 : null;
    const done = i % 7 === 0;
    const overdue = due !== null && due < CLOCK && !done;
    const today = overdue;
    const status = due === null ? '' : done ? 'Completed' : overdue ? 'Overdue' : 'Later';
    const body = i % 10 === 0 ? 'mentions quantum mechanics in passing for review' : 'general project task and reference log';
    rows[i] = {
      id: `row-${i}`,
      title,
      kind,
      names: [proj],
      stage,
      done,
      today,
      due,
      status,
      search: `${title} ${proj} ${stage} ${kind} ${body}`.toLowerCase(),
    };
  }

  const queries = [
    'quantum mechanics',
    'project:"Alpha Launch" is:waiting',
    '"in passing" -is:done type:note',
    'before:today is:open',
    'alpha notes -beta',
  ];

  // Warmup
  retrieve(rows, queries[0], CLOCK);

  const times: number[] = [];
  for (const q of queries) {
    const t0 = performance.now();
    const res = retrieve(rows, q, CLOCK);
    times.push(performance.now() - t0);
    if (q === 'quantum mechanics') {
      assert.equal(res[0].id, 'row-4321');
      assert.equal(res.length, 501);
    }
  }

  times.sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)];
  const max = times[times.length - 1];
  console.log(
    `[retrieve 5k perf] 5 queries on ${N} rows: median=${median.toFixed(2)}ms, max=${max.toFixed(2)}ms`,
  );
  assert.ok(max < 250, `Expected snappy 5k search, got max ${max.toFixed(2)}ms`);
});

test('in-place mutations of item fields and metadata arrays never return stale results', () => {
  const rowA: Retrievable = {
    id: 'a',
    title: 'Initial Alpha',
    kind: 'note',
    names: ['Project One'],
    subjects: ['Chemistry'],
    topics: ['Lab'],
    stage: 'Inbox',
    done: false,
    today: false,
    due: null,
    status: '',
    search: 'initial alpha project one chemistry lab\n  old phrase',
  };
  const rowB: Retrievable = {
    id: 'b',
    title: 'Beta Mention',
    kind: 'pdf',
    names: ['Project Two'],
    stage: 'Waiting',
    done: false,
    today: false,
    due: null,
    status: '',
    search: 'beta mention project two target',
  };
  const rows = [rowA, rowB];

  // Warm all cached fields (search, searchClean, title, kind, stage, names, subjects, topics, meta)
  assert.deepEqual(retrieve(rows, '"old phrase"', CLOCK).map(r => r.id), ['a']);
  assert.deepEqual(retrieve(rows, 'project:"Project One" type:note is:inbox', CLOCK).map(r => r.id), ['a']);
  assert.deepEqual(retrieve(rows, 'chemistry', CLOCK).map(r => r.id), ['a']);
  assert.deepEqual(retrieve(rows, 'target', CLOCK).map(r => r.id), ['b']);

  // Mutate search (both raw and multi-line phrase)
  rowA.search = 'initial alpha project one\n  new phrase target';
  assert.deepEqual(retrieve(rows, '"old phrase"', CLOCK).map(r => r.id), []);
  assert.deepEqual(retrieve(rows, '"new phrase"', CLOCK).map(r => r.id), ['a']);

  // Mutate title so rowA becomes exact title match for 'target' and outranks rowB
  rowA.title = 'Target';
  assert.deepEqual(retrieve(rows, 'target', CLOCK).map(r => r.id), ['a', 'b']);

  // Mutate kind and stage
  rowA.kind = 'assignment';
  rowA.stage = 'Next';
  assert.deepEqual(retrieve(rows, 'type:note', CLOCK).map(r => r.id), []);
  assert.deepEqual(retrieve(rows, 'type:assignment is:next', CLOCK).map(r => r.id), ['a']);
  assert.deepEqual(retrieve(rows, 'is:inbox', CLOCK).map(r => r.id), []);

  // Mutate names in place (overwrite + push)
  rowA.names[0] = 'Renamed Project';
  rowA.names.push('Café Ops');
  assert.deepEqual(retrieve(rows, 'project:"Project One"', CLOCK).map(r => r.id), []);
  assert.deepEqual(retrieve(rows, 'project:"Renamed Project"', CLOCK).map(r => r.id), ['a']);
  assert.deepEqual(retrieve(rows, 'project:"cafe ops"', CLOCK).map(r => r.id), ['a']);

  // Mutate subjects/topics in place and transition rowB from undefined -> populated
  rowA.title = 'Neutral A';
  rowB.title = 'Neutral B';
  rowA.subjects![0] = 'Biology';
  rowA.topics!.pop();
  rowB.subjects = ['Target'];
  rowB.topics = ['Focus'];
  assert.deepEqual(retrieve(rows, 'target', CLOCK).map(r => r.id), ['b', 'a']);

  // Clear rowB.subjects back to empty and give rowA exact metadata match
  rowB.subjects.length = 0;
  rowA.topics!.push('Target');
  assert.deepEqual(retrieve(rows, 'target', CLOCK).map(r => r.id), ['a', 'b']);
});

test('multi-term title bonus, metadata tiers, and negative phrase whitespace normalization', () => {
  const rows: Retrievable[] = [
    {
      id: 'meta-sub',
      title: 'General Note',
      kind: 'note',
      names: ['BioPhysics'],
      stage: 'Inbox',
      done: false,
      today: false,
      due: null,
      status: '',
      search: 'general note biophysics physics',
    },
    {
      id: 'meta-word',
      title: 'General Note 2',
      kind: 'note',
      names: [],
      subjects: ['AP Physics'],
      stage: 'Inbox',
      done: false,
      today: false,
      due: null,
      status: '',
      search: 'general note 2 ap physics',
    },
    {
      id: 'meta-exact',
      title: 'General Note 3',
      kind: 'note',
      names: [],
      topics: ['Physics'],
      stage: 'Inbox',
      done: false,
      today: false,
      due: null,
      status: '',
      search: 'general note 3 physics',
    },
    {
      id: 'neg-phrase-hit',
      title: 'Physics Draft',
      kind: 'note',
      names: [],
      stage: 'Inbox',
      done: false,
      today: false,
      due: null,
      status: '',
      search: 'physics draft skip\n  this item',
    },
    {
      id: 'neg-phrase-keep',
      title: 'Physics Final',
      kind: 'note',
      names: [],
      stage: 'Inbox',
      done: false,
      today: false,
      due: null,
      status: '',
      search: 'physics final keep\n  this item',
    },
  ];

  // Negative phrase with multi-line whitespace excludes neg-phrase-hit while still ranking neg-phrase-keep first
  assert.deepEqual(
    retrieve(rows, 'physics -"skip this"', CLOCK).map(r => r.id),
    ['neg-phrase-keep', 'meta-exact', 'meta-word', 'meta-sub'],
  );

  // Multi-term query: all terms in title outranks partial title + body
  const multi: Retrievable[] = [
    {
      id: 'one-in-title',
      title: 'Linear Notes',
      kind: 'note',
      names: [],
      stage: 'Inbox',
      done: false,
      today: false,
      due: null,
      status: '',
      search: 'linear notes algebra review',
    },
    {
      id: 'both-in-title',
      title: 'Algebra and Linear Review',
      kind: 'note',
      names: [],
      stage: 'Inbox',
      done: false,
      today: false,
      due: null,
      status: '',
      search: 'algebra and linear review',
    },
    {
      id: 'exact-full',
      title: 'Linear Algebra',
      kind: 'note',
      names: [],
      stage: 'Inbox',
      done: false,
      today: false,
      due: null,
      status: '',
      search: 'linear algebra',
    },
  ];
  assert.deepEqual(
    retrieve(multi, 'linear algebra', CLOCK).map(r => r.id),
    ['exact-full', 'both-in-title', 'one-in-title'],
  );
});

test('quoted matches and exclusions agree across PDF whitespace and edits', () => {
  const rows = buildAll([{ id:'sheet', title:'Sheet' }]);
  rows[0].search = 'field\u00a0notes from\nJune';
  assert.equal(retrieve(rows, '"field notes" -"from May"', CLOCK).length, 1);
  assert.equal(retrieve(rows, '"field notes" -"from June"', CLOCK).length, 0);
  rows[0].search = 'field notes from May';
  assert.equal(retrieve(rows, '"field notes" -"from May"', CLOCK).length, 0);
});
