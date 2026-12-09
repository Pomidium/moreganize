import { test } from "node:test";
import assert from "node:assert/strict";
import * as P from "./pages.ts";
import { seal, unseal, newKey, makeCode, parseCode, address, sealedIn, FILE, ago } from "../src/sources/reader.ts";
import { dueOf } from "../src/sources/parse.ts";

const NOW = new Date(2026, 11, 9, 10, 0).getTime(); // Wednesday 9 December 2026, 10:00 on this machine
const at = (y: number, m: number, d: number, h = 23, min = 59) => new Date(y, m - 1, d, h, min).getTime();

test("a due line as Classroom writes it is the moment it means, in this machine's time", () => {
  assert.equal(P.dueFrom("Essay\nDue Dec 12, 11:59 PM\n100 points", NOW), at(2026, 12, 12));
  assert.equal(P.dueFrom("Due Tomorrow, 8:00 AM", NOW), at(2026, 12, 10, 8, 0));
  assert.equal(P.dueFrom("Due Today", NOW), at(2026, 12, 9));
  assert.equal(P.dueFrom("Due Friday, 12:30 PM", NOW), at(2026, 12, 11, 12, 30));
  assert.equal(P.dueFrom("Due Wednesday", NOW), at(2026, 12, 9), "the day it is today is today");
  assert.equal(P.dueFrom("Due Jan 5", NOW), at(2027, 1, 5), "no year written: the nearest one");
  assert.equal(P.dueFrom("Due Nov 30, 12:00 AM", NOW), at(2026, 11, 30, 0, 0));
  assert.equal(P.dueFrom("Due Mar 3, 2027, 9:15 AM", NOW), at(2027, 3, 3, 9, 15));
  assert.equal(P.dueFrom("No due date", NOW), null);
  assert.equal(P.dueFrom("Due whenever", NOW), null);
  assert.equal(P.dueFrom("Nothing about it", NOW), null);
});

test("an assignment's page becomes what Google's API would have said, with the API's own ids", () => {
  const href = "https://classroom.google.com/u/0/c/" + btoa("617000111222") + "/a/" + btoa("733000444555") + "/details?hl=en";
  const w = P.work(href, "Cell diagram", "Cell diagram\nMs Rivera\n100 points\nDue Dec 12, 11:59 PM\nLabel the organelles.", NOW)!;
  assert.deepEqual([w.id, w.courseId, w.title, w.maxPoints, w.alternateLink.includes("?")], ["733000444555", "617000111222", "Cell diagram", 100, false]);
  assert.equal(dueOf(w), at(2026, 12, 12), "the app reads the same moment back");
  assert.ok(w.description.includes("Label the organelles.") && !w.description.startsWith("Cell diagram"));
  assert.equal(P.work("https://classroom.google.com/u/0/h", "x", "x", NOW), null);
  assert.deepEqual(P.courses([{ href: "https://classroom.google.com/u/0/c/" + btoa("617000111222"), text: "Biology P3\nMs Rivera" }, { href: href, text: "Cell diagram" }, { href: "https://classroom.google.com/u/0/c/abc_DEF", text: "Art" }]),
    [{ id: "617000111222", name: "Biology P3" }, { id: "abc_DEF", name: "Art" }]);
});

test("an inbox row becomes a message; a date that cannot be read is the time of reading", () => {
  const m = P.mail({ id: "19abc", name: "Ms Rivera", email: "rivera@school.org", subject: "Lab moved", snippet: " - Bring goggles on Friday", date: "Tue, Dec 8, 2026, 3:14 PM" }, NOW);
  assert.equal(m.payload.headers[0].value, "Ms Rivera <rivera@school.org>");
  assert.equal(m.snippet, "Bring goggles on Friday");
  assert.equal(Number(m.internalDate), new Date(2026, 11, 8, 15, 14).getTime());
  assert.equal(P.mail({ id: "x", name: "A", email: "", subject: "s", snippet: "", date: "??" }, NOW).internalDate, String(NOW));
});

test("what the reader leaves opens only with its code, and not if altered", async () => {
  const key = newKey(), code = makeCode("0123456789abcdef0123456789abcdef", key);
  assert.deepEqual(parseCode(" " + code + "\n"), { gist: "0123456789abcdef0123456789abcdef", key });
  assert.equal(address(code), "https://api.github.com/gists/0123456789abcdef0123456789abcdef");
  for (const bad of ["", "mg1.xyz." + key, code.slice(0, -1), "mg2" + code.slice(3)]) assert.equal(parseCode(bad), null, bad);
  const sealed = await seal(key, { read: NOW, courses: [{ id: "1" }], mail: [{ id: "é–ü" }] });
  assert.ok(!sealed.includes("courses"));
  assert.notEqual(sealed, await seal(key, { read: NOW, courses: [{ id: "1" }], mail: [{ id: "é–ü" }] }), "sealed afresh each time");
  assert.deepEqual(await unseal(key, sealedIn({ files: { [FILE]: { content: sealed } } })), { read: NOW, courses: [{ id: "1" }], mail: [{ id: "é–ü" }] });
  await assert.rejects(unseal(newKey(), sealed));
  await assert.rejects(unseal(key, sealed.slice(0, 30) + (sealed[30] === "A" ? "B" : "A") + sealed.slice(31)));
  assert.throws(() => sealedIn({ files: {} }), /not left anything/);
  assert.throws(() => sealedIn({ files: { [FILE]: { content: "x", truncated: true } } }), /too large/);
  assert.deepEqual([ago(30_000), ago(40 * 60_000), ago(5 * 3_600_000), ago(3 * 86_400_000)], ["just now", "40 minutes ago", "5 hours ago", "3 days ago"]);
});
