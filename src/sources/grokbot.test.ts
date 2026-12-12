// Run: node --test src/sources/grokbot.test.ts
// The moreganize bot in Grok Bot, against stand-ins: its tool (public/grokbot.mjs) is run for real as the bot would
// run it, against a stand-in GitHub; the app's side is the real code. Grok Bot itself is not here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error the bot's tool is plain JavaScript, served as it is
import { toRead, toAnswer, okId } from "../../public/grokbot.mjs";
import { syncSources } from "./sync.ts";
import { bundleApi } from "./appsScript.ts";
import { parseCode, unseal, address, sealedIn } from "./reader.ts";
import { answerAddress, firstMessage, newId } from "./grokbot.ts";
import { complete, quick, type Settings } from "../providers.ts";
import { classify } from "../../kernel/rules.ts";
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

test("a reply is kept to words and calls", () => {
  assert.deepEqual(toAnswer("abc123", "Two things are due."), { id: "abc123", text: "Two things are due.", calls: [] });
  assert.deepEqual(toAnswer("abc123", { text: 7, calls: [{ name: "find", args: { words: "math" } }, { name: "" }, null, { name: "show", args: [1] }] }),
    { id: "abc123", text: "7", calls: [{ id: "abc123-1", name: "find", args: { words: "math" } }, { id: "abc123-2", name: "show", args: {} }] });
  assert.ok(okId(newId()) && !okId("../x") && !okId("ab"));
});

test("the first message names the tool, the limits and both routines", () => {
  const m = firstMessage("https://example.org/app/grokbot.mjs", "America/New_York");
  for (const part of ["https://example.org/app/grokbot.mjs", "America/New_York", "Never open a mail", "Never do my schoolwork", "Daily school check", "moreganize app", "Gists: read and write", "grokbot.mjs leave", "grokbot.mjs answer"]) assert.ok(m.includes(part), part);
});

test("asked from the app, the bot's tool leaves a sealed reply and the app opens it", async () => {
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
    await assert.rejects(tool("answer", "../../x", join(home, "check.json")), /which question/);

    // the app asks: its request goes to the webhook; the stand-in Bot does the app answer procedure with the tool
    const hook = "https://hooks.grokbot.example/r/abc";
    const s: Settings = { provider: "grokbot", baseUrl: hook, key: "whk", model: "moreganize", googleClientId: "", googleWay: "reader", googleBot: true, googleReader: code };
    const seen: string[] = [];
    let slow = 2;
    const request = async (url: string, init?: RequestInit): Promise<Response> => {
      const method = init?.method ?? "GET";
      assert.notEqual(classify(method, url, "hooks.grokbot.example", address(code)), "reach", "the gate lets the app make this request: " + method + " " + url);
      seen.push(method + " " + url.split("?")[0]);
      if (url === hook) {
        assert.equal((init!.headers as Record<string, string>).authorization, "Bearer whk");
        const ask = JSON.parse(String(init!.body)).moreganize;
        assert.deepEqual(Object.keys(ask), ["do", "id", "system", "tools", "messages"], "what to do comes first");
        assert.ok(ask.do.includes(`grokbot.mjs answer ${ask.id} `), "with the command written out for this very question");
        writeFileSync(join(home, "reply.json"), JSON.stringify(ask.messages.length === 1 ? { text: "", calls: [{ name: ask.tools[0].name, args: { words: "due" } }] } : { text: "Cell diagram is due Tuesday.", calls: [] }));
        setTimeout(() => void tool("answer", ask.id, join(home, "reply.json")), 30);
        return new Response("{}", { status: 200 });
      }
      const f = /^https:\/\/gist\.githubusercontent\.com\/raw\/([0-9a-f]+)\/(answer-[\w-]+\.txt)\?t=\d+$/.exec(url);
      assert.ok(f, url);
      const text = gists.get(f[1])?.[f[2]];
      return text && slow-- <= 0 ? new Response(text, { status: 200 }) : new Response("404: Not Found", { status: 404 });
    };
    const tools = [{ name: "find", description: "find things", parameters: { type: "object", properties: { words: { type: "string" } } } }];
    const first = await complete({ system: "You are the app.", tools, messages: [{ role: "user", text: "what is due?" }] }, s, request, 40);
    assert.deepEqual(first.calls.map((k) => [k.name, k.args]), [["find", { words: "due" }]]);
    const second = await complete({ system: "You are the app.", tools, messages: [{ role: "user", text: "what is due?" }, { role: "assistant", text: "", calls: first.calls }, { role: "tool", id: first.calls[0].id, name: "find", text: "Cell diagram, due Dec 15" }] }, s, request, 40);
    assert.deepEqual(second, { text: "Cell diagram is due Tuesday.", calls: [] });
    assert.deepEqual(Object.keys(gists.get(c.gist)!).filter((n) => n.startsWith("answer-")).length, 1, "an old reply is cleared when the next is left");
    assert.ok(gists.get(c.gist)!["moreganize.txt"], "and the day's reading is still there");
    assert.equal(seen.filter((x) => x.startsWith("POST")).length, 2);

    // what stands in the way is said
    await assert.rejects(complete({ system: "", tools: [], messages: [{ role: "user", text: "x" }] }, { ...s, googleBot: false }, request, 40), /connect it first/);
    await assert.rejects(complete({ system: "", tools: [], messages: [{ role: "user", text: "x", image: { data: "AA", mime: "image/png" } }] }, s, request, 40), /pictures/);
    await assert.rejects(complete({ system: "", tools: [], messages: [{ role: "user", text: "x" }] }, s, async () => new Response("no such routine", { status: 404 }), 40), /answered 404/);
    assert.equal(quick(s), false, "the bot is not asked to sort each thing or to read pictures");
    assert.equal(answerAddress(code, "../x", 1), "");
  } finally { github.close(); }
});
