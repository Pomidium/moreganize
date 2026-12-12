// Run: node --test src/sources/grokbot.test.ts
// The moreganize bot in Grok Bot, against stand-ins: its tool (public/grokbot.mjs) is run for real as the bot would
// run it, against a stand-in GitHub; the app's side is the real code. Grok Bot itself is not here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error the bot's tool is plain JavaScript, served as it is
import { toRead } from "../../public/grokbot.mjs";
import { syncSources } from "./sync.ts";
import { bundleApi } from "./appsScript.ts";
import { parseCode, unseal, sealedIn } from "./reader.ts";
import { firstMessage, codeIn, TOKEN } from "./grokbot.ts";
import { PRESETS } from "../providers.ts";
import { reminders } from "../../kernel/rules.ts";
import { take } from "../agent.ts";
import { memoryWorld } from "../memory.ts";

const NOW = Date.parse("2026-12-12T15:00:00-05:00");
const LINK = "https://classroom.google.com/c/" + btoa("617000111222") + "/a/" + btoa("733000444555") + "/details";
const CHECK = {
  classes: [{ name: "Math 7" }, { name: "Biology P3" }],
  assignments: [
    { link: LINK + "?hl=en", class: "Biology P3", title: "Cell diagram", due: "2026-12-15T23:59-05:00", points: 100, details: "Label the organelles.", turnedIn: false },
    { link: "", class: "Math 7", title: "Worksheet 12", due: "", details: "Odd problems", turnedIn: false },
    { class: "Math 7", title: "Quiz corrections", due: "2026-12-10T08:00-05:00", turnedIn: true },
    { class: "Math 7", title: "" },
  ],
  mail: [{ id: "", from: "Ms Rivera", email: "rivera@school.org", subject: "Lab moved", firstLines: "Bring goggles on Friday", date: "2026-12-11T15:14-05:00" }],
};

test("what the bot wrote down is filed by the app like Google's own answers", async () => {
  const r = toRead(CHECK, NOW);
  assert.deepEqual(r.errors, {});
  assert.deepEqual(r.courses.map((c: { name: string }) => c.name).sort(), ["Biology P3", "Math 7"]);
  const bio = r.courses.find((c: { name: string }) => c.name === "Biology P3").id, math = r.courses.find((c: { name: string }) => c.name === "Math 7").id;
  assert.deepEqual(r.work[bio].map((w: { id: string; alternateLink: string }) => [w.id, w.alternateLink]), [["733000444555", LINK]], "Classroom's own id, and the link without its tail");
  assert.equal(r.work[math].length, 2, "the one with no title is not kept");
  assert.equal(r.submissions[math].length, 1);
  const w = memoryWorld(async () => { throw new Error("no model here"); }, NOW, "bot");
  const got = await syncSources(bundleApi(r), w, { now: NOW, take: (n) => take(w, n, false) });
  assert.deepEqual(got.errors, []);
  const s = w.snap().state, by = (t: string) => [...s.nodes.values()].find((n) => n.title.includes(t))!;
  assert.equal(Number(s.fields.get(by("Cell diagram").id)?.get("due") ?? by("Cell diagram").meta.due), Date.parse("2026-12-15T23:59-05:00"), "due at the moment the bot wrote, whatever zone its computer is in");
  assert.ok(by("Worksheet 12") && by("Lab moved"));
  const due = reminders(s, NOW, NOW + 9 * 3_600_000);
  assert.ok(due.week.includes(by("Cell diagram").id));
  assert.ok(!due.overdue.includes(by("Quiz corrections").id), "turned in is not overdue");
  // the same check again adds nothing
  const n = w.snap().log.size;
  await syncSources(bundleApi(toRead(CHECK, NOW + 1000)), w, { now: NOW + 1000, take: (x) => take(w, x, false) });
  assert.equal(w.snap().log.size, n);
});

test("a part the bot did not read is said, never taken as nothing there", () => {
  assert.match(toRead({ mail: [] }, NOW).errors.classroom, /did not read Classroom/);
  assert.deepEqual(toRead({ assignments: [], mail: [] }, NOW).errors, {}, "empty lists are a reading");
  assert.match(toRead({ assignments: [], mail: [], problems: { mail: "signed out" } }, NOW).errors.gmail, /signed out/);
  for (const nothing of [null, {}, "x", { problems: { classroom: "signed out", mail: "signed out" } }]) assert.match(toRead(nothing, NOW).error, /nothing could be read/);
  const odd = toRead({ assignments: [{ title: 5, class: null, due: "next week", points: "many" }], mail: [{ subject: { a: 1 } }, {}] }, NOW);
  assert.equal(Object.values(odd.work as Record<string, { title: string; dueDate?: object; maxPoints?: number }[]>)[0][0].title, "5");
  assert.equal(Object.values(odd.work as Record<string, { dueDate?: object; maxPoints?: number }[]>)[0][0].dueDate, undefined, "a date that cannot be read is no date");
  assert.equal(odd.mail.length, 1);
});

test("the first message names the tool, the limits and the daily routine, and nothing about being asked by the app", () => {
  const m = firstMessage("https://example.org/app/grokbot.mjs", "America/New_York");
  for (const part of ["https://example.org/app/grokbot.mjs", "America/New_York", "Never open a mail", "Never do my schoolwork", "Daily school check", "Gists: read and write", "grokbot.mjs leave"]) assert.ok(m.includes(part), part);
  assert.ok(m.includes(TOKEN) && new URL(TOKEN).searchParams.get("gists") === "write" && [...new URL(TOKEN).searchParams.keys()].join() === "name,description,expires_in,gists", "the token's form comes filled in: Gists, and no other permission");
  const code = "mg1.0123456789abcdef0123456789abcdef." + "k".repeat(43);
  for (const pasted of [code, `  ${code}\n`, `Paste this into moreganize: \`${code}\`.`, `"${code}"`]) assert.equal(codeIn(pasted), code, pasted);
  assert.equal(codeIn(" mg1.half "), "mg1.half", "half a code stays as typed, to be said to be half");
  for (const gone of ["webhook", "grokbot.mjs answer", "APP ANSWER"]) assert.ok(!m.includes(gone), gone);
  assert.deepEqual(Object.keys(PRESETS), ["radius", "openai", "anthropic"], "the bot is not something the app asks");
});

test("the bot's tool, run as the bot runs it, leaves the day sealed and gives the app's code", async () => {
  // a stand-in GitHub: gists made, changed and read
  const gists = new Map<string, Record<string, string>>();
  const github = createServer((q, a) => {
    let body = ""; q.on("data", (d) => (body += d)); q.on("end", () => {
      const out = (code: number, o: object) => { a.writeHead(code, { "content-type": "application/json" }); a.end(JSON.stringify(o)); };
      if (q.headers.authorization !== "Bearer t0ken") return out(401, { message: "Bad credentials" });
      const id = /^\/gists\/([0-9a-f]+)$/.exec(q.url ?? "")?.[1];
      const files = (id: string) => ({ id, files: Object.fromEntries(Object.entries(gists.get(id)!).map(([n, content]) => [n, { content }])) });
      if (q.method === "POST" && q.url === "/gists") { const nid = "0123456789abcdef0123456789abcdef"; gists.set(nid, {}); for (const [n, f] of Object.entries(JSON.parse(body).files as Record<string, { content: string }>)) gists.get(nid)![n] = f.content; return out(201, files(nid)); }
      if (id && gists.has(id) && q.method === "GET") return out(200, files(id));
      if (id && gists.has(id) && q.method === "PATCH") { for (const [n, f] of Object.entries(JSON.parse(body).files as Record<string, { content: string } | null>)) { if (f) gists.get(id)![n] = f.content; else delete gists.get(id)![n]; } return out(200, files(id)); }
      out(404, { message: "Not Found" });
    });
  });
  await new Promise<void>((ok) => github.listen(0, "127.0.0.1", ok));
  const home = mkdtempSync(join(tmpdir(), "mg-bot-"));
  const env = { ...process.env, MOREGANIZE_BOT_HOME: home, MOREGANIZE_GITHUB_API: "http://127.0.0.1:" + (github.address() as { port: number }).port, MOREGANIZE_GITHUB_TOKEN: "t0ken" };
  const tool = (...args: string[]) => new Promise<string>((ok, no) => execFile(process.execPath, ["public/grokbot.mjs", ...args], { env, encoding: "utf8" }, (e, out, err) => (e ? no(new Error(err || String(e))) : ok(out))));
  try {
    // the daily check, as the bot runs it
    writeFileSync(join(home, "check.json"), JSON.stringify(CHECK));
    const said = await tool("leave", join(home, "check.json"));
    const code = /mg1\.[0-9a-f]+\.[\w-]{43}/.exec(said)![0], c = parseCode(code)!;
    assert.match(said, /3 assignments in 2 classes, 1 mails/);
    assert.equal((await tool("code")).trim(), code);
    const left = await unseal(c.key, sealedIn({ files: { "moreganize.txt": { content: gists.get(c.gist)!["moreganize.txt"] } } }));
    assert.equal(left.courses?.length, 2);
    assert.ok(!JSON.stringify([...gists.values()]).includes("Cell diagram"), "nothing readable lies in the gist");
    await assert.rejects(tool("leave", join(home, "none.json")), /not readable JSON/);
    // reached through a link, as a home folder on another computer may be: it still runs
    symlinkSync(join(process.cwd(), "public"), join(home, "linked"));
    assert.equal(await new Promise<string>((ok, no) => execFile(process.execPath, [join(home, "linked", "grokbot.mjs"), "code"], { env, encoding: "utf8" }, (e, out) => (e ? no(e) : ok(out.trim())))), code);
    assert.match(await tool("answer", "abc123", join(home, "check.json")), /^leave check\.json \| code/, "there is no answering");
    writeFileSync(join(home, "check.json"), JSON.stringify({ ...CHECK, mail: [] }));
    assert.match(await tool("leave", join(home, "check.json")), new RegExp(code.replace(/\./g, "\\.")), "the next day: the same gist, the same code");
    assert.deepEqual(Object.keys(gists.get(c.gist)!), ["moreganize.txt"]);
  } finally { github.close(); }
});
