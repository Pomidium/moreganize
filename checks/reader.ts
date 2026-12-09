// The reader, run for real in Chrome against stand-in pages laid out the way it expects Classroom and Gmail to be,
// and what it read put through the app's own sync. Not checked here: Google's real pages, and leaving it online.
//   node checks/reader.ts
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bundleApi } from "../src/sources/appsScript.ts";
import { syncSources } from "../src/sources/sync.ts";
import { memoryWorld } from "../src/memory.ts";
import { take } from "../src/agent.ts";

const c1 = btoa("617000111222"), w1 = btoa("733000444555"), w2 = btoa("733000444556"), w3 = btoa("733000444557");
const pages: Record<string, string> = {
  "/c/u/0/h": `<main><a href="/c/u/0/c/${c1}"><div>Biology P3</div><div>Ms Rivera</div></a></main>`,
  "/c/u/0/a/not-turned-in/all": `<main><button aria-expanded="false" onclick="this.setAttribute('aria-expanded','true');document.getElementById('l').hidden=false">This week</button>
    <div id="l"></div><script>setTimeout(()=>{l.hidden=true;l.innerHTML='<a href="/c/u/0/c/${c1}/a/${w1}/details">Cell diagram</a><a href="/c/u/0/c/${c1}/a/${w2}/details">Reading log</a>'},300)</script></main>`,
  "/c/u/0/a/missing/all": `<main>Nothing missing</main>`,
  "/c/u/0/a/turned-in/all": `<main><a href="/c/u/0/c/${c1}/a/${w3}/details">Lab safety quiz</a></main>`,
  [`/c/u/0/c/${c1}/a/${w1}/details`]: `<header><h1>Classroom</h1></header><main><h1>Cell diagram</h1><div>Ms Rivera</div><div>100 points</div><div>Due Tomorrow, 8:00 AM</div><p>Label the organelles.</p></main>`,
  [`/c/u/0/c/${c1}/a/${w2}/details`]: `<main><h1>Reading log</h1><div>No due date</div><p>Chapters 4 &amp; 5</p></main>`,
  "/m/mail/u/0/": `<table><tr class="zA"><td class="yW"><span email="rivera@school.org" name="Ms Rivera">Ms Rivera</span></td><td><span data-legacy-thread-id="19abc"></span><span class="bog">Lab moved</span><span class="y2"> - Bring goggles on Friday</span></td><td class="xW"><span title="Tue, Dec 8, 2026, 3:14 PM">Dec 8</span></td></tr>
    <tr class="zA"><td class="yW"><span email="office@school.org" name="Office">Office</span></td><td><span data-legacy-thread-id="19abd"></span><span class="bog">Early release</span><span class="y2"> - School ends at noon</span></td><td class="xW"><span title="Mon, Dec 7, 2026, 9:00 AM">Dec 7</span></td></tr></table>`,
};
const server = createServer((q, s) => { const body = pages[q.url!.split("?")[0]]; s.writeHead(body ? 200 : 404, { "content-type": "text/html; charset=utf-8" }); s.end(body ?? "none"); });
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
const at = "http://127.0.0.1:" + (server.address() as { port: number }).port, home = mkdtempSync(join(tmpdir(), "mg-reader-"));
let failed = 0;
const check = (what: string, ok: boolean, note = "") => { console.log((ok ? "ok    " : "FAIL  ") + what + (note ? "  [" + note + "]" : "")); if (!ok) failed++; };
try {
  const run = () => new Promise<any>((ok, no) => execFile(process.execPath, ["reader/read.ts", "read", "--show"], { encoding: "utf8", env: { ...process.env, MG_READER_HOME: home, MG_CLASSROOM: at + "/c", MG_MAIL: at + "/m" } }, (e, out) => e ? no(e) : ok(JSON.parse(out.slice(out.indexOf("\n{") + 1)))));
  const b = await run();
  const work = b.work?.["617000111222"] ?? [];
  check("the class, with the id Google's API uses", b.courses?.length === 1 && b.courses[0].name === "Biology P3", JSON.stringify(b.courses));
  check("both assignments, found behind a folded list and read from their own pages", work.length === 2 && work.some((w: { title: string; maxPoints?: number; dueDate?: object }) => w.title === "Cell diagram" && w.maxPoints === 100 && w.dueDate) && work.some((w: { title: string; dueDate?: object }) => w.title === "Reading log" && !w.dueDate), JSON.stringify(work.map((w: { title: string }) => w.title)));
  check("what was turned in is said to be", b.submissions?.["617000111222"]?.[0]?.courseWorkId === "733000444557");
  check("the inbox rows, unopened", b.mail?.length === 2 && b.mail[0].id === "19abc" && b.mail[0].snippet === "Bring goggles on Friday", JSON.stringify(b.mailIds));
  check("no trouble reported", Object.keys(b.errors ?? {}).length === 0, JSON.stringify(b.errors));
  const w = memoryWorld(async () => { throw new Error("no model"); }, Date.now(), "check");
  const first = await syncSources(bundleApi(b), w, { now: Date.now(), take: (n) => take(w, n, false) });
  const nodes = [...w.snap().state.nodes.values()], cell = nodes.find((n) => n.title === "Cell diagram");
  const tomorrow8 = new Date(); tomorrow8.setDate(tomorrow8.getDate() + 1); tomorrow8.setHours(8, 0, 0, 0);
  check("the app files it as it files Google's own answers: 2 assignments, 2 mails", first.errors.length === 0 && nodes.filter((n) => n.kind === "assignment").length === 2 && nodes.filter((n) => n.kind === "email").length === 2, first.errors.join("; "));
  check("the due date is tomorrow at 8, in this machine's time", Number(cell?.meta.due) === tomorrow8.getTime() && cell?.id === "classroom:617000111222:733000444555", `${cell?.id} ${new Date(Number(cell?.meta.due))}`);
  const again = await syncSources(bundleApi(await run()), w, { now: Date.now(), take: (n) => take(w, n, false) });
  check("a second reading writes nothing new", again.added === 0 && again.updated === 0, JSON.stringify(again));
} finally { server.close(); await new Promise((r) => setTimeout(r, 800)); rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
