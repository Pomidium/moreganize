import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { ask, take, runTool, TOOLS, STATUS_MAX, posField, HOME } from "./agent.ts";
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
  assert.deepEqual(names, ["board", "clear", "done", "find", "link", "make_tool", "read", "remind", "run_tool", "show", "tag", "theme"]);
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
