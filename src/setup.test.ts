// Run: node --test src/setup.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { checklist, left, keySig, savedModelCheck, type Facts, type Mark } from "./setup.ts";
import { PRESETS, type Settings } from "./providers.ts";

const S: Settings = { provider: "radius", baseUrl: PRESETS.radius.baseUrl, key: "", model: PRESETS.radius.model, googleClientId: "" };
const facts = (s: Partial<Settings> = {}, more: Partial<Facts> = {}): Facts => ({ s: { ...S, ...s }, key: null, google: { state: "off", problems: [] }, signedIn: false, things: 0, ios: false, home: false, ...more });
const line = (f: Facts, id: string) => checklist(f).find((l) => l.id === id)!;
const marks = (f: Facts, id: string) => Object.fromEntries((line(f, id).parts ?? []).map((p) => [p.title.split(/[ ,:]/)[0], p.mark])) as Record<string, Mark>;
const URL_OK = "https://script.google.com/macros/s/AKfycbx123/exec";

test("nothing set up: both asked for, nothing ticked, and the optional lines are not counted", () => {
  const all = checklist(facts());
  assert.deepEqual(all.map((l) => [l.id, l.mark]), [["key", "todo"], ["google", "todo"], ["first", "todo"]]);
  assert.equal(left(all), 2);
});

test("a key is ticked only when the provider has answered with these very settings", () => {
  const s = { key: "sk-abc" };
  assert.equal(line(facts(s), "key").mark, "todo", "typed is not working");
  assert.equal(line(facts(s), "key").act, "try");
  const ok = { sig: keySig({ ...S, ...s }), ok: true, note: "" };
  assert.equal(line(facts(s, { key: ok }), "key").mark, "done");
  assert.equal(line(facts({ key: "sk-other" }, { key: ok }), "key").mark, "todo", "another key is unknown again");
  assert.equal(line(facts({ ...s, model: "another" }, { key: ok }), "key").mark, "todo", "so is another model");
  const bad = line(facts(s, { key: { sig: ok.sig, ok: false, note: "401: invalid key" } }), "key");
  assert.equal(bad.mark, "trouble");
  assert.match(bad.say, /401/);
  assert.equal(line(facts({ key: "sk-abc", model: "" }), "key").mark, "todo", "a key with no model named cannot be asked");
  assert.ok(!keySig({ ...S, key: "sk-secret-value" }).includes("sk-secret"), "the key itself is not in what is remembered");
});

test("Google: choosing not to connect is a choice, not something left", () => {
  const off = facts({ googleWay: "off" });
  assert.equal(line(off, "google").mark, "skipped");
  assert.equal(left(checklist(off)), 1);
});

test("Google by script: address, answer, then each service by itself", () => {
  assert.deepEqual(marks(facts({ googleWay: "script" }), "google"), { Your: "todo", The: "todo", Mail: "todo", Classroom: "todo", Calendar: "todo" });
  assert.equal(marks(facts({ googleWay: "script", googleScript: "https://example.com/x" }), "google").Your, "trouble");
  const s = { googleWay: "script" as const, googleScript: URL_OK };
  assert.equal(marks(facts(s), "google").The, "todo", "pasted, not asked yet");
  const ok = facts(s, { google: { state: "ok", problems: [] } });
  assert.equal(line(ok, "google").mark, "done");
  assert.ok(Object.values(marks(ok, "google")).every((m) => m === "done"));
  // a school that refuses Classroom does not untick the mail
  const school = facts(s, { google: { state: "trouble", problems: ["classroom: Google refused. On a school account this usually means the school's admin has not allowed it."] } });
  assert.deepEqual(marks(school, "google"), { Your: "done", The: "done", Mail: "done", Classroom: "trouble", Calendar: "done" });
  assert.equal(line(school, "google").mark, "trouble");
  // the script cannot be reached at all: that is the answer's trouble, and nothing is known of the services
  const dead = facts(s, { google: { state: "trouble", problems: ["The script could not be reached. Check the address."] } });
  assert.deepEqual(marks(dead, "google"), { Your: "done", The: "trouble", Mail: "todo", Classroom: "todo", Calendar: "todo" });
});

test("Google by the reader on a Mac: the code, what it left, then mail and Classroom (it does not read the calendar)", () => {
  const code = "mg1.0123456789abcdef0123456789abcdef." + "k".repeat(43);
  assert.deepEqual(marks(facts({ googleWay: "reader" }), "google"), { The: "todo", What: "todo", Mail: "todo", Classroom: "todo" });
  assert.equal(marks(facts({ googleWay: "reader", googleReader: "mg1.half" }), "google").The, "trouble");
  const s = { googleWay: "reader" as const, googleReader: code };
  assert.equal(line(facts(s, { google: { state: "ok", problems: [] } }), "google").mark, "done");
  const out = facts(s, { google: { state: "trouble", problems: ["The reader: it is signed out of the school account. On the Mac, double-click Connect school account."] } });
  assert.deepEqual(marks(out, "google"), { The: "done", What: "trouble", Mail: "todo", Classroom: "todo" });
  const partly = facts(s, { google: { state: "trouble", problems: ["classroom: Navigation timeout"] } });
  assert.deepEqual(marks(partly, "google"), { The: "done", What: "done", Mail: "done", Classroom: "trouble" });
});

test("Google by Cloud ID: ID, sign-in, school services without board backup; a sign-in that ran out is not done", () => {
  const s = { googleClientId: "x.apps.googleusercontent.com" };
  assert.deepEqual(marks(facts({ googleWay: "cloud" }), "google"), { Client: "todo", Signed: "todo", Mail: "todo", Classroom: "todo", Calendar: "todo" });
  assert.equal(marks(facts(s, { google: { state: "out", problems: [] } }), "google").Signed, "todo", "an ID alone (the way is then taken to be cloud)");
  const on = facts(s, { signedIn: true, google: { state: "ok", problems: [] } });
  assert.equal(line(on, "google").mark, "done");
  const lapsed = facts(s, { signedIn: false, google: { state: "out", problems: [] } });
  assert.deepEqual(marks(lapsed, "google"), { Client: "done", Signed: "todo", Mail: "todo", Classroom: "todo", Calendar: "todo" });
  const partial = facts(s, { signedIn: true, google: { state: "trouble", problems: ["Not allowed at sign-in: gmail.readonly. Connect again and tick every box."] } });
  assert.deepEqual(marks(partial, "google"), { Client: "done", Signed: "done", Mail: "trouble", Classroom: "done", Calendar: "done" });
  const blocked = facts(s, { google: { state: "trouble", problems: ["The sign-in window was blocked. Allow pop-ups for this page and tap again."] } });
  assert.equal(marks(blocked, "google").Signed, "trouble");
});

test("the first thing and the Home Screen: shown, never counted", () => {
  const f = facts({ key: "k", googleWay: "off" }, { key: { sig: keySig({ ...S, key: "k" }), ok: true, note: "" }, ios: true });
  const all = checklist(f);
  assert.deepEqual(all.map((l) => [l.id, l.mark]), [["key", "done"], ["google", "skipped"], ["first", "todo"], ["home", "todo"]]);
  assert.equal(left(all), 0);
  assert.equal(line({ ...f, things: 3, home: true }, "first").mark, "done");
  assert.equal(line({ ...f, home: true }, "home").mark, "done");
  assert.ok(!checklist(facts()).some((l) => l.id === "home"), "not offered where there is no Home Screen");
});

test('school onboarding: a code, an empty check, actual imports and a stale collector differ',()=>{
  const s={composioCode:'cp1.school.example.workers.dev.'+'x'.repeat(43)};
  const report={collector:'mac' as const,gmail:{checked:123,received:true},classroom:{checked:123,received:false}};
  const google={state:'ok' as const,problems:[],report};
  assert.equal(line(facts(s),'google').mark,'todo');
  assert.equal(line(facts(s,{google}),'google').mark,'todo');
  report.classroom.received=true;
  assert.equal(line(facts(s,{google}),'google').mark,'done');
  assert.equal(line(facts(s,{google:{...google,state:'trouble',problems:['gmail: Updates are late.']}}),'google').mark,'trouble');
});

test("savedModelCheck rejects stale and failed checks consistently with checklist", () => {
  const active: Settings = { ...S, key: "sk-abc", fastModel: "claude-haiku-5-5" };
  const ok = { sig: keySig(active), ok: true, note: "" };
  const bad = { sig: keySig(active), ok: false, note: "It answered 401: invalid" };
  assert.equal(savedModelCheck(active, ok, "strong").status, "verified");
  assert.equal(savedModelCheck(active, bad, "strong").status, "refused");
  assert.equal(savedModelCheck({ ...active, baseUrl: PRESETS.openai.baseUrl }, ok, "strong").status, "untested");
  assert.equal(savedModelCheck({ ...active, model: "other" }, bad, "strong").status, "untested");
  assert.equal(savedModelCheck({ ...active, fastModel: "" }, ok, "fast").status, "untested");
});
