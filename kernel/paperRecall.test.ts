import { test } from "node:test";
import assert from "node:assert/strict";
import { append, materialize, type Event, type Log, type Node, type Op } from "./log.ts";
import { review } from "./learn.ts";
import { recallPapers } from "./paperRecall.ts";

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 19, 15, 0, 0).getTime(); // Sat Dec 19, 2026 15:00

let seq = 0;
function makePen(device = "test") {
  return (actor: "user" | "agent" | "source", op: Op, batch?: string): Event => ({
    id: `${device}:${++seq}`,
    stamp: [seq, device],
    actor,
    ...(batch ? { batch } : {}),
    ...op,
  });
}

type SheetSpec = {
  id: string;
  kind?: "scan" | "file";
  title: string;
  text?: string;
  meta?: Record<string, string>;
  tags?: string[];
  fields?: Record<string, string>;
  daysAgo?: number;
  about?: string;
  markup?: boolean;
  board?: string;
};

function buildState(
  sheets: SheetSpec[],
  extraOps: Op[] = [],
) {
  const p = makePen();
  const events: Event[] = [];
  for (const sh of sheets) {
    const kind = sh.kind ?? "scan";
    const meta: Record<string, string> = { ...(sh.meta ?? {}) };
    if (kind === "file" && !meta.type && !meta.name) meta.type = "application/pdf";
    if (sh.daysAgo !== undefined && !meta.date) {
      meta.date = String(NOW - sh.daysAgo * DAY);
    }
    const node: Node = {
      id: sh.id,
      kind,
      title: sh.title,
      text: sh.text ?? "",
      meta,
    };
    events.push(p("source", { op: "add", node }));
    for (const tag of sh.tags ?? []) {
      events.push(p("user", { op: "tag", node: sh.id, tag }));
    }
    if (sh.about) {
      events.push(p("user", { op: "set", node: sh.id, field: "about", value: sh.about }));
    }
    if (sh.markup) {
      events.push(
        p("user", {
          op: "set",
          node: sh.id,
          field: "markup:1:s1",
          value: JSON.stringify({ color: "#ff0000", size: 4, points: [[10, 10, 0.5], [20, 20, 0.5]] }),
        }),
      );
    }
    if (sh.board) {
      events.push(p("user", { op: "set", node: sh.id, field: "at:" + sh.board, value: "100,200" }));
    }
    for (const [field, value] of Object.entries(sh.fields ?? {})) {
      events.push(p("user", { op: "set", node: sh.id, field, value }));
    }
  }
  for (const op of extraOps) events.push(p("user", op));
  const log: Log = append(new Map(), ...events);
  return materialize(log);
}

test("returns null for exact tags, bare keywords, PDF page nav, and unrelated commands", () => {
  const s = buildState([
    { id: "c1", title: "Stoichiometry Worksheet", tags: ["course/chemistry"], text: "Limiting reactant molarity", daysAgo: 1 },
  ]);
  const ctx = { board: "board:home", now: NOW };

  const negatives = [
    "",
    "   ",
    "#chemistry",
    "#course/chemistry",
    "#unit/4",
    "stoichiometry",
    "chemistry",
    "chem",
    "mitosis",
    "titration lab",
    "unit 4",
    "photosynthesis notes",
    "page 12",
    "go to page 5",
    "open page 14 of bio pdf",
    "what page is mitosis on",
    "which page covers titration",
    "in my pdf",
    "inside the textbook",
    "open calculator",
    "open settings",
    "open due",
    "open biology notebook",
    "split them",
    "combine these pages",
    "tag this chemistry",
    "rename this to Lab 3",
    "remind me tomorrow to study",
    "solve 2x + 3 = 7",
    "what is 14 * 28",
    "explain photosynthesis",
    "summarize this chapter",
    "make a timer",
    "clear board",
  ];

  for (const q of negatives) {
    assert.equal(recallPapers(s, q, ctx), null, `expected null for: ${JSON.stringify(q)}`);
  }
});

test("vague forgotten-title chemistry request with single match returns direct=true", () => {
  const s = buildState([
    {
      id: "chem1",
      title: "IMG_4821",
      text: "Stoichiometry and Limiting Reactants\nCalculate the molar mass and balance each chemical equation.",
      daysAgo: 2,
    },
    {
      id: "bio1",
      title: "Cell Division",
      tags: ["course/biology"],
      text: "Mitosis phases: prophase, metaphase, anaphase, telophase.",
      daysAgo: 1,
    },
  ]);

  const res = recallPapers(
    s,
    "can I pull up the chemistry sheet? I forgot what it's called",
    { board: "board:home", now: NOW },
  );
  assert.ok(res);
  assert.equal(res.direct, true);
  assert.deepEqual(res.choices.map((c) => c.id), ["chem1"]);
  assert.match(res.choices[0].why, /Chemistry/i);
});

test("ambiguous class request with multiple sheets returns direct=false and ranks by recency & board", () => {
  const s = buildState([
    { id: "c1", title: "Acids and Bases", tags: ["course/chemistry"], daysAgo: 14 },
    { id: "c2", title: "Gas Laws Practice", tags: ["course/chemistry"], daysAgo: 2, board: "board:home" },
    { id: "c3", title: "Periodic Trends", tags: ["course/chemistry"], daysAgo: 5 },
    { id: "b1", title: "Mitosis Lab", tags: ["course/biology"], daysAgo: 0 },
  ]);

  const res = recallPapers(
    s,
    "um uhh can you like pull up the the chem chem sheet I forgot what it's called",
    { board: "board:home", now: NOW },
  );
  assert.ok(res);
  assert.equal(res.direct, false);
  assert.deepEqual(res.choices.map((c) => c.id), ["c2", "c3", "c1"]);
  // Biology sheet must not be fabricated into a chemistry query.
  assert.ok(!res.choices.some((c) => c.id === "b1"));
});

test("shorthand classes (chem, bio, calc, phys, hist) and clues rank accurately", () => {
  const s = buildState([
    { id: "bio1", title: "Lab 2", tags: ["course/biology"], about: "photosynthesis leaf disk lab", daysAgo: 3 },
    { id: "bio2", title: "Genetics Review", tags: ["course/biology"], text: "Punnett square inheritance", daysAgo: 1 },
    { id: "calc1", title: "Unit 4 Derivatives", tags: ["course/calculus"], text: "chain rule", daysAgo: 2 },
  ]);

  const bioRes = recallPapers(s, "pull up the bio worksheet with photosynthesis", { board: "board:home", now: NOW });
  assert.ok(bioRes);
  assert.equal(bioRes.direct, true);
  assert.equal(bioRes.choices[0].id, "bio1");

  const calcRes = recallPapers(s, "where is my unit 4 calc sheet", { board: "board:home", now: NOW });
  assert.ok(calcRes);
  assert.equal(calcRes.direct, true);
  assert.equal(calcRes.choices[0].id, "calc1");
});

test("marked-up and time clues disambiguate sheets", () => {
  const s = buildState([
    { id: "c1", title: "Titration Lab", tags: ["course/chemistry"], daysAgo: 10, markup: true },
    { id: "c2", title: "Titration Pre-Lab", tags: ["course/chemistry"], daysAgo: 1, markup: false },
  ]);

  const marked = recallPapers(s, "the chem sheet I marked up", { board: "board:home", now: NOW });
  assert.ok(marked);
  assert.equal(marked.direct, true);
  assert.equal(marked.choices[0].id, "c1");
  assert.match(marked.choices[0].why, /Marked up/i);

  const yest = recallPapers(s, "the chemistry sheet from yesterday", { board: "board:home", now: NOW });
  assert.ok(yest);
  assert.equal(yest.direct, true);
  assert.equal(yest.choices[0].id, "c2");
});

test("clear paper request with no plausible matches returns empty choices and helpful message", () => {
  const s = buildState([
    { id: "b1", title: "Mitosis Worksheet", tags: ["course/biology"], daysAgo: 2 },
  ]);

  const noClass = recallPapers(s, "can I pull up the chemistry sheet? I forgot what it's called", { board: "board:home", now: NOW });
  assert.ok(noClass);
  assert.deepEqual(noClass.choices, []);
  assert.equal(noClass.direct, false);
  assert.match(noClass.message, /chemistry/i);

  const noTopic = recallPapers(s, "pull up the worksheet about quantum entanglement", { board: "board:home", now: NOW });
  assert.ok(noTopic);
  assert.deepEqual(noTopic.choices, []);
  assert.equal(noTopic.direct, false);
  assert.ok(noTopic.message.length > 10);

  const emptyState = buildState([]);
  const onEmpty = recallPapers(emptyState, "pull up my chem sheet", { board: "board:home", now: NOW });
  assert.ok(onEmpty);
  assert.deepEqual(onEmpty.choices, []);
  assert.equal(onEmpty.direct, false);
});

test("refinement over previous IDs: other one, older one, second one, and the one with ...", () => {
  const s = buildState([
    { id: "p1", title: "Chem Lab 4", tags: ["course/chemistry"], text: "Gas laws pressure volume", daysAgo: 1 },
    { id: "p2", title: "Chem Lab 2", tags: ["course/chemistry"], text: "Titration curve equivalence point", daysAgo: 12 },
    { id: "p3", title: "Chem Lab 1", tags: ["course/chemistry"], text: "Significant figures measurement", daysAgo: 25 },
  ]);
  const prev = ["p1", "p2", "p3"];

  // "no, the other one" excludes p1; with 2 remaining it shows choices (direct=false)
  const other2 = recallPapers(s, "no, the other one", { board: "board:home", now: NOW, previous: prev });
  assert.ok(other2);
  assert.equal(other2.direct, false);
  assert.deepEqual(other2.choices.map((c) => c.id), ["p2", "p3"]);

  // With only 2 previous items, "no, the other one" opens p2 directly
  const other1 = recallPapers(s, "no, the other one", { board: "board:home", now: NOW, previous: ["p1", "p2"] });
  assert.ok(other1);
  assert.equal(other1.direct, true);
  assert.deepEqual(other1.choices.map((c) => c.id), ["p2"]);

  // "second one" picks index 1 directly
  const second = recallPapers(s, "second one", { board: "board:home", now: NOW, previous: prev });
  assert.ok(second);
  assert.equal(second.direct, true);
  assert.deepEqual(second.choices.map((c) => c.id), ["p2"]);

  // "the older one" orders strictly older sheets oldest-first
  const older = recallPapers(s, "the older one", { board: "board:home", now: NOW, previous: ["p1", "p2"] });
  assert.ok(older);
  assert.equal(older.direct, true);
  assert.equal(older.choices[0].id, "p2");

  // "the one with titration" filters previous to p2 directly
  const withClue = recallPapers(s, "the one with titration", { board: "board:home", now: NOW, previous: prev });
  assert.ok(withClue);
  assert.equal(withClue.direct, true);
  assert.deepEqual(withClue.choices.map((c) => c.id), ["p2"]);
});

test("linked queries: 'what went with this' and 'the one that came with the ...' use paperLinks", () => {
  const s = buildState(
    [
      {
        id: "p1",
        title: "Titration Procedure",
        tags: ["course/chemistry"],
        fields: { packet: JSON.stringify(["p1", "p2"]), packetExplicit: "1" },
        daysAgo: 2,
      },
      {
        id: "p2",
        title: "Titration Data Table",
        tags: ["course/chemistry"],
        fields: { packet: JSON.stringify(["p1", "p2"]), packetExplicit: "1" },
        daysAgo: 2,
      },
      {
        id: "p3",
        title: "World History Map",
        tags: ["course/history"],
        daysAgo: 2,
      },
    ],
    [
      {
        op: "add",
        node: {
          id: "asgn1",
          kind: "assignment",
          title: "Titration Lab Assignment",
          text: "Complete titration data table",
          meta: { course: "Chemistry", due: String(NOW + DAY) },
        },
      },
      { op: "link", from: "p2", label: "attached-to", to: "asgn1" },
    ],
  );
  const associations = review(s);

  const withThis = recallPapers(s, "what went with this", {
    board: "board:home",
    now: NOW,
    anchor: "p1",
    associations,
  });
  assert.ok(withThis);
  assert.equal(withThis.direct, true);
  assert.equal(withThis.choices[0].id, "p2");

  const withAssign = recallPapers(s, "the one that came with the titration lab assignment", {
    board: "board:home",
    now: NOW,
    associations,
  });
  assert.ok(withAssign);
  assert.ok(withAssign.choices.some((c) => c.id === "p2"));
});

test("mixed batch connection alone does not count as confirmed (direct=false)", () => {
  const s = buildState([
    {
      id: "chemA",
      title: "Stoichiometry Sheet",
      tags: ["course/chemistry"],
      fields: { packetBatch: JSON.stringify(["chemA", "histB"]) },
      daysAgo: 1,
    },
    {
      id: "histB",
      title: "French Revolution Reading",
      tags: ["course/history"],
      fields: { packetBatch: JSON.stringify(["chemA", "histB"]) },
      daysAgo: 1,
    },
  ]);

  const res = recallPapers(s, "what went with this", {
    board: "board:home",
    now: NOW,
    anchor: "chemA",
  });
  assert.ok(res);
  assert.equal(res.direct, false);
  if (res.choices.length) {
    assert.equal(res.choices[0].id, "histB");
    assert.match(res.message, /not confirmed|Possible/i);
  }
});

test("linked context from anchor boosts related sheet without fabricating unrelated matches", () => {
  const s = buildState([
    {
      id: "p1",
      title: "Lab 3 Procedure",
      tags: ["course/chemistry"],
      fields: { packet: JSON.stringify(["p1", "p2"]), packetExplicit: "1" },
      daysAgo: 5,
    },
    {
      id: "p2",
      title: "Lab 3 Worksheet",
      tags: ["course/chemistry"],
      fields: { packet: JSON.stringify(["p1", "p2"]), packetExplicit: "1" },
      daysAgo: 5,
    },
    {
      id: "p3",
      title: "Lab 1 Worksheet",
      tags: ["course/chemistry"],
      daysAgo: 4,
    },
  ]);

  // p2 is linked to anchor p1 so it outranks p3 even though p3 is 1 day newer,
  // while still staying direct=false because both are chemistry sheets.
  const res = recallPapers(s, "pull up that chemistry sheet", {
    board: "board:home",
    now: NOW,
    anchor: "p1",
  });
  assert.ok(res);
  assert.equal(res.direct, false);
  assert.equal(res.choices[0].id, "p2");

  // Asking for a history sheet must NOT fabricate p2 just because it's linked to anchor p1.
  const hist = recallPapers(s, "pull up the history sheet", {
    board: "board:home",
    now: NOW,
    anchor: "p1",
  });
  assert.ok(hist);
  assert.deepEqual(hist.choices, []);
});

test("caps choices at 24 for paging and stays fast on 400 papers", () => {
  const sheets: SheetSpec[] = [];
  for (let i = 1; i <= 400; i++) {
    sheets.push({
      id: `c${i}`,
      title: i <= 30 ? `Chemistry Sheet ${i}` : `Biology Sheet ${i}`,
      tags: [i <= 30 ? "course/chemistry" : "course/biology"],
      text: i <= 30 ? "molarity stoichiometry" : "mitosis cell division",
      daysAgo: i % 60,
    });
  }
  const s = buildState(sheets);
  const t0 = performance.now();
  const res = recallPapers(s, "pull up my chemistry sheet", { board: "board:home", now: NOW });
  const elapsed = performance.now() - t0;
  assert.ok(res);
  assert.equal(res.direct, false);
  assert.equal(res.choices.length, 24);
  assert.ok(elapsed < 500, `expected < 500ms on 400 papers, got ${elapsed.toFixed(1)}ms`);
});

test('conversational requests and repeated use: specific course sections, alternatives and again',()=>{
  const s=buildState([
    {id:'a',title:'IMG_1000',tags:['course/chemistry-p3'],fields:{lastPaperPick:String(NOW-3000)}},
    {id:'b',title:'IMG_1001',tags:['course/chemistry'],daysAgo:1},
    {id:'c',title:'IMG_1002',tags:['course/biology'],text:'microscope',daysAgo:1,markup:true},
  ]);
  const ask=(q:string)=>recallPapers(s,q,{board:'board:home',now:NOW});
  for(const q of ['i need that thing from chem','i need my chemistry stuff','hey uh could you pull pull up the chem thing','the worksheet for chem','can you grab whatever we were doing in chem']){
    const r=ask(q);assert.deepEqual(r?.choices.map(c=>c.id),['a','b'],q);assert.equal(r?.direct,false);
  }
  assert.equal(ask('do you remember that thing with the microscope')?.choices[0]?.id,'c');
  assert.equal(ask('can I get that chem sheet again')?.direct,true);
  assert.equal(ask('can I get that chem sheet again')?.choices[0].id,'a');
  assert.equal(ask('pull up my history sheet from yesterday')?.choices.length,0);
  assert.equal(ask('find my chemistry sheet and remind me Friday'),null);
});

test('unreadable companion can surface through a known relationship but is not filed or silently opened',()=>{
  const s=buildState([{id:'x',title:'Untitled',meta:{index:'Check text'}}],[
    {op:'add',node:{id:'lab',kind:'assignment',title:'Lab',text:'',meta:{}}},
    {op:'tag',node:'lab',tag:'course/chemistry'},
    {op:'link',from:'x',label:'attached-to',to:'lab'}]);
  const r=recallPapers(s,'where is that chemistry sheet',{board:'board:home',now:NOW});
  assert.equal(r?.choices[0]?.id,'x');assert.match(r!.choices[0].why,/unknown/i);assert.equal(r?.direct,false);
  assert.equal(s.tags.get('x')?.size??0,0);
});

test('a new clue can refer to a linked message or a noisy scan, not just a title',()=>{
  const s=buildState([
    {id:'a',title:'Scan',text:'Pyr@m1ds and Phara0hs'},
    {id:'b',title:'IMG_92',text:'Bus pickup at ten'},
    {id:'c',title:'History',text:'Textbook questions'},
  ],[{op:'add',node:{id:'mail',kind:'email',title:'Maritime museum trip',text:'',meta:{sender:'Cruz'}}},
    {op:'link',from:'mail',label:'attachment',to:'b'}]);
  const ask=(q:string)=>recallPapers(s,q,{board:'board:home',now:NOW});
  assert.equal(ask('the pharaohs and pyramids reading')?.choices[0]?.id,'a');
  assert.equal(ask('that permission slip Cruz sent for the maritime museum')?.choices[0]?.id,'b');
});

test('notes are evidence but raw drawing data is not a transcription',()=>{
  const s=buildState([{id:'a',title:'Scan',markup:true},{id:'b',title:'Scan',fields:{'paperNote:1':'double check potassium levels'}}]);
  const ask=(q:string)=>recallPapers(s,q,{board:'board:home',now:NOW});
  assert.equal(ask('the sheet where I wrote potassium')?.choices[0]?.id,'b');
  assert.deepEqual(ask('the sheet about points')?.choices,[]);
});

test('an implicit material request can be an assignment when no paper matches',()=>{
  const ctx={board:'board:home',now:NOW};
  assert.equal(recallPapers(buildState([]),'find my lab',ctx),null);
  assert.equal(recallPapers(buildState([{id:'a',title:'Sonnet'}]),'find my lab',ctx),null);
});
