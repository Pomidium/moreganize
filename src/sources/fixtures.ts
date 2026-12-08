// A stand-in for Google, shaped like the public API documents: used by the tests in Node and by the browser check.
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const mail = (id: string, from: string, subject: string, date: string, payload: object, snippet = "") =>
  ({ id, threadId: "t" + id, labelIds: ["INBOX"], snippet, internalDate: String(Date.parse(date)),
    payload: { headers: [{ name: "From", value: from }, { name: "To", value: "student@school.org" }, { name: "Subject", value: subject }, { name: "Date", value: date }], ...payload } });

export const MAIL = [
  mail("m1", "Mr. Chen <Mr.Chen@school.org>", "Microscope sign-up for the cell lab", "2026-12-07T09:12:00-08:00",
    { mimeType: "text/plain", body: { size: 80, data: b64("Sign up for a microscope slot before Thursday's mitosis lab.\r\nBring your safety form.") } }),
  mail("m2", "\"Dr. Okafor\" <dr.okafor@school.org>", "Essay reminder", "2026-12-06T17:40:00-08:00",
    { mimeType: "multipart/alternative", parts: [
      { mimeType: "text/plain", body: { data: b64("The essay on the causes of the Revolution is due soon. Cite the treaty and the congress.") } },
      { mimeType: "text/html", body: { data: b64("<div>The essay on the causes of the Revolution is due soon.</div>") } }] }),
  mail("m3", "newsletter@clubs.example", "", "2026-12-05T08:00:00-08:00",
    { mimeType: "text/html", body: { data: b64("<html><style>p{color:red}</style><p>Robotics club meets Friday &amp; Monday.</p><p>Café at 4 – bring a laptop</p></html>") } }, "Robotics club meets"),
];

export const COURSES = [
  { id: "1001", name: "Biology P3", section: "Period 3", courseState: "ACTIVE", alternateLink: "https://classroom.google.com/c/MTAwMQ" },
  { id: "1002", name: "US History", courseState: "ACTIVE", alternateLink: "https://classroom.google.com/c/MTAwMg" },
];
export const WORK: Record<string, object[]> = {
  "1001": [{
    courseId: "1001", id: "w1", title: "Cell lab report", description: "Write up what you observed of mitosis under the microscope.", state: "PUBLISHED", workType: "ASSIGNMENT", maxPoints: 50,
    alternateLink: "https://classroom.google.com/c/MTAwMQ/a/dzE/details", dueDate: { year: 2026, month: 12, day: 12 }, dueTime: { hours: 7, minutes: 59 },
    materials: [
      { driveFile: { driveFile: { id: "d1", title: "Lab report template", alternateLink: "https://docs.google.com/document/d/d1/edit" }, shareMode: "STUDENT_COPY" } },
      { link: { url: "https://example.org/mitosis-stages", title: "Stages of mitosis" } },
      { youtubeVideo: { id: "y1", title: "Onion root tip", alternateLink: "https://www.youtube.com/watch?v=y1" } },
    ],
  }],
  "1002": [
    { courseId: "1002", id: "w2", title: "Essay: causes of the Revolution", description: "800 words. Use two primary sources.", workType: "ASSIGNMENT",
      alternateLink: "https://classroom.google.com/c/MTAwMg/a/dzI/details", dueDate: { year: 2026, month: 12, day: 6 }, dueTime: { hours: 16 } },
    { courseId: "1002", id: "w3", title: "Chapter 5 reading quiz", workType: "SHORT_ANSWER_QUESTION", alternateLink: "https://classroom.google.com/c/MTAwMg/a/dzM/details", dueDate: { year: 2026, month: 12, day: 5 } },
    { courseId: "1002", id: "w4", title: "Map of the colonies (no due date)", workType: "ASSIGNMENT", alternateLink: "https://classroom.google.com/c/MTAwMg/a/dzQ/details" },
  ],
};
export const POSTS: Record<string, object[]> = {
  "1001": [{ courseId: "1001", id: "a1", text: "Lab moved to room 214 on Thursday.\nBring goggles.", state: "PUBLISHED", alternateLink: "https://classroom.google.com/c/MTAwMQ/p/YTE", creationTime: "2026-12-06T18:00:00Z", updateTime: "2026-12-06T18:05:00Z" }],
  "1002": [],
};
export const SUBMISSIONS: Record<string, object[]> = {
  "1001": [{ courseId: "1001", courseWorkId: "w1", id: "s1", userId: "u", state: "CREATED" }],
  "1002": [{ courseId: "1002", courseWorkId: "w2", id: "s2", userId: "u", state: "CREATED" }, { courseId: "1002", courseWorkId: "w3", id: "s3", userId: "u", state: "TURNED_IN" }, { courseId: "1002", courseWorkId: "w4", id: "s4", userId: "u", state: "NEW" }],
};
export const EVENTS = [
  { id: "e1", status: "confirmed", summary: "Dentist", location: "12 Elm St", htmlLink: "https://www.google.com/calendar/event?eid=e1", start: { dateTime: "2026-12-10T15:30:00-08:00" }, end: { dateTime: "2026-12-10T16:30:00-08:00" } },
  { id: "e2", status: "confirmed", summary: "Science fair", description: "<b>Gym</b>, all day", htmlLink: "https://www.google.com/calendar/event?eid=e2", start: { date: "2026-12-12" }, end: { date: "2026-12-13" } },
  { id: "e3", status: "cancelled", start: { dateTime: "2026-12-11T10:00:00-08:00" } },
];

export type Answer = { status: number; type: string; body: string };
export type FakeFile = { id: string; name: string; mimeType: string; parents: string[]; body: string };

/** One Google account: mail, Classroom, Calendar and a Drive that starts empty. `blocked` plays a school that refuses Classroom. */
export function fakeGoogle(opt: { blocked?: boolean } = {}) {
  const calls: { method: string; url: string }[] = [];
  const files = new Map<string, FakeFile>();
  const account = Math.random().toString(36).slice(2, 8); // file ids differ between accounts, as they do at Google
  let n = 0;
  const J = (o: object, status = 200): Answer => ({ status, type: "application/json", body: JSON.stringify(o) });
  const no = (status: number) => J({ error: { code: status, message: status === 403 ? "The caller does not have permission" : "Not found" } }, status);
  function handle(method: string, url: string, body = ""): Answer {
    calls.push({ method, url });
    const u = new URL(url), p = u.pathname;
    if (u.host === "gmail.googleapis.com") {
      if (method !== "GET") return no(403);
      if (p.endsWith("/profile")) return J({ emailAddress: "student@school.org", messagesTotal: MAIL.length });
      if (p.endsWith("/messages")) return J({ messages: MAIL.map((m) => ({ id: m.id, threadId: m.threadId })), resultSizeEstimate: MAIL.length });
      const m = MAIL.find((x) => p.endsWith("/messages/" + x.id));
      return m ? J(m) : no(404);
    }
    if (u.host === "classroom.googleapis.com") {
      if (method !== "GET" || opt.blocked) return no(403);
      if (p === "/v1/courses") return J({ courses: COURSES });
      const c = p.match(/^\/v1\/courses\/(\d+)\/(.+)$/);
      if (!c) return no(404);
      if (c[2] === "courseWork") return J({ courseWork: WORK[c[1]] ?? [] });
      if (c[2] === "announcements") return J({ announcements: POSTS[c[1]] ?? [] });
      if (c[2] === "courseWork/-/studentSubmissions") return J({ studentSubmissions: SUBMISSIONS[c[1]] ?? [] });
      return no(404);
    }
    if (u.host === "www.googleapis.com" && p.startsWith("/calendar/v3/")) return method === "GET" ? J({ items: EVENTS }) : no(403);
    if (u.host === "www.googleapis.com" && p === "/upload/drive/v3/files" && method === "POST") {
      const boundary = body.slice(2, body.indexOf("\r\n"));
      const parts = body.split("--" + boundary).slice(1, 3).map((x) => x.slice(x.indexOf("\r\n\r\n") + 4).replace(/\r\n$/, ""));
      const head = body.split("--" + boundary)[2] ?? "";
      const meta = JSON.parse(parts[0]);
      const f: FakeFile = { id: account + "f" + ++n, name: meta.name, parents: meta.parents ?? [], mimeType: head.match(/Content-Type: ([^\r]+)/)?.[1] ?? "", body: parts[1] ?? "" };
      files.set(f.id, f);
      return J({ id: f.id, name: f.name });
    }
    if (u.host === "www.googleapis.com" && p === "/drive/v3/files" && method === "POST") {
      const meta = JSON.parse(body);
      const f: FakeFile = { id: account + "f" + ++n, name: meta.name, parents: meta.parents ?? [], mimeType: meta.mimeType, body: "" };
      files.set(f.id, f);
      return J({ id: f.id });
    }
    if (u.host === "www.googleapis.com" && p === "/drive/v3/files" && method === "GET") {
      const q = u.searchParams.get("q") ?? "";
      const parent = q.match(/'([^']+)' in parents/)?.[1], name = q.match(/name='([^']+)'/)?.[1];
      return J({ files: [...files.values()].filter((f) => (!parent || f.parents.includes(parent)) && (!name || f.name === name)).map((f) => ({ id: f.id, name: f.name })) });
    }
    const one = p.match(/^\/drive\/v3\/files\/([^/]+)$/);
    if (u.host === "www.googleapis.com" && one && method === "GET") { const f = files.get(one[1]); return f ? { status: 200, type: f.mimeType, body: f.body } : no(404); }
    return no(404);
  }
  const api = async (url: string, init?: RequestInit): Promise<Response> => {
    const b = init?.body;
    const a = handle(init?.method ?? "GET", url, b instanceof Blob ? await b.text() : typeof b === "string" ? b : "");
    return new Response(a.body, { status: a.status, headers: { "content-type": a.type } });
  };
  return { calls, files, handle, api };
}

/**
 * Apps Script, standing in: runs the real script text with Google's script services played from the same fixtures.
 * `blocked` plays a school that refuses Classroom. Mail bodies are handed over as bytes, as Apps Script does.
 */
export function runScript(script: string, query: Record<string, string>, opt: { blocked?: boolean } = {}): string {
  const bytes = (o: unknown): unknown => (Array.isArray(o) ? o.map(bytes) : o && typeof o === "object"
    ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === "data" && typeof v === "string" ? [...atob(v.replace(/-/g, "+").replace(/_/g, "/"))].map((c) => c.charCodeAt(0)) : bytes(v)])) : o);
  const refuse = () => { throw new Error("GoogleJsonResponseException: API call to classroom.courses.list failed with error: The caller does not have permission"); };
  const Classroom = { Courses: {
    list: () => (opt.blocked ? refuse() : { courses: COURSES }),
    CourseWork: { list: (id: string) => ({ courseWork: WORK[id] }), StudentSubmissions: { list: (id: string) => ({ studentSubmissions: SUBMISSIONS[id] }) } },
    Announcements: { list: (id: string) => (POSTS[id]?.length ? { announcements: POSTS[id] } : {}) } } };
  const Calendar = { Events: { list: () => ({ items: EVENTS }) } };
  const Gmail = { Users: { Messages: { list: () => ({ messages: MAIL.map((m) => ({ id: m.id, threadId: m.threadId })) }), get: (_me: string, id: string) => bytes(MAIL.find((m) => m.id === id)) } } };
  const ContentService = { MimeType: { JSON: "json" }, createTextOutput: (text: string) => ({ text, setMimeType() { return this; } }) };
  const doGet = new Function("Classroom", "Calendar", "Gmail", "ContentService", script + "\nreturn doGet;")(Classroom, Calendar, Gmail, ContentService);
  return doGet({ parameter: query }).text;
}
