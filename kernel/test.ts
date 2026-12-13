import * as policy from './policy.generated.ts';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
// Run: node --test kernel/test.ts     (from the moreganize folder)
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  merge, materialize, fingerprint, pen, append, untagOp, contentId, pair,
  type Log, type Event, type Node, type Op,
} from "./log.ts";
import { buildIndex, find, catalog, dateOf, whenTag } from "./find.ts";
import { sortNode, reorganise } from "./sort.ts";
import { calc, shown } from "./calc.ts";
import { bucket, reminders, snooze, gate, classify, DAY, type Effect } from "./rules.ts";

// A seeded random source, so a failure can be replayed.
function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
const pick = <T>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)];

function node(i: number): Node {
  return { id: "n" + i, kind: "note", title: "node " + i, text: "text " + i, meta: {} };
}

/** A random history written on several devices that sync with each other at random moments. */
function randomLogs(seed: number, devices = 3, steps = 60): Log[] {
  const r = rng(seed);
  const logs: Log[] = Array.from({ length: devices }, () => new Map());
  const pens = Array.from({ length: devices }, (_, d) => pen("d" + d));
  const tags = ["math", "math/algebra", "physics", "todo", "week-3"];
  for (let i = 0; i < steps; i++) {
    const d = Math.floor(r() * devices);
    const log = logs[d];
    const n = "n" + Math.floor(r() * 8);
    const actor = pick(r, ["user", "agent", "source"] as const);
    const batch = actor === "agent" ? "b" + Math.floor(r() * 4) : undefined;
    const roll = r();
    let op: Op;
    if (roll < 0.25) op = { op: "add", node: node(Number(n.slice(1))) };
    else if (roll < 0.5) op = { op: "tag", node: n, tag: pick(r, tags) };
    else if (roll < 0.62) op = untagOp(log, n, pick(r, tags));
    else if (roll < 0.74) op = { op: "link", from: n, label: "about", to: "n" + Math.floor(r() * 8) };
    else if (roll < 0.9) op = { op: "set", node: n, field: pick(r, ["x", "y", "done"]), value: String(Math.floor(r() * 9)) };
    else if (roll < 0.95) op = { op: "revert", batch: "b" + Math.floor(r() * 4) };
    else { const o = Math.floor(r() * devices); logs[d] = merge(log, logs[o]); continue; }
    logs[d] = append(log, pens[d](actor, op, batch));
  }
  return logs;
}

const RUNS = 2000;

test("law 1: merge is commutative, associative, idempotent; replay order does not matter", () => {
  for (let seed = 1; seed <= RUNS; seed++) {
    const [a, b, c] = randomLogs(seed);
    const f = (l: Log) => fingerprint(materialize(l));
    assert.equal(f(merge(a, b)), f(merge(b, a)));
    assert.equal(f(merge(merge(a, b), c)), f(merge(a, merge(b, c))));
    assert.equal(f(merge(a, a)), f(a));
    assert.equal(f(merge(merge(a, b), b)), f(merge(a, b)));
    // the same events inserted in a shuffled order give the same state
    const all = [...merge(merge(a, b), c).values()];
    const r = rng(seed * 7);
    const shuffled = [...all].sort(() => r() - 0.5);
    assert.equal(f(new Map(shuffled.map((e) => [e.id, e]))), f(new Map(all.map((e) => [e.id, e]))));
  }
});

test("law 2: the same content is one node", async () => {
  const a = await contentId("scan", "Worksheet 4", "solve for x");
  const b = await contentId("scan", "Worksheet 4", "solve for x");
  const c = await contentId("scan", "Worksheet 5", "solve for x");
  assert.equal(a, b);
  assert.notEqual(a, c);
  const p1 = pen("ipad"), p2 = pen("mac");
  const n: Node = { id: a, kind: "scan", title: "Worksheet 4", text: "solve for x", meta: {} };
  const log = append(new Map(), p1("source", { op: "add", node: n }), p2("source", { op: "add", node: n }));
  assert.equal(materialize(log).nodes.size, 1);
});

test("laws 3 and 9: finding writes nothing and returns only nodes that exist", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const [a, b, c] = randomLogs(seed);
    const s = materialize(merge(merge(a, b), c));
    const before = fingerprint(s);
    const ix = buildIndex(s);
    const r = rng(seed);
    for (const q of [
      { all: ["math"] }, { any: ["physics", "todo"], not: ["math"] }, { words: "node " + Math.floor(r() * 8) },
      { all: ["math"], words: "text" }, {}, { all: ["no-such-tag"] },
    ]) {
      for (const cardFound of find(s, ix, q)) assert.ok(s.nodes.has(cardFound.id));
    }
    assert.equal(fingerprint(s), before);
  }
  // "math" reaches what is filed under "math/algebra"
  const p = pen("d");
  const log = append(new Map(), p("user", { op: "add", node: node(1) }), p("user", { op: "tag", node: "n1", tag: "math/algebra" }));
  const s = materialize(log);
  assert.deepEqual(find(s, buildIndex(s), { all: ["math"] }).map((x) => x.id), ["n1"]);
});

// A small school: three courses, each with its own teacher and vocabulary.
const COURSES = [
  { tag: "course/algebra-2", sender: "ms.rivera@school.org", vocab: ["quadratic", "polynomial", "factor", "roots", "parabola", "equation"] },
  { tag: "course/biology", sender: "mr.chen@school.org", vocab: ["cell", "mitosis", "enzyme", "membrane", "protein", "organism"] },
  { tag: "course/us-history", sender: "dr.okafor@school.org", vocab: ["revolution", "congress", "treaty", "amendment", "colony", "election"] },
];
const FILLER = ["worksheet", "due", "friday", "chapter", "review", "please", "read", "notes", "page", "unit"];

function schoolNode(r: () => number, i: number, course: number, withSender: boolean): Node {
  const c = COURSES[course];
  const ws: string[] = [];
  for (let k = 0; k < 14; k++) ws.push(r() < 0.45 ? pick(r, c.vocab) : pick(r, FILLER));
  return { id: "s" + i, kind: withSender ? "email" : "scan", title: "item " + i, text: ws.join(" "), meta: withSender ? { sender: c.sender } : {} };
}

function school(seed: number, perCourse: number) {
  const r = rng(seed);
  const p = pen("ipad");
  let log: Log = new Map();
  let i = 0;
  for (let c = 0; c < COURSES.length; c++) {
    for (let k = 0; k < perCourse; k++) {
      const n = schoolNode(r, i++, c, k % 2 === 0);
      log = append(log, p("source", { op: "add", node: n }), p("user", { op: "tag", node: n.id, tag: COURSES[c].tag }));
    }
  }
  return { log, p, r, next: i };
}

test("laws 4 and 5: sorting only adds, twice is once, and a correction sticks", () => {
  for (let seed = 1; seed <= 200; seed++) {
    let { log, p, r, next } = school(seed, 6);
    const fresh = schoolNode(r, next, seed % 3, seed % 2 === 0);
    log = append(log, p("source", { op: "add", node: fresh }), p("user", { op: "tag", node: fresh.id, tag: "mine" }));
    let s = materialize(log);
    const first = sortNode(s, fresh);
    for (const pr of first.apply) log = append(log, p("agent", { op: "tag", node: pr.node, tag: pr.tag }));
    s = materialize(log);
    assert.ok(s.tags.get(fresh.id)!.has("mine"), "the user's tag is still there");
    assert.equal(sortNode(s, fresh).apply.length, 0, "sorting again proposes nothing new");
    // the user takes one auto tag off: it is never proposed for that node again
    const wrong = first.apply[0].tag;
    log = append(log, p("user", untagOp(log, fresh.id, wrong)));
    s = materialize(log);
    assert.ok(!s.tags.get(fresh.id)!.has(wrong));
    const again = sortNode(s, fresh);
    assert.ok(![...again.apply, ...again.ask].some((x) => x.tag === wrong));
    assert.ok(s.userUntagged.has(pair(fresh.id, wrong)));
  }
});

test("sorting with no input: how often the course is right without asking", () => {
  let right = 0, wrong = 0, asked = 0, total = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const { log, r, next } = school(seed, 8);
    const s = materialize(log);
    for (let k = 0; k < 6; k++) {
      const course = k % 3;
      const fresh = schoolNode(r, next + k, course, false); // a scan: no sender, words only
      const withIt = materialize(append(log, pen("x")("source", { op: "add", node: fresh })));
      const res = sortNode(withIt, fresh);
      const courses = res.apply.filter((x) => x.tag.startsWith("course/"));
      total++;
      if (courses.length === 0) asked++;
      else if (courses.length === 1 && courses[0].tag === COURSES[course].tag) right++;
      else wrong++;
    }
    void s;
  }
  console.log(`  scans sorted from words alone: ${right} right, ${wrong} wrong, ${asked} left as a question, of ${total}`);
  assert.ok(wrong / total <= 0.02, "at most 2% filed wrongly without asking");
  assert.ok(right / total >= 0.8, "at least 80% filed with no input");
});

test("finding is fast and small enough for a cheap model", () => {
  const r = rng(5);
  const p = pen("ipad");
  const events: Event[] = [];
  const N = 10_000;
  for (let i = 0; i < N; i++) {
    const c = i % 3;
    const n = schoolNode(r, i, c, i % 2 === 0);
    events.push(p("source", { op: "add", node: n }), p("agent", { op: "tag", node: n.id, tag: COURSES[c].tag }),
      p("agent", { op: "tag", node: n.id, tag: "unit/" + (i % 12) }), p("agent", { op: "tag", node: n.id, tag: "kind/" + n.kind }));
  }
  const s = materialize(new Map(events.map((e) => [e.id, e])));
  const ix = buildIndex(s);
  const t0 = performance.now();
  let cards = find(s, ix, { all: ["course/biology", "unit/4"], words: "mitosis membrane", limit: 10 });
  for (let k = 0; k < 19; k++) cards = find(s, ix, { all: ["course/biology", "unit/4"], words: "mitosis membrane", limit: 10 });
  const ms = (performance.now() - t0) / 20;
  const shown = catalog(s) + "\n" + JSON.stringify(cards);
  console.log(`  ${N} nodes: one find takes ${ms.toFixed(1)} ms; the model reads ${shown.length} characters (tag list + 10 results)`);
  assert.equal(cards.length, 10);
  assert.ok(ms < 50);
  assert.ok(shown.length < 4000);
});

test("law 1 for a thing that changed at its source: the same id added twice gives the same node on every device", () => {
  const a = pen("a"), b = pen("b", 5);
  const older = a("source", { op: "add", node: { ...node(1), title: "due Friday" } });
  const newer = b("source", { op: "add", node: { ...node(1), title: "due Monday" } });
  const one = materialize(new Map([[older.id, older], [newer.id, newer]])), two = materialize(new Map([[newer.id, newer], [older.id, older]]));
  assert.equal(one.nodes.get("n1")!.title, "due Monday");
  assert.equal(fingerprint(one), fingerprint(two));
});

test("undo: reverting a batch equals the batch never having happened", () => {
  for (let seed = 1; seed <= 500; seed++) {
    const [a, b, c] = randomLogs(seed);
    const log = merge(merge(a, b), c);
    const without = new Map([...log].filter(([, e]) => e.batch !== "b1"));
    const reverted = append(log, pen("z")("user", { op: "revert", batch: "b1" }));
    assert.equal(fingerprint(materialize(reverted)), fingerprint(materialize(without)));
  }
});

test("law 8: every open due thing is in exactly one bucket; closed ones are in none", () => {
  const p = pen("d");
  let log: Log = new Map();
  const now = 20 * DAY + 3_600_000, dayEnd = 21 * DAY - 1;
  for (let i = 0; i < 40; i++) {
    log = append(log, p("source", { op: "add", node: { ...node(i), meta: i % 5 === 4 ? {} : { due: String(18 * DAY + i * (DAY / 3)) } } }));
    if (i % 7 === 0) log = append(log, p("user", { op: "set", node: "n" + i, field: "done", value: "1" }));
  }
  const rem = reminders(materialize(log), now, dayEnd);
  const seen = Object.values(rem).flat();
  assert.equal(new Set(seen).size, seen.length);
  assert.equal(seen.length, 32); // the 8 without a due date are not reminders
  assert.ok(rem.overdue.length && rem.today.length && rem.week.length && rem.later.length && rem.none.length);
});

test("snoozing and dismissing: a snoozed thing moves to its new day, a dismissed one is in no bucket", () => {
  const now = new Date(2026, 11, 7, 16, 0).getTime(), dayEnd = new Date(2026, 11, 7, 23, 59, 59).getTime();
  const due = new Date(2026, 11, 5, 9, 30).getTime();
  const p = pen("d");
  let log: Log = append(new Map(), p("source", { op: "add", node: { ...node(1), meta: { due: String(due) } } }), p("source", { op: "add", node: { ...node(2), meta: { due: String(due) } } }));
  assert.deepEqual(reminders(materialize(log), now, dayEnd).overdue.sort(), ["n1", "n2"]);
  const tomorrow = snooze(due, now, 1);
  assert.equal(tomorrow, new Date(2026, 11, 8, 9, 30).getTime());
  for (let days = 1; days <= 30; days++) assert.ok(snooze(due, now, days) > now);
  log = append(log, p("user", { op: "set", node: "n1", field: "due", value: String(tomorrow) }), p("user", { op: "set", node: "n2", field: "dismissed", value: "1" }));
  const r = reminders(materialize(log), now, dayEnd);
  assert.deepEqual([r.overdue, r.week, r.none], [[], ["n1"], ["n2"]]);
});

test("laws 6 and 7: the gate refuses what reaches other people, and unknown requests", () => {
  const model = "radius.pi.dev";
  const cls = (m: string, u: string) => classify(m, u, model);
  assert.equal(cls("GET", "https://gmail.googleapis.com/gmail/v1/users/me/messages"), "read");
  assert.equal(cls("GET", "https://classroom.googleapis.com/v1/courses"), "read");
  assert.equal(cls("POST", "https://radius.pi.dev/v1/messages"), "model");
  assert.equal(cls("POST", "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart"), "own");
  assert.equal(cls("POST", "https://www.googleapis.com/calendar/v3/calendars/primary/events"), "own");
  assert.equal(cls("GET", "https://classroom.googleapis.com/v1/courses/1/courseWork/-/studentSubmissions?userId=me"), "read");
  assert.equal(cls("GET", "https://www.googleapis.com/drive/v3/files/abc?alt=media"), "read");
  assert.equal(cls("POST", "https://www.googleapis.com/drive/v3/files?fields=id"), "own");
  for (const [m, u] of [
    ["POST", "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"],
    ["POST", "https://gmail.googleapis.com/gmail/v1/users/me/drafts"],
    ["POST", "https://gmail.googleapis.com/gmail/v1/users/me/drafts/send"],
    ["POST", "https://www.googleapis.com/drive/v3/files/abc/permissions"],
    ["POST", "https://www.googleapis.com/drive/v3/files/abc/comments"],
    ["POST", "https://classroom.googleapis.com/v1/courses/1/courseWork/2/studentSubmissions/3:turnIn"],
    ["POST", "https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all"],
    ["POST", "https://chat.googleapis.com/v1/spaces/x/messages"],
    ["POST", "https://classroom.googleapis.com/v1/courses/1/courseWork/2/studentSubmissions/3:modifyAttachments"],
    ["PATCH", "https://classroom.googleapis.com/v1/courses/1/courseWork/2/studentSubmissions/3"],
    ["POST", "https://gmail.googleapis.com/gmail/v1/users/me/messages/abc/modify"],
    ["DELETE", "https://gmail.googleapis.com/gmail/v1/users/me/messages/abc"],
    ["POST", "https://discord.com/api/webhooks/1/2"],
    ["GET", "https://evil.example/?q=my+email"],
    ["POST", "http://radius.pi.dev/v1/messages"],
    ["POST", "not a url"],
  ]) {
    assert.equal(cls(m, u), "reach", m + " " + u);
    assert.equal(gate(cls(m, u), true), "deny");
  }
  // the user's own Apps Script: asking the one address they set is a read; anything else there is not
  const left = "https://api.github.com/gists/0123456789abcdef0123456789abcdef";
  assert.equal(classify("GET", left, model, left), "read", "what the reader on the Mac left");
  for (const [m, u, set] of [["PATCH", left, left], ["POST", left, left], ["GET", left, ""], ["GET", left.slice(0, -1) + "0", left], ["GET", left + "/comments", left], ["GET", "https://api.github.com/user", left]]) assert.equal(classify(m, u, model, set), "reach", m + " " + u);
  const mine = "https://script.google.com/macros/s/AKfycb_abc-123/exec";
  assert.equal(classify("GET", mine + "?key=k&have=a,b", model, mine), "read");
  for (const [m, u, set] of [["POST", mine, mine], ["GET", "https://script.google.com/macros/s/SOMEONE_ELSES/exec", mine], ["GET", mine, ""], ["GET", mine + "/../../other", mine], ["GET", "https://script.google.com.evil.example/macros/s/AKfycb_abc-123/exec", mine]]) {
    assert.equal(classify(m, u, model, set), "reach", m + " " + u);
  }
  assert.equal(gate("handoff", false), "tap");
  assert.equal(gate("handoff", true), "allow");
  assert.equal(gate("work", true), "deny");
});

test("browser backend agrees with the native Truss grid and algorithm fixtures", () => {
  const effects: Effect[] = ["inside", "read", "own", "model", "handoff", "reach", "work", "reach", "reach"]; // codes 7, 8: unknown
  let g = "";
  for (const e of effects) for (const tapped of [false, true]) g += gate(e, tapped)[0];

  const code = { none: "0", overdue: "1", today: "2", week: "3", later: "4" };
  const now = 20 * DAY + 3_600_000, dayEnd = 21 * DAY - 1;
  let b = "";
  for (let step = 0; step < 48; step++) {
    const due = 18 * DAY + step * (DAY / 4);
    b += code[bucket(due, now, dayEnd, false)] + code[bucket(due, now, dayEnd, true)];
  }
  for (const due of [now, now - 1, dayEnd, dayEnd + 1, dayEnd + 6 * DAY, dayEnd + 6 * DAY + 1]) b += code[bucket(due, now, dayEnd, false)];
  const bytes: number[] = [];
  const bit = (b:boolean) => b ? 49 : 48;
  for (let score=0; score<=100; score++) for (let n=0; n<32; n++) {
    const [a,b,c,d,e] = [1,2,4,8,16].map(flag=>!!(n & flag));
    bytes.push(policy.confidence(score,a), {Ignore:73,Ask:81,Apply:65}[policy.proposal(score)],
      policy.courseScore(score,a,b,c), policy.rivalScore(score,score,50+n,a), policy.historyCap(n,score,95),
      policy.voteWeight(a,b,c),bit(policy.offerTag(a,b,c,d)),bit(policy.removeGuess(a,b,c)),bit(policy.allowLink(a,b,c)),
      bit(policy.templateOverlap(score,score+n)),bit(policy.includeHit(a,b,c,d)),bit(policy.wins(score,n,a)),
      bit(policy.keepTag(a,b)),bit(policy.useFast(n,b,c)),bit(policy.readScan(a,score,n)),bit(policy.askFiler(a,b,c,n,score)),
      bit(policy.acceptDate(366*DAY+score,n,a,b,c)),bit(policy.lockCourse(a,b,c)),
      {Skip:83,Add:65,Conflict:67}[policy.propagate(a,b,c,d)],bit(policy.groupQuestion(a,b,c,score)),
      bit(policy.preserveModelTag(a,b,c,d)),bit(policy.moveTag(a,b,c,d,e)),bit(policy.checkReply(a,score,b,c)),
      policy.effortBudget(n)/256,bit(policy.validSheet(a,score,n*32)),bit(policy.scanAsPdf(n,a)));
  }
  const ids=[1,2,1,2,3], rows=[0,0,0,0,0], live=[0,0,0,0,0], clocks=[8,21,8,10,3], devices=[1,1,2,1,2];
  const winners=[0,0,0,0], removed=[0,0,0,0,0], starts=[0,0], ends=[0,0];
  bytes.push(policy.unionRows(ids,[0,0,1,0],rows),rows[1],
    policy.activeRows([policy.ADD,policy.SET,policy.ADD,policy.SET,policy.REVERT],[0,1,0,0,1],[0,0],live),
    policy.registers(ids,clocks,devices,live,winners),winners[1],winners[2],policy.observedClock(10,clocks),
    policy.tombstones(ids,devices,live,removed),removed[1],removed[2],
    policy.tokenize('x cats 123',starts,ends),starts[0],ends[0],ends[1]);
  const required=[0,0,0,0,0], optional=[0,0,0,0,0], banned=[0,0,1,0,0], weights=[0,0,0,0,0];
  const family=[90,83,75], votes=[0,0,0], pixels=[50,110,220,255];
  bytes.push(policy.posting(ids,policy.TERM,15,required,optional,banned,weights),weights[1],
    policy.candidates(required,optional,banned,weights,0,false,true,rows),rows[1],policy.pageScore(3,5,2,12,false,true),
    policy.resolveFamily(family,[0,0,0],true),family[0],family[1],
    policy.courseWave([1,1,2],[2,3,3],[0,0,0],[1,0,0],votes,rows),votes[1],votes[2],
    policy.inkRow(pixels,[220],[440],1,2,2),...pixels.slice(0,3));
  for(let i=0;i<=100;i++) bytes.push(policy.combined([i,50],true,100),policy.historyScore(i,100,i,58,95),
    policy.saveDelay(true,i>0,false,false)/100,policy.syncDelay(true,false,false,i>50,i>0)/1000);
  const browser = Buffer.concat([Buffer.from(g+'\n'+b+'\n'),Buffer.from(bytes)]);
  const expected = readFileSync(new URL('../model/grid.sha256',import.meta.url),'utf8').trim();
  assert.equal(createHash('sha256').update(browser).digest('hex'),expected);
  const bin = new URL('../model/build/aarch64-apple-darwin/moreganize-model',import.meta.url).pathname;
  if (process.platform==='darwin' && process.arch==='arm64' && existsSync(bin)) assert.ok(browser.equals(execFileSync(bin)));
});

test("the calculator works things out the way a calculator does", () => {
  const is = (input: string, want: string, deg = true) => { const r = calc(input, deg); assert.ok(r.ok, input + ": " + (r.ok ? "" : r.error)); assert.equal(shown(r.value), want, input); };
  is("2 + 3 * 4", "14"); is("(2 + 3) * 4", "20"); is("2^3^2", "512"); is("-3^2", "-9"); is("10 / 4", "2.5"); is("0.1 + 0.2", "0.3");
  is("2(3+4)", "14"); is("2pi", "6.28318530718"); is("50% * 80", "40"); is("5!", "120"); is("sqrt(16) + abs(-2)", "6"); is("√(9)", "3");
  is("sin(30)", "0.5"); is("sin(pi/2)", "1", false); is("log(1000)", "3"); is("ln(e)", "1"); is("1,200 × 3 ÷ 4", "900"); is("1e3 + 1", "1001"); is("2^0.5", "1.41421356237");
  is("1/3", "0.333333333333"); is("12345678 * 87654321", "1.08215202237e15"); is("123456 * 654321", "80779853376");
  for (const bad of ["2 +", "1 / 0", "(2 + 3", "2 $ 3", "foo(2)", "sqrt 4", "sqrt(-1)", "alert(1)", "constructor", "2 3 )"]) assert.equal(calc(bad).ok, false, bad);
  assert.equal(calc("").ok, false);
});

test("what the user says a thing is makes it findable and files it", () => {
  const p = pen("d");
  let log: Log = new Map();
  for (const [id, text, tag] of [["a", "factor the quadratic find the roots", "course/algebra-2"], ["b", "cell mitosis stages membrane", "course/biology"], ["c", "enzyme protein cell lab", "course/biology"]] as const) {
    log = append(log, p("source", { op: "add", node: { ...node(0), id, title: id, text } }), p("user", { op: "tag", node: id, tag }));
  }
  const pic = { id: "pic", kind: "file", title: "IMG 2231", text: "", meta: {} };
  log = append(log, p("source", { op: "add", node: pic }));
  assert.equal(sortNode(materialize(log), pic).apply.filter((x) => x.tag.startsWith("course/")).length, 0, "a bare photo cannot be filed");
  log = append(log, p("user", { op: "set", node: "pic", field: "about", value: "mitosis stages of the cell, lab handout" }), p("user", { op: "set", node: "pic", field: "title", value: "Mitosis handout" }));
  const s = materialize(log);
  assert.deepEqual(sortNode(s, pic).apply.map((x) => x.tag).filter((t) => t.startsWith("course/")), ["course/biology"]);
  const hit = find(s, buildIndex(s), { words: "handout" });
  assert.deepEqual(hit.map((c) => [c.id, c.title]), [["pic", "Mitosis handout"]]);
});

test("a correction reorganises the things like it that were only guessed, and nothing the user filed", () => {
  const p = pen("d");
  let log: Log = new Map();
  const add = (id: string, text: string, tag: string, by: "user" | "agent", extra: string[] = []) => {
    log = append(log, p("source", { op: "add", node: { ...node(0), id, title: id, text } }), p(by, { op: "tag", node: id, tag }), ...extra.map((t) => p("user", { op: "tag", node: id, tag: t })));
  };
  add("bio1", "cell mitosis stages membrane microscope", "course/biology", "user");
  add("bio2", "enzyme protein cell membrane reading", "course/biology", "user");
  // three chemistry sheets the app had guessed into biology, one of them also tagged by the user in another way
  add("chem1", "titration molarity acid base burette endpoint", "course/biology", "agent", ["lab"]);
  add("chem2", "molarity of the acid from the titration with the burette", "course/biology", "agent");
  add("chem3", "acid base titration curve, endpoint and indicator", "course/biology", "agent", ["unit/4"]);
  add("bio3", "membrane of the cell during mitosis, label stages", "course/biology", "agent"); // a right guess
  add("chem4", "periodic table: groups and periods of the elements", "course/biology", "user"); // filed by the user, wrongly or not: theirs
  // the user corrects one
  log = append(log, p("user", untagOp(log, "chem1", "course/biology")), p("user", { op: "tag", node: "chem1", tag: "course/chemistry" }));
  const s = materialize(log);
  const moves = reorganise(s, "chem1");
  assert.deepEqual(moves.map((m) => m.node).sort(), ["chem2", "chem3"]);
  assert.ok(moves.every((m) => m.drop === "course/biology" && m.add === "course/chemistry"));
  for (const m of moves) log = append(log, p("agent", untagOp(log, m.node, m.drop), "reorg"), p("agent", { op: "tag", node: m.node, tag: m.add }, "reorg"));
  const after = materialize(log);
  assert.deepEqual([...after.tags.get("chem3")!].sort(), ["course/chemistry", "unit/4"], "its other tags stay: one thing, several ways in");
  assert.ok(after.tags.get("bio3")!.has("course/biology") && after.tags.get("chem4")!.has("course/biology"));
  assert.deepEqual(reorganise(after, "chem1"), [], "doing it again changes nothing");
  // and it is one batch: undoing it puts everything back
  const undone = materialize(append(log, p("user", { op: "revert", batch: "reorg" })));
  assert.ok(undone.tags.get("chem2")!.has("course/biology") && !undone.tags.get("chem2")!.has("course/chemistry"));
  assert.deepEqual(reorganise(s, "bio1"), [], "filing something the usual way moves nothing");
});

test("things have a date, and a date gives a tag at any grain", () => {
  const p = pen("d");
  const at = new Date(2026, 11, 7, 9, 30).getTime();
  const log = append(new Map(), p("source", { op: "add", node: { ...node(1), meta: { date: String(at) } } }), p("source", { op: "add", node: { ...node(2), meta: { scanned: "2026-10-03" } } }),
    p("source", { op: "add", node: node(3) }), p("source", { op: "set", node: "n3", field: "added", value: String(at) }), p("source", { op: "add", node: node(4) }));
  const s = materialize(log);
  assert.equal(dateOf(s, s.nodes.get("n1")!), at);
  assert.equal(whenTag(dateOf(s, s.nodes.get("n2")!)!, "day"), "when/2026-10-03");
  assert.equal(dateOf(s, s.nodes.get("n3")!), at);
  assert.equal(dateOf(s, s.nodes.get("n4")!), null);
  assert.deepEqual([whenTag(at, "day"), whenTag(at, "week"), whenTag(at, "month")], ["when/2026-12-07", "when/2026-w50", "when/2026-12"]);
  assert.equal(whenTag(new Date(2027, 0, 1, 12).getTime(), "week"), "when/2026-w53");
});
