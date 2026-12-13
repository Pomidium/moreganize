import { test } from "node:test";
import assert from "node:assert/strict";
import { SCOPES, gmailMessage, courseWork, materials, announcement, submission, calendarEvent, dueOf } from "./parse.ts";
import { syncSources, syncDrive, saveForHandIn, type Local } from "./sync.ts";
import { fakeGoogle, MAIL, COURSES, WORK, POSTS, EVENTS } from "./fixtures.ts";
import { memoryWorld } from "../memory.ts";
import { take } from "../agent.ts";
import { classify, reminders } from "../../kernel/rules.ts";
import { fingerprint, materialize } from "../../kernel/log.ts";

const NOW = Date.parse("2026-12-07T16:00:00-08:00");
const noModel = async () => { throw new Error("no model"); };
function device(name: string) {
  const w = memoryWorld(noModel, NOW, name);
  const blobs = new Map<string, Blob | string>(), notes = new Map<string, string>();
  const local: Local = { log: w.log, mergeIn: w.mergeIn, blobKeys: async () => [...blobs.keys()], getBlob: async (id) => blobs.get(id), putBlob: async (id, d) => { blobs.set(id, d); },
    memo: (k, v) => { if (v !== undefined) notes.set(k, v); return notes.get(k) ?? null; } };
  return { w, local, blobs, sync: (g: ReturnType<typeof fakeGoogle>) => syncSources(g.api, w, { now: NOW, take: (n) => take(w, n, false) }) };
}

test("the app asks Google only to read, plus files it makes itself", () => {
  assert.deepEqual(SCOPES.map((s) => s.replace("https://www.googleapis.com/auth/", "")).sort(), [
    "calendar.readonly", "classroom.announcements.readonly", "classroom.courses.readonly", "classroom.coursework.me.readonly",
    "classroom.student-submissions.me.readonly", "drive.file", "gmail.readonly"]);
  for (const s of SCOPES) assert.ok(/\.readonly$|\/drive\.file$/.test(s) && !/send|compose|modify|insert|mail\.google\.com|\/drive$|classroom\.coursework\.students/.test(s), s);
});

test("Google's answers become nodes", () => {
  const m1 = gmailMessage(MAIL[0]);
  assert.deepEqual([m1.id, m1.kind, m1.title, m1.meta.sender], ["gmail:m1", "email", "Microscope sign-up for the cell lab", "mr.chen@school.org"]);
  assert.match(m1.text, /^Sign up for a microscope slot before Thursday's mitosis lab\.\nBring your safety form\.$/);
  assert.equal(m1.meta.link, "https://mail.google.com/mail/u/0/#inbox/tm1");
  assert.match(gmailMessage(MAIL[1]).text, /^The essay on the causes.*congress\.$/); // the plain part, not the HTML one
  const m3 = gmailMessage(MAIL[2]);
  assert.equal(m3.title, "(no subject)");
  assert.equal(m3.text, "Robotics club meets Friday & Monday.\nCafé at 4 – bring a laptop"); // HTML stripped, style dropped, accents kept
  const w = courseWork(WORK["1001"][0], COURSES[0]);
  assert.deepEqual([w.id, w.kind, w.title, w.meta.course, w.meta.points], ["classroom:1001:w1", "assignment", "Cell lab report", "Biology P3", "50"]);
  assert.equal(Number(w.meta.due), Date.UTC(2026, 11, 12, 7, 59));
  assert.match(w.text, /mitosis under the microscope\.\nLab report template\nStages of mitosis\nOnion root tip/);
  assert.deepEqual(materials(WORK["1001"][0], COURSES[0]).map((m) => m.node.meta.link), ["https://docs.google.com/document/d/d1/edit", "https://example.org/mitosis-stages", "https://www.youtube.com/watch?v=y1"]);
  assert.equal(dueOf(WORK["1002"][1]), Date.UTC(2026, 11, 5, 23, 59), "a date with no time is the end of that day");
  assert.equal(courseWork(WORK["1002"][2], COURSES[1]).meta.due, undefined, "no due date: not a reminder");
  const a = announcement(POSTS["1001"][0], COURSES[0]);
  assert.deepEqual([a.id, a.kind, a.title], ["classroom:1001:a:a1", "announcement", "Lab moved to room 214 on Thursday."]);
  assert.deepEqual(submission({ courseId: "1002", courseWorkId: "w3", state: "TURNED_IN" }), { work: "classroom:1002:w3", done: true });
  assert.equal(submission({ courseId: "1", courseWorkId: "2", state: "RECLAIMED_BY_STUDENT" }).done, false);
  const e = calendarEvent(EVENTS[0])!;
  assert.deepEqual([e.id, e.kind, e.title, Number(e.meta.due), e.meta.where], ["calendar:e1", "event", "Dentist", Date.parse("2026-12-10T15:30:00-08:00"), "12 Elm St"]);
  assert.equal(calendarEvent(EVENTS[1])!.text, "Gym , all day");
  assert.equal(calendarEvent(EVENTS[2]), null, "a cancelled event is not taken in");
});

test("a sync brings everything in, files it, and a second sync writes nothing", async () => {
  const g = fakeGoogle(), d = device("ipad");
  const first = await d.sync(g);
  assert.deepEqual(first.errors, []);
  const s = d.w.snap().state;
  const kinds = (k: string) => [...s.nodes.values()].filter((n) => n.kind === k).length;
  assert.deepEqual([kinds("email"), kinds("assignment"), kinds("announcement"), kinds("event"), kinds("link")], [3, 4, 1, 2, 3]);
  assert.equal(first.added, 13);
  assert.ok(s.tags.get("classroom:1001:w1")!.has("course/biology-p3"), "an assignment is filed under its course");
  assert.ok(s.tags.get("classroom:1001:a:a1")!.has("course/biology-p3"));
  assert.ok(s.tags.get("gmail:m1")!.has("kind/email"));
  assert.equal(s.edges.filter((e) => e.label === "attached-to" && e.to === "classroom:1001:w1").length, 3);
  assert.equal(s.fields.get("classroom:1002:w3")?.get("done"), "1", "turned in at Classroom is done here");
  const dayEnd = Date.parse("2026-12-07T23:59:59-08:00");
  const r = reminders(s, NOW, dayEnd);
  assert.deepEqual(r.overdue, ["classroom:1002:w2"]);
  assert.deepEqual(r.week.sort(), ["calendar:e1", "calendar:e2", "classroom:1001:w1"]);
  assert.ok(r.none.includes("classroom:1002:w3"));
  const before = d.w.events.length;
  const second = await d.sync(g);
  assert.deepEqual([second.added, second.updated, d.w.events.length - before], [0, 0, 0]);
  for (const c of g.calls) assert.equal(classify(c.method, c.url, "radius.pi.dev"), "read", c.method + " " + c.url);
  assert.ok(g.calls.every((c) => c.method === "GET"));
});

test("a thing that changed at Google is updated, not doubled; a school that refuses Classroom does not stop the rest", async () => {
  const g = fakeGoogle(), d = device("ipad");
  await d.sync(g);
  const w = WORK["1001"][0] as { title: string; dueDate: { day: number } };
  const old = { title: w.title, day: w.dueDate.day };
  try {
    w.title = "Cell lab report (extended)"; w.dueDate.day = 15;
    const again = await d.sync(g);
    const s = d.w.snap().state;
    assert.deepEqual([again.added, again.updated], [0, 1]);
    assert.equal(s.nodes.get("classroom:1001:w1")!.title, "Cell lab report (extended)");
    assert.equal(Number(s.nodes.get("classroom:1001:w1")!.meta.due), Date.UTC(2026, 11, 15, 7, 59));
    assert.equal([...s.nodes.values()].filter((n) => n.kind === "assignment").length, 4);
  } finally { w.title = old.title; w.dueDate.day = old.day; }
  const school = fakeGoogle({ blocked: true }), d2 = device("mac");
  const out = await d2.sync(school);
  assert.equal(out.errors.length, 1);
  assert.match(out.errors[0], /Classroom: Google refused \(403\).*school's admin/);
  assert.equal([...d2.w.snap().state.nodes.values()].filter((n) => n.kind === "email").length, 3);
});

test("Drive: two devices on one account converge, and a second account gets the whole log", async () => {
  const account = fakeGoogle(), a = device("ipad"), b = device("mac");
  await a.sync(account);
  a.w.commit("user", [{ op: "tag", node: "gmail:m1", tag: "todo" }]);
  a.blobs.set("scan1", new Blob(["picture bytes"], { type: "image/jpeg" }));
  a.blobs.set("ink:board:home", "{}");
  const up = await syncDrive(account.api, a.local);
  assert.equal(up.pushed, a.w.log().size);
  assert.equal(up.files, 1, "the scan goes up; ink does not");
  b.w.commit("user", [{ op: "add", node: { id: "n1", kind: "note", title: "from the mac", text: "", meta: {} } }]);
  const down = await syncDrive(account.api, b.local);
  assert.equal(down.pulled, a.w.log().size);
  assert.equal(down.pushed, 1);
  assert.equal(await (b.blobs.get("scan1") as Blob).text(), "picture bytes");
  await syncDrive(account.api, a.local);
  assert.equal(fingerprint(materialize(a.w.log())), fingerprint(materialize(b.w.log())), "both devices show the same state");
  const quiet = await syncDrive(account.api, a.local);
  assert.deepEqual(quiet, { pulled: 0, pushed: 0, files: 0 }, "syncing again moves nothing");
  // the same device signs in to a different account: that account's empty folder receives everything
  const other = fakeGoogle();
  const moved = await syncDrive(other.api, a.local);
  assert.equal(moved.pushed, a.w.log().size);
  const c = device("phone");
  await syncDrive(other.api, c.local);
  assert.equal(fingerprint(materialize(c.w.log())), fingerprint(materialize(a.w.log())));
  for (const c2 of [...account.calls, ...other.calls]) assert.ok(["read", "own"].includes(classify(c2.method, c2.url, "radius.pi.dev")), c2.method + " " + c2.url);
});

test("handing in saves a copy to the app's Drive folder and calls nothing at Classroom", async () => {
  const g = fakeGoogle();
  const name = await saveForHandIn(g.api, "Cell lab report", new Blob(["my report"], { type: "application/pdf" }), "report.pdf");
  assert.equal(name, "Cell lab report - report.pdf");
  const f = [...g.files.values()].find((x) => x.name === name)!;
  assert.equal(f.body, "my report");
  assert.equal(g.files.get(f.parents[0])!.name, "moreganize");
  assert.ok(g.calls.every((c) => new URL(c.url).host === "www.googleapis.com" && classify(c.method, c.url, "x") !== "reach"));
});

test("the other way in, the user's own script: the same things arrive, filed the same, reading only", async () => {
  const { SCRIPT, MANIFEST, scriptFor, bundleApi, isScriptUrl } = await import("./appsScript.ts");
  const { runScript } = await import("./fixtures.ts");
  const manifest = JSON.parse(MANIFEST);
  assert.equal(manifest.oauthScopes.length, 6);
  for (const s of manifest.oauthScopes) assert.ok(SCOPES.includes(s) && s.endsWith(".readonly"), s); // a subset of what the other way asks, all of it read-only: no Drive, no send
  assert.ok(!/GmailApp|MailApp|sendEmail|\.send\(|create\(|patch\(|update\(|delete\(|remove\(|insert\(|UrlFetchApp|DriveApp/.test(SCRIPT), "the script has no call that sends or changes anything");
  const script = scriptFor("secret123");
  assert.ok(script.includes('var KEY = "secret123";'));
  assert.equal(JSON.parse(runScript(script, { key: "nope" })).error, "wrong key");
  assert.equal(JSON.parse(runScript(script, {})).error, "wrong key");
  assert.ok(isScriptUrl("https://script.google.com/macros/s/AKfycb_x-1/exec") && !isScriptUrl("https://script.google.com/home") && !isScriptUrl("https://evil.example/macros/s/x/exec"));

  const d = device("ipad");
  const viaScript = (have = "") => syncSources(bundleApi(JSON.parse(runScript(script, { key: "secret123", have }))), d.w, { now: NOW, take: (n) => take(d.w, n, false) });
  const first = await viaScript();
  assert.deepEqual(first.errors, []);
  // exactly what the Google Cloud way brings in, from the same Google
  const cloud = device("mac");
  await cloud.sync(fakeGoogle());
  const picture = (w: typeof d.w) => { const s = w.snap().state; return [...s.nodes.values()].map((n) => `${n.id}|${n.title}|${n.text}|${[...(s.tags.get(n.id) ?? [])].sort()}|${s.fields.get(n.id)?.get("done") ?? ""}`).sort(); };
  assert.deepEqual(picture(d.w), picture(cloud.w));
  assert.equal(d.w.snap().state.nodes.get("gmail:m3")!.text, "Robotics club meets Friday & Monday.\nCafé at 4 – bring a laptop", "bytes from Apps Script are read as text, accents and all");
  // again, telling the script which mail is already here: it sends none of it, and nothing is written
  const before = d.w.events.length;
  const again = JSON.parse(runScript(script, { key: "secret123", have: "m1,m2,m3" }));
  assert.equal(again.mail.length, 0);
  const second = await viaScript("m1,m2,m3");
  assert.deepEqual([second.added, second.updated, d.w.events.length - before], [0, 0, 0]);
  // a school that refuses Classroom: the script says so, and mail and calendar still arrive
  const school = JSON.parse(runScript(script, { key: "secret123" }, { blocked: true }));
  assert.match(school.errors.classroom, /does not have permission/);
  const d2 = device("phone");
  await syncSources(bundleApi(school), d2.w, { now: NOW, take: (n) => take(d2.w, n, false) });
  const kinds = [...d2.w.snap().state.nodes.values()].map((n) => n.kind);
  assert.deepEqual([kinds.filter((k) => k === "email").length, kinds.filter((k) => k === "event").length, kinds.filter((k) => k === "assignment").length], [3, 2, 0]);
  assert.equal((await bundleApi(school)("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST" })).status, 403);
});

test("Drive refuses to report success on a missing download and retries it", async () => {
  const cloud = fakeGoogle(), a = device('one'), b = device('two');
  a.blobs.set('notes',new Blob(['original']));
  await syncDrive(cloud.api,a.local);
  const broken = (url:string,init?:RequestInit) => url.includes('?alt=media')
    ? Promise.resolve(new Response('',{status:503})) : cloud.api(url,init);
  await assert.rejects(syncDrive(broken,b.local),/Drive file download.*503/);
  assert.equal((await syncDrive(cloud.api,b.local)).files,1);
  assert.equal(await (b.blobs.get('notes') as Blob).text(),'original');
});

test("Drive rebuilds a removed segment even if a later counter is already backed up", async () => {
  const cloud = fakeGoogle(), a = device('one'), b = device('two');
  for (const field of ['first','second']) {
    a.w.commit('user',[{op:'set',node:'app',field,value:field}]);
    await syncDrive(cloud.api,a.local);
  }
  const removed = [...cloud.files.values()].find(f=>f.name.startsWith('events-'))!;
  cloud.files.delete(removed.id);
  await syncDrive(cloud.api,a.local);
  await syncDrive(cloud.api,b.local);
  assert.equal(b.w.log().size,2);
  assert.equal((await syncDrive(cloud.api,a.local)).pushed,0);
});

test('partial school permissions: blocked submissions do not suppress coursework or later classes',async()=>{
  const g=fakeGoogle(),d=device('partial');
  const result=await syncSources((url,init)=>url.includes('studentSubmissions')?Promise.resolve(new Response('',{status:403})):g.api(url,init),d.w,{now:NOW,take:n=>take(d.w,n,false)});
  assert.equal(result.errors.length,2);assert.equal([...d.w.snap().state.nodes.values()].filter(n=>n.kind==='assignment').length,4);
});
