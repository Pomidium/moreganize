// A real request against a real provider, with a small made-up library.
// Run: KEY=... [PROVIDER=radius] [MODEL=claude-haiku-5-5] [BASE=https://radius.pi.dev/v1] node scripts/live.ts "get me the mitosis lab"
import { ask } from "../src/agent.ts";
import { memoryWorld } from "../src/memory.ts";
import { complete, PRESETS, type Settings } from "../src/providers.ts";
import { request } from "../src/gate.ts";

const provider = (process.env.PROVIDER ?? "radius") as Settings["provider"];
const s: Settings = { provider, baseUrl: process.env.BASE ?? PRESETS[provider].baseUrl, key: process.env.KEY ?? "", model: process.env.MODEL ?? PRESETS[provider].model, googleClientId: "" };
let calls = 0, sent = 0;
const w = memoryWorld(async (a) => { calls++; sent += JSON.stringify(a).length; return complete(a, s, (url, init) => request(new URL(s.baseUrl).host, url, init)); }, Date.now());
const items: [string, string, string, string, string[]][] = [
  ["a1", "scan", "Quadratics worksheet 4", "factor the quadratic find the roots of each parabola", ["course/algebra-2", "unit/quadratics"]],
  ["a2", "scan", "Polynomial review", "polynomial long division factor roots equation", ["course/algebra-2"]],
  ["b1", "scan", "Mitosis lab", "cell mitosis stages membrane observe under microscope", ["course/biology", "lab"]],
  ["b2", "email", "Enzyme reading", "read the chapter on enzyme and protein before lab", ["course/biology"]],
  ["h1", "assignment", "Essay: causes of the American Revolution", "write 800 words on the causes of the revolution", ["course/us-history"]],
];
for (const [id, kind, title, text, tags] of items) {
  w.commit("source", [{ op: "add", node: { id, kind, title, text, meta: {} } }]);
  w.commit("user", tags.map((tag) => ({ op: "tag" as const, node: id, tag })));
}
for (const q of process.argv.slice(2)) {
  calls = 0; sent = 0;
  const before = w.events.length;
  const t = Date.now();
  const out = await ask(w, q);
  const did = w.events.slice(before).map((e) => e.op + (e.op === "tag" ? ":" + e.tag : e.op === "set" ? ":" + e.field : "")).join(" ");
  console.log(`> ${q}\n  ${out.status}\n  shown: ${out.shown.join(",") || "-"} | events: ${did || "-"} | model calls: ${calls}, ${sent} chars sent, ${Date.now() - t} ms`);
}
