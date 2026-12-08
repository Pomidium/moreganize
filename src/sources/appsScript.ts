// The other way to reach Google: a small script the user pastes into their own Google account (script.google.com).
// It needs no Google Cloud project and no payment details. It runs as the user, only reads, and answers the app
// with everything in one go, in the same shapes Google's own APIs use, so the rest of the app does not change.
import type { Api } from "./sync.ts";

/** The script. `__KEY__` is replaced by a secret the app makes up, so only this app can ask it. */
export const SCRIPT = `// moreganize: reads your mail, Classroom and calendar for the moreganize app. It cannot send or change anything.
var KEY = "__KEY__";

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.key !== KEY) return out({ error: "wrong key" });
  var have = (p.have || "").split(",");
  var r = { version: 1, errors: {} };
  try {
    r.courses = Classroom.Courses.list({ courseStates: ["ACTIVE"], studentId: "me", pageSize: 50 }).courses || [];
    r.work = {}; r.posts = {}; r.submissions = {};
    r.courses.forEach(function (c) {
      r.work[c.id] = Classroom.Courses.CourseWork.list(c.id, { pageSize: 40, orderBy: "dueDate desc" }).courseWork || [];
      r.posts[c.id] = Classroom.Courses.Announcements.list(c.id, { pageSize: 15 }).announcements || [];
      r.submissions[c.id] = Classroom.Courses.CourseWork.StudentSubmissions.list(c.id, "-", { userId: "me", pageSize: 100 }).studentSubmissions || [];
    });
  } catch (err) { r.errors.classroom = String(err); }
  try {
    var now = new Date();
    r.events = Calendar.Events.list("primary", { timeMin: now.toISOString(), timeMax: new Date(now.getTime() + 21 * 86400000).toISOString(), singleEvents: true, orderBy: "startTime", maxResults: 50 }).items || [];
  } catch (err) { r.errors.calendar = String(err); }
  try {
    r.mailIds = Gmail.Users.Messages.list("me", { q: "in:inbox newer_than:14d", maxResults: 25 }).messages || [];
    r.mail = r.mailIds.filter(function (m) { return have.indexOf(m.id) < 0; }).map(function (m) { return Gmail.Users.Messages.get("me", m.id, { format: "full" }); });
  } catch (err) { r.errors.gmail = String(err); }
  return out(r);
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
`;

/** The script's settings file: which Google services it uses, and that it may only READ them. */
export const MANIFEST = JSON.stringify({
  timeZone: "Etc/UTC",
  dependencies: { enabledAdvancedServices: [
    { userSymbol: "Gmail", serviceId: "gmail", version: "v1" }, { userSymbol: "Classroom", serviceId: "classroom", version: "v1" }, { userSymbol: "Calendar", serviceId: "calendar", version: "v3" }] },
  exceptionLogging: "STACKDRIVER", runtimeVersion: "V8",
  oauthScopes: [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/classroom.courses.readonly",
    "https://www.googleapis.com/auth/classroom.coursework.me.readonly",
    "https://www.googleapis.com/auth/classroom.announcements.readonly",
    "https://www.googleapis.com/auth/classroom.student-submissions.me.readonly",
    "https://www.googleapis.com/auth/calendar.readonly",
  ],
  webapp: { executeAs: "USER_DEPLOYING", access: "ANYONE_ANONYMOUS" },
}, null, 2);

export const scriptFor = (key: string) => SCRIPT.replace("__KEY__", key.replace(/[^A-Za-z0-9]/g, ""));
/** A web-app address as Apps Script gives it. */
export const isScriptUrl = (url: string) => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url.split("?")[0]);

export type Bundle = { error?: string; errors?: Record<string, string>; courses?: { id: string }[]; work?: Record<string, object[]>; posts?: Record<string, object[]>;
  submissions?: Record<string, object[]>; events?: object[]; mailIds?: { id: string }[]; mail?: { id: string }[] };

/** What the script sent, answering the same addresses Google's APIs would: so the one sync (sync.ts) serves both ways in. */
export function bundleApi(b: Bundle): Api {
  const J = (o: object, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  return async (url, init) => {
    if ((init?.method ?? "GET") !== "GET") return J({ error: "read only" }, 403);
    const u = new URL(url), p = u.pathname;
    if (u.host === "classroom.googleapis.com") {
      if (p === "/v1/courses") return J({ courses: b.courses ?? [] });
      const c = p.match(/^\/v1\/courses\/([^/]+)\/(.+)$/);
      if (c?.[2] === "courseWork") return J({ courseWork: b.work?.[c[1]] ?? [] });
      if (c?.[2] === "announcements") return J({ announcements: b.posts?.[c[1]] ?? [] });
      if (c?.[2] === "courseWork/-/studentSubmissions") return J({ studentSubmissions: b.submissions?.[c[1]] ?? [] });
    }
    if (u.host === "www.googleapis.com" && p.startsWith("/calendar/v3/")) return J({ items: b.events ?? [] });
    if (u.host === "gmail.googleapis.com") {
      if (p.endsWith("/messages")) return J({ messages: b.mailIds ?? [] });
      const m = (b.mail ?? []).find((x) => p.endsWith("/messages/" + x.id));
      if (m) return J(m);
    }
    return J({ error: "not in what the script sent" }, 404);
  };
}
