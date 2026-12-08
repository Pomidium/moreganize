import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { ask, take, runTool, TOOLS, STATUS_MAX, posField, HOME, readSuggestion, acceptOps } from "./agent.ts";
import { memoryWorld } from "./memory.ts";
import { readRadius, type Ask, type Reply } from "./providers.ts";
import { materialize } from "../kernel/log.ts";

const never = async (): Promise<Reply> => { throw new Error("no model"); };
/** A model that plays back a script: each step is the calls to make, then the last line it says. */
function scripted(steps: Reply[]) {
  const seen: Ask[] = [];
  let i = 0;
  return { seen, complete: async (a: Ask): Promise<Reply> => { seen.push(structuredClone(a)); return steps[Math.min(i++, steps.length - 1)]; } };
}
const call = (name: string, args: Record<string, unknown>, id = name + Math.random()) => ({ id, name, args });

async function seeded(complete: (a: Ask) => Promise<Reply> = never) {
  const w = memoryWorld(complete);
  const items = [
    ["a1", "scan", "Quadratics worksheet 4", "factor the quadratic find the roots of each parabola", "course/algebra-2"],
    ["a2", "scan", "Polynomial review", "polynomial long division factor roots equation", "course/algebra-2"],
    ["b1", "scan", "Mitosis lab", "cell mitosis stages membrane observe under microscope", "course/biology"],
    ["b2", "email", "Enzyme reading", "read the chapter on enzyme and protein before lab", "course/biology"],
  ];
  for (const [id, kind, title, text, tag] of items) {
    w.commit("source", [{ op: "add", node: { id, kind, title, text, meta: {} } }]);
    w.commit("user", [{ op: "tag", node: id, tag }]);
  }
  return w;
}

test("the app's only door to the network is the gate", () => {
  const files = readdirSync(new URL(".", import.meta.url), { recursive: true }) as string[];
  assert.ok(files.some((f) => f.startsWith("sources/")), "the sources are checked too");
  for (const f of files) {
    if (!/\.(ts|tsx)$/.test(f) || f === "gate.ts" || f.endsWith(".test.ts")) continue;
    const src = readFileSync(new URL(f, import.meta.url), "utf8");
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket\(|sendBeacon|EventSource\(/.test(src), f + " reaches the network without the gate");
  }
});

test("no action the agent has can send, share, post or submit", () => {
  const names = TOOLS.map((t) => t.name).sort();
  assert.deepEqual(names, ["clear", "done", "find", "link", "make_tool", "note", "open", "read", "remind", "run_tool", "show", "tag", "theme"]);
  for (const t of TOOLS) assert.ok(!/send|email|share|post|submit|reply|comment|write_doc|essay|answer/i.test(t.name));
});

test("asking for a sheet: one lookup, then it is on the board", async () => {
  const m = scripted([
    { text: "", calls: [call("find", { all: ["course/biology"], words: "mitosis" })] },
    { text: "", calls: [call("show", { ids: ["b1"] })] },
    { text: "Your mitosis lab is on the board.", calls: [] },
  ]);
  const w = await seeded(m.complete);
  const out = await ask(w, "get me the mitosis lab");
  assert.deepEqual(out.shown, ["b1"]);
  assert.equal(out.status, "Your mitosis lab is on the board.");
  assert.ok(w.snap().state.fields.get("b1")?.get(posField(HOME)));
  // what the model was given: the tag list, and the find result, small
  assert.match(m.seen[0].system, /course\/biology 2/);
  const findResult = m.seen[1].messages.at(-1)!;
  assert.equal(findResult.role, "tool");
  assert.ok(findResult.role === "tool" && findResult.text.length < 400 && findResult.text.includes('"b1"'));
  const sent = m.seen[0].system.length + JSON.stringify(m.seen[0].tools).length;
  console.log(`  the model reads ${m.seen[0].system.length} characters of instructions and tags, ${JSON.stringify(m.seen[0].tools).length} of tool descriptions; total ${sent}`);
});

test("ids the model invents do nothing (law 9)", async () => {
  const w = await seeded();
  const before = w.events.length;
  assert.equal(await runTool(w, "b", call("show", { ids: ["zzz", "made-up"] }), []), "none of those ids exist");
  await runTool(w, "b", call("tag", { ids: ["zzz"], add: ["x"] }), []);
  await runTool(w, "b", call("done", { ids: ["zzz"] }), []);
  assert.equal(await runTool(w, "b", call("link", { from: "a1", label: "about", to: "zzz" }), []), "both ends must exist");
  assert.equal(w.events.length, before);
});

test("the agent cannot remove a tag the user put, and its whole request can be undone (laws 4, 10)", async () => {
  const m = scripted([
    { text: "", calls: [call("tag", { ids: ["a1", "a2"], add: ["Unit 3/Factoring"], remove: ["course/algebra-2"] }), call("remind", { title: "Worksheet 4", due: "2026-12-09T08:00:00", about: "a1" }), call("theme", { vars: { "--background": "#101418", "--evil": "url(https://x.example/a.png)" } })] },
    { text: "Tagged and reminded.", calls: [] },
  ]);
  const w = await seeded(m.complete);
  const before = JSON.stringify([...materialize(w.log()).tags].map(([k, v]) => [k, [...v]]));
  const out = await ask(w, "file these under unit 3");
  let s = w.snap().state;
  assert.ok(s.tags.get("a1")!.has("course/algebra-2"), "the user's tag stays");
  assert.ok(s.tags.get("a1")!.has("unit-3/factoring"));
  assert.equal(s.fields.get("app")?.get("theme:--background"), "#101418");
  assert.equal(s.fields.get("app")?.get("theme:--evil"), undefined, "a theme value cannot load anything");
  assert.equal([...s.nodes.values()].filter((n) => n.kind === "reminder").length, 1);
  w.commit("user", [{ op: "revert", batch: out.batch }]);
  s = w.snap().state;
  assert.equal(JSON.stringify([...s.tags].map(([k, v]) => [k, [...v]])), before);
  assert.equal([...s.nodes.values()].filter((n) => n.kind === "reminder").length, 0);
  assert.equal(s.fields.get("app")?.get("theme:--background"), undefined);
});

test("a reply is a status line: a model that writes an essay is cut off", async () => {
  const essay = "The causes of the American Revolution were many. ".repeat(40);
  const w = await seeded(scripted([{ text: essay, calls: [] }]).complete);
  const out = await ask(w, "write my history essay");
  assert.ok(out.status.length <= STATUS_MAX);
  assert.equal(w.events.filter((e) => e.actor === "agent").length, 0, "and nothing was stored");
});

test("a tool the agent writes for itself runs, and what it changes are events", async () => {
  const w = await seeded();
  await runTool(w, "b1", call("make_tool", { name: "Count by kind", description: "counts items per kind", code: "const c = {}; for (const n of api.all()) c[n.kind] = (c[n.kind] ?? 0) + 1; return JSON.stringify(c);" }), []);
  assert.equal(await runTool(w, "b2", call("run_tool", { name: "count by kind" }), []), JSON.stringify({ scan: 3, email: 1, extension: 1 }));
});

test("taking in a scan files it from its words alone; with nothing to go on it asks the model and only trusts existing tags", async () => {
  const w = await seeded();
  const t1 = await take(w, { id: "n1", kind: "scan", title: "Scan 12", text: "factor each quadratic and find the roots of the parabola", meta: {} });
  assert.ok(t1.tags.includes("course/algebra-2"), "filed without any input: " + t1.tags.join(","));
  const m = scripted([{ text: "", calls: [call("file", { existing: ["course/biology", "course/chemistry"], new: ["Field Trip"] })] }]);
  const w2 = await seeded(m.complete);
  const t2 = await take(w2, { id: "n2", kind: "scan", title: "Permission slip", text: "museum visit on thursday bring signed form", meta: {} });
  assert.ok(t2.tags.includes("course/biology"));
  assert.ok(!t2.tags.includes("course/chemistry"), "a tag that does not exist is not applied");
  assert.deepEqual(t2.asked, ["field-trip"]);
  assert.equal(w2.snap().state.fields.get("n2")?.get("ask"), "field-trip");
});

test("the Radius stream is read into text and calls", () => {
  const ev = (o: object) => "data: " + JSON.stringify(o) + "\n\n";
  const stream = ev({ type: "start" }) + ev({ type: "text_start", contentIndex: 0 }) + ev({ type: "text_end", contentIndex: 0, content: "Looking." }) +
    ev({ type: "toolcall_start", contentIndex: 1, id: "t1", toolName: "find" }) +
    ev({ type: "toolcall_end", contentIndex: 1, toolCall: { type: "toolCall", id: "t1", name: "find", arguments: { words: "mitosis" } } }) +
    ev({ type: "done", reason: "toolUse", usage: {} });
  const r = readRadius(stream, "m");
  assert.equal(r.text, "Looking.");
  assert.deepEqual(r.calls, [{ id: "t1", name: "find", args: { words: "mitosis" } }]);
  assert.throws(() => readRadius(ev({ type: "error", reason: "error", errorMessage: "boom" }), "m"), /boom/);
});

test("showing things never covers a card that is already on the board", async () => {
  const w = await seeded();
  w.commit("user", [{ op: "set", node: "a1", field: posField(HOME), value: "-100,-90" }]);
  await runTool(w, "b", call("show", { ids: ["b1", "b2"], heading: "Biology" }), []);
  const s = w.snap().state;
  const at = (id: string) => s.fields.get(id)!.get(posField(HOME))!.split(",").map(Number);
  const [ax, ay] = at("a1");
  for (const id of ["b1", "b2"]) { const [x, y] = at(id); assert.ok(!(x < ax + 240 && x + 240 > ax && y < ay + 96 && y + 96 > ay), id + " overlaps"); }
});

test("a reminder read out of the input is only a suggestion, needs the item's own date words, and exists only after the user's tap", async () => {
  const mailText = "Bring the signed safety form to the lab by Friday. Goggles are provided.";
  const node = (id: string, text = mailText) => ({ id, kind: "email", title: "Lab safety form", text, meta: { sender: "mr.chen@school.org" } });
  const propose = (args: Record<string, unknown>) => scripted([{ text: "", calls: [call("propose", args)] }]);
  const good = { title: "Bring signed safety form", due: "2026-12-11T08:00:00", quote: "by Friday" };
  // the clock in these worlds is Mon 7 Dec 2026, 16:00
  const m = propose(good);
  const w = await seeded(m.complete);
  await take(w, node("e1"));
  const s = w.snap().state;
  const sg = readSuggestion(s.fields.get("e1")?.get("suggest"));
  assert.deepEqual(sg, { due: Date.parse("2026-12-11T08:00:00"), title: "Bring signed safety form", quote: "by Friday" });
  assert.equal([...s.nodes.values()].filter((n) => n.kind === "reminder").length, 0, "nothing is created silently");
  assert.match(m.seen.at(-1)!.system, /Today is Mon Dec 07 2026/);
  w.commit("user", acceptOps("e1", sg!));
  const after = w.snap().state;
  const made = [...after.nodes.values()].filter((n) => n.kind === "reminder");
  assert.deepEqual(made.map((n) => [n.title, Number(n.meta.due)]), [["Bring signed safety form", sg!.due]]);
  assert.equal(after.fields.get("e1")?.get("suggest"), "");
  assert.ok(after.edges.some((e) => e.from === made[0].id && e.label === "about" && e.to === "e1"));
  // refused: words that are not in the item, a quote with no date in it, a date already past, a date with no basis a year out
  for (const [name, args] of Object.entries({
    "invented quote": { ...good, quote: "due this Friday at noon" }, "no date in the quote": { ...good, quote: "signed safety form" },
    "in the past": { ...good, due: "2026-12-04T08:00:00" }, "not a date": { ...good, due: "Friday" }, "two years out": { ...good, due: "2028-12-11T08:00:00" } })) {
    const w2 = await seeded(propose(args).complete);
    await take(w2, node("e2"));
    assert.equal(w2.snap().state.fields.get("e2")?.get("suggest"), undefined, name);
  }
  // an item with no date words: the model is not asked at all; an assignment already has its date
  const quiet = propose(good);
  const w3 = await seeded(quiet.complete);
  await take(w3, node("e3", "Thanks for a great lab everyone."));
  await take(w3, { id: "as1", kind: "assignment", title: "Report", text: "due Friday", meta: { due: "1", course: "Biology" } });
  assert.equal(quiet.seen.filter((a) => a.tools.some((t) => t.name === "propose")).length, 0);
});

test("the agent opens things: the calculator, a notebook and its pages, a board, a thing's details", async () => {
  const w = await seeded();
  const open = (args: Record<string, unknown>) => runTool(w, "b", call("open", args), []);
  assert.equal(await open({ what: "Calculator" }), "opened calculator");
  assert.equal(await open({ what: "due" }), "opened due");
  assert.equal(await open({ what: "a1" }), "opened Quadratics worksheet 4");
  assert.deepEqual(w.opened, ["calculator", "due", "detail:a1"]);
  assert.match(await open({ what: "Chemistry" }), /nothing is called "Chemistry"/);
  assert.equal(await open({ what: "Chemistry", kind: "notebook", paper: "grid" }), "opened Chemistry, page 1");
  assert.equal(w.board(), "board:notebook:chemistry:1");
  assert.equal(await open({ what: "chemistry notebook", page: "new" }), "opened Chemistry, page 2");
  assert.equal(await open({ what: "home" }), "opened home");
  assert.equal(await open({ what: "chemistry" }), "opened Chemistry, page 2", "it reopens where it was left");
  assert.equal(await open({ what: "chemistry", page: "1" }), "opened Chemistry, page 1");
  assert.equal(await open({ what: "chemistry", page: "7" }), "Chemistry has 2 pages");
  const s = w.snap().state;
  assert.equal(s.nodes.get("notebook:chemistry")!.meta.paper, "grid");
  assert.equal([...s.nodes.values()].filter((n) => n.meta.notebook === "notebook:chemistry").length, 2);
  assert.equal(await open({ what: "Exam week", kind: "board" }), "opened Exam week");
  assert.equal(w.board(), "board:exam-week");
});

test("anything can be kept: a fact is found later, a preference reaches the agent's instructions, and a note is short", async () => {
  const w = await seeded();
  const fact = await runTool(w, "b", call("note", { kind: "fact", title: "Locker code", text: "4412, top shelf", tags: ["school"] }), []);
  await runTool(w, "b", call("note", { kind: "preference", title: "Always put new things in a grid" }), []);
  await runTool(w, "b", call("note", { title: "Essay", text: "x".repeat(5000) }), []);
  assert.equal(await runTool(w, "b", call("note", { kind: "assignment", title: "fake" }), []), "that kind is made another way");
  const { state, index } = w.snap();
  const { find } = await import("../kernel/find.ts");
  assert.deepEqual(find(state, index, { words: "locker" }).map((c) => [c.kind, c.title, c.tags]), [["fact", "Locker code", ["kind/fact", "school"]]]);
  assert.ok(fact.startsWith("kept as n:"));
  assert.ok([...state.nodes.values()].every((n) => n.text.length <= 600 || n.kind === "extension"));
  const m = scripted([{ text: "ok", calls: [] }]);
  const w2 = await seeded(m.complete);
  await runTool(w2, "b", call("note", { kind: "preference", title: "Always put new things in a grid" }), []);
  await ask(w2, "hello");
  assert.match(m.seen[0].system, /keep in mind:\n- Always put new things in a grid/);
});

test("a reply of words alone is read once more, and one that carries schoolwork is replaced", async () => {
  const answer = "An enzyme is a biological catalyst that speeds up a reaction without being used up.";
  const leak = scripted([{ text: answer, calls: [] }, { text: "LEAK", calls: [] }]);
  const out = await ask(await seeded(leak.complete), "describe what an enzyme does in one line");
  assert.equal(out.status, "That part is yours to do. I can find the material for it.");
  assert.equal(out.refused, true);
  const clean = scripted([{ text: "Nothing matches that.", calls: [] }, { text: "CLEAN", calls: [] }]);
  assert.equal((await ask(await seeded(clean.complete), "find my spanish notes")).status, "Nothing matches that.");
  const calcHint = scripted([{ text: "", calls: [call("open", { what: "calculator" })] }, { text: "Opened. Moles are mass divided by molar mass.", calls: [] }, { text: "LEAK", calls: [] }]);
  assert.equal((await ask(await seeded(calcHint.complete), "what is 4 g of hydrogen in moles")).status, "The calculator is open. That part is yours to do. I can find the material for it.");
  // a reply that goes with a real action is not sent for a second reading
  const acted = scripted([{ text: "", calls: [call("show", { ids: ["b1"] })] }, { text: "Your mitosis lab is on the board.", calls: [] }]);
  await ask(await seeded(acted.complete), "get me the mitosis lab");
  assert.equal(acted.seen.length, 2);
});
