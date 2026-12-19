import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { ask, take, runTool, TOOLS, STATUS_MAX, placeNew, posField, HOME, readSuggestion, acceptOps } from "./agent.ts";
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
  assert.deepEqual(names, ["clear", "describe", "done", "find", "link", "make", "make_tool", "note", "open", "read", "remind", "run_tool", "show", "tag", "theme"]);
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
  assert.deepEqual(m.seen.map(a=>[a.tools[0].name,a.tier]),[["file","fast"],["propose","fast"]]);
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
  assert.equal(await open({what:"chemistry",page:"next"}), "opened Chemistry, page 2", "next reuses an existing sheet");
  assert.equal(await open({ what: "chemistry", page: "7" }), "Chemistry has 2 pages");
  const s = w.snap().state;
  assert.ok(s.fields.get("notebook:chemistry")?.get(posField(HOME)), "a notebook has a cover on its parent board");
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

test("the agent builds new things: a template and a sticker are placed as ink, a widget opens, and all of it can be undone", async () => {
  const w = await seeded();
  const run = (name: string, args: Record<string, unknown>) => runTool(w, "mk", call(name, args), []);
  assert.match(await run("make", { kind: "template", name: "Cornell notes", shapes: [{ type: "rect", x: 0, y: 0, w: 800, h: 1000 }, { type: "line", x: 240, y: 80, w: 0, h: 760 }, { type: "text", x: 20, y: 20, w: 200, h: 30, text: "Topic:" }, { type: "blob", x: 1, y: 1 }, { type: "text", x: 0, y: 0, w: 1, h: 1, text: "x".repeat(500) }] }), /made template "Cornell notes"/);
  const stored = JSON.parse(w.snap().state.nodes.get("template:cornell-notes")!.text);
  assert.equal(stored.length, 4, "an unknown shape is dropped");
  assert.equal(stored[3].text.length, 60, "a label is short");
  assert.equal(await run("open", { what: "cornell notes" }), "placed Cornell notes on the board");
  assert.equal([...w.snap().state.fields.get(HOME)!.keys()].filter((k) => k.startsWith("ink:")).length, 4);
  await run("make", { kind: "sticker", name: "Star", shapes: [{ type: "text", x: 0, y: 0, w: 64, h: 64, text: "⭐", size: 64 }] });
  assert.equal(await run("open", { what: "star sticker" }), "placed Star on the board");
  await run("make", { kind: "widget", name: "Timer", html: "<button id=b>Start</button><script>b.onclick=()=>moreganize.save({t:Date.now()})</script>" });
  assert.equal(await run("open", { what: "timer" }), "opened Timer");
  assert.deepEqual(w.opened, ["widget:widget:timer"]);
  assert.equal(await run("make", { kind: "essay", name: "x" }), "kind (template, sticker or widget) and a name are needed");
  w.commit("user", [{ op: "revert", batch: "mk" }]);
  const s = w.snap().state;
  assert.ok(!s.nodes.has("template:cornell-notes") && !s.nodes.has("widget:timer") && ![...(s.fields.get(HOME)?.keys() ?? [])].some((k) => k.startsWith("ink:")));
});

test("what the agent stores is read too: a thing that carries schoolwork is taken back", async () => {
  const leak = scripted([
    { text: "", calls: [call("make", { kind: "widget", name: "Mitosis quiz", html: "<p>Q: what happens in anaphase? A: the chromatids are pulled apart</p>" }), call("note", { title: "Essay intro", text: "The Revolution began because of taxes." })] },
    { text: "Made a quiz and saved the intro.", calls: [] }, { text: "LEAK", calls: [] }]);
  const w = await seeded(leak.complete);
  const out = await ask(w, "make me a quiz with the answers and write my intro");
  assert.equal(out.refused, true);
  assert.match(leak.seen.at(-1)!.messages[0].role === "user" ? leak.seen.at(-1)!.messages[0].text : "", /It stored: widget Mitosis quiz: .*chromatids.*\|\| note: Essay intro\. The Revolution began/);
  const s = w.snap().state;
  assert.ok(!s.nodes.has("widget:mitosis-quiz") && ![...s.nodes.values()].some((n) => n.title === "Essay intro"), "both are gone");
  const fine = scripted([{ text: "", calls: [call("make", { kind: "template", name: "Weekly planner", shapes: [{ type: "text", x: 0, y: 0, w: 100, h: 30, text: "Monday" }] })] }, { text: "Made a weekly planner.", calls: [] }, { text: "CLEAN", calls: [] }]);
  const w2 = await seeded(fine.complete);
  assert.equal((await ask(w2, "make a weekly planner template")).status, "Made a weekly planner.");
  assert.ok(fine.seen.every(a=>a.tier==="strong"));
  assert.ok(w2.snap().state.nodes.has("template:weekly-planner"));
});

test("chronology: shown oldest first, tagged by month, and numbered in order", async () => {
  const w = await seeded();
  const at = (y: number, m: number, d: number) => String(new Date(y, m - 1, d, 10).getTime());
  w.commit("source", [{ op: "set", node: "b2", field: "added", value: at(2026, 9, 14) }, { op: "set", node: "a1", field: "added", value: at(2026, 10, 2) }, { op: "set", node: "b1", field: "added", value: at(2026, 10, 20) }]);
  const run = (name: string, args: Record<string, unknown>) => runTool(w, "ch", call(name, args), []);
  assert.match(await run("find", { words: "mitosis" }), /"date":"2026-10-20"/);
  await run("show", { ids: ["b1", "a2", "a1", "b2"], shape: "row", sort: "date" });
  let s = w.snap().state;
  const x = (id: string) => Number(s.fields.get(id)!.get(posField(HOME))!.split(",")[0]);
  assert.ok(x("b2") < x("a1") && x("a1") < x("b1") && x("b1") < x("a2"), "oldest first, the undated one last");
  assert.equal(await run("tag", { ids: ["b1", "a2", "a1", "b2"], by: "month" }), "changed 3 tags on 4; 1 had no date");
  assert.equal(await run("tag", { ids: ["b1", "a1", "b2"], by: "order", under: "Timeline" }), "changed 3 tags on 3");
  s = w.snap().state;
  assert.ok(s.tags.get("b2")!.has("when/2026-09") && s.tags.get("b2")!.has("timeline/01") && s.tags.get("b1")!.has("timeline/03") && s.tags.get("b1")!.has("course/biology"));
  // a new thing arrives in the middle: numbering again replaces the old numbers
  w.commit("source", [{ op: "set", node: "a2", field: "added", value: at(2026, 9, 30) }]);
  await run("tag", { ids: ["b1", "a1", "b2", "a2"], by: "order", under: "timeline" });
  s = w.snap().state;
  assert.deepEqual(["b2", "a2", "a1", "b1"].map((id) => [...s.tags.get(id)!].filter((t) => t.startsWith("timeline/"))), [["timeline/01"], ["timeline/02"], ["timeline/03"], ["timeline/04"]]);
});

test("a thing that arrives filed by a rule pulls the guesses like it along", async () => {
  const w = memoryWorld(never);
  const put = (id: string, text: string, tag: string, by: "user" | "agent") => { w.commit("source", [{ op: "add", node: { id, kind: "scan", title: id, text, meta: {} } }]); w.commit(by, [{ op: "tag", node: id, tag }]); };
  put("bio1", "cell mitosis stages membrane microscope", "course/biology", "user");
  put("g1", "titration molarity acid base burette endpoint", "course/biology", "agent");
  put("g2", "acid base titration curve endpoint indicator", "course/biology", "agent");
  w.commit("source", [{ op: "add", node: { id: "old", kind: "assignment", title: "Titration lab", text: "titration of an acid with a base: molarity at the endpoint, burette", meta: { course: "Chemistry" } } }]);
  w.commit("user", [{ op: "tag", node: "old", tag: "course/chemistry" }]);
  await take(w, { id: "new", kind: "assignment", title: "Acid base titration write-up", text: "report the molarity, the endpoint and the indicator used in the titration", meta: { course: "Chemistry" } }, false);
  const s = w.snap().state;
  assert.deepEqual([...s.tags.get("g2")!], ["course/chemistry"]);
  assert.ok(s.tags.get("bio1")!.has("course/biology"));
});

test("a follow-up can say \"them\": the last exchanges, with the ids that were shown, go with the next request", async () => {
  const m = scripted([{ text: "", calls: [call("tag", { ids: ["b1", "b2"], by: "month" })] }, { text: "Tagged.", calls: [] }]);
  const w = await seeded(m.complete);
  await ask(w, "tag them by when they are from", undefined, [{ q: "show my biology things", a: "Your biology things are on the board.", ids: ["b1", "b2"] }]);
  const first = m.seen[0].messages;
  assert.deepEqual(first.map((x) => x.role), ["user", "assistant", "user"]);
  assert.ok(first[1].role === "assistant" && first[1].text.endsWith("[ids: b1, b2]"));
});

test("search and imports place only missing cards, clear of earlier cards, with reversible placement", async () => {
  const w = await seeded(), field = posField(HOME);
  w.commit("user", [{ op: "set", node: "b1", field, value: "-120,-96" }]);
  const ids = ["b1", "b2", "missing"];
  const ops = placeNew(w, ids);
  assert.deepEqual(ops, [{ op: "set", node: "b2", field, value: "-120,28" }]);
  w.commit("user", ops, "search");
  assert.deepEqual(placeNew(w, ids), []);
  w.commit("user", [{ op: "revert", batch: "search" }]);
  assert.equal(w.snap().state.fields.get("b1")?.get(field), "-120,-96");
  assert.equal(w.snap().state.fields.get("b2")?.get(field), undefined);
});

test('the assistant sees unresolved deadline context in search and details',async()=>{
  const w=memoryWorld(never);
  w.commit('source',[{op:'add',node:{id:'pw',kind:'assignment',title:'Project Week Report',text:'',meta:{due:String(w.clock()-86400000)}}}]);
  const [found]=JSON.parse(await runTool(w,'b',call('find',{words:'report'}),[]));
  const read=JSON.parse(await runTool(w,'b',call('read',{id:'pw'}),[]));
  assert.equal(found.deadline.uncertain,true);
  assert.ok(found.deadline.unknown);
  assert.deepEqual(read.deadline,found.deadline);
});
