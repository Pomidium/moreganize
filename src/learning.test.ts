// Run: node --test src/learning.test.ts   (from the moreganize folder)
import { test } from "node:test";
import assert from "node:assert/strict";
import { append, materialize, pen, untagOp, type Log, type Node } from "../kernel/log.ts";
import { createSorter, related, reorganise, sortNode } from "../kernel/sort.ts";

function makeNode(
  id: string,
  title: string,
  text: string,
  kind = "scan",
  meta: Record<string, string> = {},
): Node {
  return { id, kind, title, text, meta };
}

test("cold start smoothed weights: 2 identical mitosis spindle nodes work, generic matches do not", () => {
  const p = pen("d");
  // 2 identical domain-specific nodes
  const bio1 = makeNode("b1", "Lab notes", "mitosis spindle");
  const bio2 = makeNode("b2", "Lab notes", "mitosis spindle");
  const bioLog = append(
    new Map(),
    p("source", { op: "add", node: bio1 }),
    p("user", { op: "tag", node: "b1", tag: "course/biology" }),
    p("source", { op: "add", node: bio2 }),
  );
  const bioRes = sortNode(materialize(bioLog), bio2);
  assert.ok(
    bioRes.apply.some((x) => x.tag === "course/biology"),
    "2 identical mitosis spindle nodes should auto-tag course/biology: " + JSON.stringify(bioRes),
  );

  // 2 identical generic-only nodes must NOT match
  const gen1 = makeNode("g1", "Worksheet", "worksheet due friday chapter review please read notes page");
  const gen2 = makeNode("g2", "Worksheet", "worksheet due friday chapter review please read notes page");
  const genLog = append(
    new Map(),
    p("source", { op: "add", node: gen1 }),
    p("user", { op: "tag", node: "g1", tag: "course/biology" }),
    p("source", { op: "add", node: gen2 }),
  );
  const genRes = sortNode(materialize(genLog), gen2);
  assert.equal(
    [...genRes.apply, ...genRes.ask].filter((x) => !x.tag.startsWith("kind/")).length,
    0,
    "generic-only matches must not propose topical tags: " + JSON.stringify(genRes),
  );
});

test("semantic similarity matches related concepts even without shared raw words", () => {
  const p = pen("d");
  const n1 = makeNode("n1", "ATP notes", "ATP synthesis inside mitochondria during oxidative phosphorylation");
  const n2 = makeNode("n2", "Respiration", "cellular respiration releases energy for the cell");
  const n3 = makeNode("n3", "History", "treaty of versailles and world war reparations");
  const log = append(
    new Map(),
    p("source", { op: "add", node: n1 }),
    p("user", { op: "tag", node: "n1", tag: "course/biology" }),
    p("source", { op: "add", node: n3 }),
    p("user", { op: "tag", node: "n3", tag: "course/history" }),
    p("source", { op: "add", node: n2 }),
  );
  const res = sortNode(materialize(log), n2);
  const bio = [...res.apply, ...res.ask].find((x) => x.tag === "course/biology");
  assert.ok(bio, "semantic concept match should propose course/biology: " + JSON.stringify(res));
  assert.ok(
    !res.apply.some((x) => x.tag === "course/history"),
    "unrelated history tag must not be applied",
  );
});

test("facts seed explicit courses and connect teacher facts to emails on cold start", () => {
  const p = pen("d");
  const fact = makeNode("f1", "Biology teacher", "Mr. Chen teaches biology", "fact");
  const mail = makeNode("e1", "Schedule update", "Please bring your notebook tomorrow", "email", {
    sender: "mr.chen@school.org",
  });
  const log = append(
    new Map(),
    p("user", { op: "add", node: fact }),
    p("source", { op: "add", node: mail }),
  );
  const s = materialize(log);

  // Fact itself gets explicit course
  const factSorted = sortNode(s, fact);
  assert.ok(
    factSorted.apply.some((x) => x.tag === "course/biology"),
    "fact should seed course/biology: " + JSON.stringify(factSorted),
  );

  // Email from Mr. Chen gets course/biology via teacher fact even with 0 prior emails
  const mailSorted = sortNode(s, mail);
  assert.ok(
    mailSorted.apply.some((x) => x.tag === "course/biology"),
    "email from Mr. Chen should be filed via teacher fact: " + JSON.stringify(mailSorted),
  );
});

test("guesses never reinforce each other into auto-applied tags", () => {
  const p = pen("d");
  let log: Log = new Map();
  // Three agent-guessed nodes, ZERO user-tagged nodes
  for (let i = 1; i <= 3; i++) {
    const n = makeNode(
      "g" + i,
      "Cell lab " + i,
      "mitosis spindle chromatid anaphase metaphase",
      "email",
      { sender: "unknown@school.org" },
    );
    log = append(
      log,
      p("source", { op: "add", node: n }),
      p("agent", { op: "tag", node: n.id, tag: "course/biology" }),
    );
  }
  const fresh = makeNode(
    "fresh",
    "Cell lab 4",
    "mitosis spindle chromatid anaphase metaphase",
    "email",
    { sender: "unknown@school.org" },
  );
  log = append(log, p("source", { op: "add", node: fresh }));
  const res = sortNode(materialize(log), fresh);
  assert.equal(
    res.apply.filter((x) => !x.tag.startsWith("kind/")).length,
    0,
    "agent guesses alone must never auto-apply: " + JSON.stringify(res),
  );
});

test("multi-signal learning: single sender + content agree to apply; conflicts stay in ask", () => {
  const p = pen("d");
  const e1 = makeNode("e1", "Lab prep", "enzyme catalysis substrate", "email", {
    sender: "ms.lee@school.org",
  });
  const e2 = makeNode("e2", "Quick note", "please check the attached packet", "email", {
    sender: "ms.lee@school.org",
  });
  const e3 = makeNode("e3", "Enzyme quiz", "substrate catalysis enzyme", "email", {
    sender: "ms.lee@school.org",
  });
  const log = append(
    new Map(),
    p("source", { op: "add", node: e1 }),
    p("user", { op: "tag", node: "e1", tag: "course/biology" }),
    p("source", { op: "add", node: e2 }),
    p("source", { op: "add", node: e3 }),
  );
  const s = materialize(log);
  const r2 = sortNode(s, e2);
  // Only 1 prior email from ms.lee and no content overlap -> should not auto-apply
  assert.equal(
    r2.apply.filter((x) => x.tag === "course/biology").length,
    0,
    "single sender email with generic content should ask, not auto-apply",
  );
  assert.ok(
    r2.ask.some((x) => x.tag === "course/biology"),
    "single sender email should still be offered as ask",
  );
  // 1 prior email + matching domain content -> multi-signal agrees and auto-applies
  const r3 = sortNode(s, e3);
  assert.ok(
    r3.apply.some((x) => x.tag === "course/biology"),
    "sender + content agreement should auto-apply: " + JSON.stringify(r3),
  );
});

test("nonempty user about field overrides original words, meta, sender, and title completely", () => {
  const p = pen("d");
  const bio = makeNode("b1", "Bio", "cell mitosis stages membrane");
  const mail = makeNode(
    "m1",
    "Mitosis lab",
    "cell mitosis stages membrane microscope",
    "email",
    { sender: "mr.chen@school.org", course: "Biology" },
  );
  let log = append(
    new Map(),
    p("source", { op: "add", node: bio }),
    p("user", { op: "tag", node: "b1", tag: "course/biology" }),
    p("user", { op: "tag", node: "b1", tag: "unit/4" }),
    p("source", { op: "add", node: mail }),
    p("user", { op: "set", node: "m1", field: "about", value: "not biology, chemistry instead" }),
  );
  const s1 = materialize(log);
  const res1 = sortNode(s1, mail);
  const topical1 = [...res1.apply, ...res1.ask].filter((x) => !x.tag.startsWith("kind/"));
  assert.deepEqual(
    topical1.map((x) => x.tag),
    ["course/chemistry"],
    "about override must propose only chemistry and ignore original biology meta/sender/text",
  );

  // Negated description with no replacement proposes no topical tags
  log = append(log, p("user", { op: "set", node: "m1", field: "about", value: "not biology" }));
  const res2 = sortNode(materialize(log), mail);
  assert.deepEqual(
    [...res2.apply, ...res2.ask].filter((x) => !x.tag.startsWith("kind/")),
    [],
    "negated description without replacement must not propose topical tags",
  );

  // Description matching existing tag name proposes only that tag
  log = append(log, p("user", { op: "set", node: "m1", field: "about", value: "unit 4 outline" }));
  const res3 = sortNode(materialize(log), mail);
  assert.deepEqual(
    [...res3.apply, ...res3.ask].filter((x) => !x.tag.startsWith("kind/")).map((x) => x.tag),
    ["unit/4"],
    "described node matching existing tag name should propose only that tag",
  );

  // Unrelated description proposes no guesses
  log = append(log, p("user", { op: "set", node: "m1", field: "about", value: "random doodle of a cat" }));
  const res4 = sortNode(materialize(log), mail);
  assert.deepEqual(
    [...res4.apply, ...res4.ask].filter((x) => !x.tag.startsWith("kind/")),
    [],
    "unrelated description must not propose guesses",
  );
});

test("bare photo with descriptive about field still files via high-confidence user tags", () => {
  const p = pen("d");
  let log: Log = new Map();
  for (const [id, text, tag] of [
    ["a", "factor the quadratic find the roots", "course/algebra-2"],
    ["b", "cell mitosis stages membrane", "course/biology"],
    ["c", "enzyme protein cell lab", "course/biology"],
  ] as const) {
    log = append(
      log,
      p("source", { op: "add", node: makeNode(id, id, text, "note") }),
      p("user", { op: "tag", node: id, tag }),
    );
  }
  const pic = makeNode("pic", "IMG 2231", "", "file");
  log = append(
    log,
    p("source", { op: "add", node: pic }),
    p("user", { op: "set", node: "pic", field: "about", value: "mitosis stages of the cell, lab handout" }),
    p("user", { op: "set", node: "pic", field: "title", value: "Mitosis handout" }),
  );
  const res = sortNode(materialize(log), pic);
  assert.deepEqual(
    res.apply.map((x) => x.tag).filter((t) => t.startsWith("course/")),
    ["course/biology"],
  );
});

test("respects user tags and user rejections even for explicit courses and teacher facts", () => {
  const p = pen("d");
  const fact = makeNode("f1", "Bio teacher", "Mr. Chen teaches biology", "fact");
  const mail = makeNode("e1", "Chemistry", "Chemistry syllabus", "email", { sender: "mr.chen@school.org" });
  let log = append(
    new Map(),
    p("user", { op: "add", node: fact }),
    p("source", { op: "add", node: mail }),
    p("user", { op: "tag", node: "e1", tag: "course/biology" }),
    p("user", { op: "tag", node: "e1", tag: "course/chemistry" }),
  );
  log = append(log, p("user", untagOp(log, "e1", "course/chemistry")));
  const s = materialize(log);
  const res = sortNode(s, mail);
  const tags = [...res.apply, ...res.ask].map((x) => x.tag);
  assert.ok(!tags.includes("course/biology"), "already-present user tag is not re-proposed");
  assert.ok(!tags.includes("course/chemistry"), "user-rejected tag is never proposed again");
});

test("createSorter shares index across collection, matches sortNode, and is deterministic", () => {
  const p = pen("d");
  let log: Log = new Map();
  const nodes: Node[] = [];
  for (let i = 0; i < 60; i++) {
    const c = i % 3;
    const text =
      c === 0
        ? "quadratic polynomial parabola roots equation factor"
        : c === 1
          ? "cell mitosis membrane enzyme protein organism"
          : "revolution congress treaty amendment colony election";
    const tag = c === 0 ? "course/algebra-2" : c === 1 ? "course/biology" : "course/us-history";
    const n = makeNode("n" + i, "Item " + i, text);
    nodes.push(n);
    log = append(log, p("source", { op: "add", node: n }));
    if (i < 15) log = append(log, p("user", { op: "tag", node: n.id, tag }));
  }
  const s = materialize(log);
  const sorter = createSorter(s);
  for (const n of nodes) {
    assert.deepEqual(sorter(n), sortNode(s, n), "createSorter must match sortNode for " + n.id);
  }

  // Deterministic across shuffled event log insertion order
  const events = [...log.values()].reverse();
  const sRev = materialize(new Map(events.map((e) => [e.id, e])));
  const sorterRev = createSorter(sRev);
  for (const n of nodes.slice(0, 20)) {
    assert.deepEqual(sorterRev(n), sorter(n));
  }
});

test("related finds plausible connections including untagged nodes, stays bounded and indexed", () => {
  const p = pen("d");
  const u1 = makeNode("u1", "Mitosis diagram", "mitosis spindle chromatid cell division");
  const u2 = makeNode("u2", "Cell cycle", "spindle fibers pull chromatids during mitosis");
  const u3 = makeNode("u3", "Email 1", "Bring goggles tomorrow", "email", { sender: "mr.chen@school.org" });
  const u4 = makeNode("u4", "Email 2", "Lab partner list attached", "email", { sender: "mr.chen@school.org" });
  const gen1 = makeNode("g1", "Sheet 1", "worksheet due friday notes");
  const gen2 = makeNode("g2", "Sheet 2", "worksheet due friday notes");
  const log = append(
    new Map(),
    p("source", { op: "add", node: u1 }),
    p("source", { op: "add", node: u2 }),
    p("source", { op: "add", node: u3 }),
    p("source", { op: "add", node: u4 }),
    p("source", { op: "add", node: gen1 }),
    p("source", { op: "add", node: gen2 }),
  );
  const rel = related(materialize(log));

  // Untagged mitosis nodes connect to each other
  const r1 = rel.get("u1") ?? [];
  assert.ok(r1.some((x) => x.id === "u2" && x.score >= 50 && x.why.length > 0), "u1 should relate to u2: " + JSON.stringify(r1));
  // Untagged same-sender/teacher emails connect to each other
  const r3 = rel.get("u3") ?? [];
  assert.ok(r3.some((x) => x.id === "u4" && x.score >= 40), "u3 should relate to u4: " + JSON.stringify(r3));
  // Generic-only nodes do NOT connect
  assert.equal((rel.get("g1") ?? []).length, 0, "generic-only nodes must not relate");
  // No self-links, scores bounded 0..100
  for (const [id, list] of rel) {
    assert.ok(list.length <= 5, "related list must be bounded");
    for (const item of list) {
      assert.notEqual(item.id, id);
      assert.ok(item.score >= 0 && item.score <= 100);
    }
  }
});

test("reorganise moves guessed rivals and preserves user tags", () => {
  const p = pen("d");
  let log: Log = new Map();
  const add = (id: string, text: string, tag: string, by: "user" | "agent") => {
    log = append(
      log,
      p("source", { op: "add", node: makeNode(id, id, text, "note") }),
      p(by, { op: "tag", node: id, tag }),
    );
  };
  add("bio1", "cell mitosis stages membrane microscope", "course/biology", "user");
  add("chem1", "titration molarity acid base burette endpoint", "course/biology", "agent");
  add("chem2", "molarity acid titration burette endpoint", "course/biology", "agent");
  add("chemUser", "periodic table elements valence electrons", "course/biology", "user");
  log = append(
    log,
    p("user", untagOp(log, "chem1", "course/biology")),
    p("user", { op: "tag", node: "chem1", tag: "course/chemistry" }),
  );
  const moves = reorganise(materialize(log), "chem1");
  assert.deepEqual(moves, [{ node: "chem2", drop: "course/biology", add: "course/chemistry" }]);
});

import { correction, fileOne, review } from '../kernel/learn.ts';
import { memoryWorld } from './memory.ts';
import { runTool, take } from './agent.ts';

const local = () => memoryWorld(async () => {throw Error('offline')});
function refresh(w: ReturnType<typeof local>) {
  const r = review(w.snap().state);
  if (r.ops.length) w.commit('agent',r.ops,'learn:test');
  return r;
}

test('a late teacher fact fills a gap; correcting that fact repairs the email after replay', async () => {
  const w = local();
  const mail = makeNode('m','Upcoming meeting','See you tomorrow','email',{sender:'j123@school.org',from:'Jane Chen <j123@school.org>'});
  await take(w,mail,false);
  await take(w,makeNode('teacher','My teacher','Mrs. Chen teaches biology','fact'),false);
  refresh(w);
  assert.ok(w.snap().state.tags.get('m')?.has('course/biology'));
  w.commit('user',correction(w.snap().state,'teacher','Mrs. Chen teaches chemistry, not biology'));
  refresh(w);
  const s = materialize(new Map([...w.log()].reverse()));
  for (const id of ['teacher','m']) {
    assert.ok(s.tags.get(id)?.has('course/chemistry'));
    assert.ok(!s.tags.get(id)?.has('course/biology'));
  }
  assert.deepEqual(review(s).ops,[]);
});

test('correction overrides Classroom and stale agent, keeps manual tags, unknown context stays open', async () => {
  const w=local();
  await take(w,makeNode('d','Mitosis','cell spindle','file',{course:'Biology'}),false);
  w.commit('user',[{op:'tag',node:'d',tag:'favorite'}]);
  const description='chemistry, not biology';
  await runTool(w,'b',{id:'tool',name:'describe',args:{id:'d',description}},[],[],`This is ${description}`);
  w.commit('agent',[{op:'tag',node:'d',tag:'course/biology'}],'stale');
  refresh(w);
  assert.deepEqual([...w.snap().state.tags.get('d')!].sort(),['course/chemistry','favorite','kind/file']);
  w.commit('user',correction(w.snap().state,'d','personal project'));
  refresh(w);
  assert.deepEqual([...w.snap().state.tags.get('d')!].sort(),['favorite','kind/file']);
  assert.equal(w.snap().state.nodes.get('d')?.text,'cell spindle');
});

test('late model cannot overwrite a new description', async () => {
  const w=memoryWorld(async()=>{
    w.commit('user',correction(w.snap().state,'mail','chemistry'));
    w.commit('agent',fileOne(w.snap().state,'mail'),'sort:correct');
    return {text:'',calls:[{name:'file',id:'a',args:{existing:['course/biology'],new:['trip']}}]};
  });
  await take(w,makeNode('b','Biology','', 'fact'),false);
  await take(w,makeNode('mail','Upcoming field day','permission form','email'));
  assert.deepEqual([...w.snap().state.tags.get('mail')!].sort(),['course/chemistry','kind/email']);
  assert.ok(!w.snap().state.fields.get('mail')?.get('ask'));
});

test('one grouped question instead of ten, rejected tags do not return', () => {
  const w=local();
  for(let i=0;i<=10;i++) w.commit('source',[{op:'add',node:makeNode('e'+i,'Reminder','please read','email',{sender:'ms.lee@school.org'})}]);
  w.commit('user',[{op:'tag',node:'e0',tag:'course/biology'}]);
  const r=refresh(w);
  assert.equal(r.questions.size,1);
  assert.equal(r.questions.get('e1')![0].ids.length,10);
  w.commit('user',[untagOp(w.log(),'e1','course/biology'),{op:'tag',node:'e2',tag:'course/biology'}]);
  refresh(w);
  assert.equal(w.snap().state.byTag.get('course/biology')?.size,10);
  assert.ok(!w.snap().state.tags.get('e1')?.has('course/biology'));
});

test('not related removes evidence in both directions, including teacher history', async () => {
  const w=local();
  await take(w,makeNode('mail','Meet tomorrow','','email',{sender:'mr.chen@example.org'}),false);
  await take(w,makeNode('fact','Teacher','Mr. Chen teaches biology','fact'),false);
  refresh(w);
  assert.ok(w.snap().state.tags.get('mail')?.has('course/biology'));
  w.commit('user',[{op:'set',node:'fact',field:'dismiss:mail',value:'1'}]);
  const r=refresh(w);
  assert.ok(!w.snap().state.tags.get('mail')?.has('course/biology'));
  assert.equal(r.matches.size,0);
  assert.equal(r.questions.size,0);
});

test('one confirmed example still works as the collection grows from 2 to 20 to 200', () => {
  const w=local();
  let count=0;
  for(const size of [2,20,200]) {
    while(count<size) {
      w.commit('source',[{op:'add',node:makeNode(String(count++),'Mitosis spindle','','file')}]);
    }
    if(size===2) w.commit('user',[{op:'tag',node:'0',tag:'course/biology'}]);
    const r=refresh(w);
    assert.equal(w.snap().state.byTag.get('course/biology')?.size,size);
    assert.equal(r.questions.size,0);
    assert.deepEqual(review(w.snap().state).ops,[]);
  }
});
