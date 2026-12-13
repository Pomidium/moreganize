import { sourceUpdate } from "../../kernel/assignments.ts";
// Bringing Google's things in (read only) and mirroring the app's own data to its Drive folder.
// Everything here takes `api`, which in the app is the gated request with the user's token.
import type { Event, Log, Node, Op } from "../../kernel/log.ts";
import type { World } from "../agent.ts";
import * as P from "./parse.ts";

export type Api = (url: string, init?: RequestInit) => Promise<Response>;
const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
const CLASSROOM = "https://classroom.googleapis.com/v1";
const CALENDAR = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

class ApiError extends Error {
  status: number;
  constructor(status: number, what: string) {
    super(status === 403 ? `${what}: Google refused (403). On a school account this usually means the school's admin has not allowed this app.`
      : status === 401 ? `${what}: the sign-in has run out. Connect Google again.` : `${what}: Google answered ${status}.`);
    this.status = status;
  }
}
async function get(api: Api, url: string, what: string) {
  const r = await api(url);
  if (!r.ok) throw new ApiError(r.status, what);
  return r.json();
}
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export type Synced = { added: number; updated: number; errors: string[] };

/** Classroom, Calendar, then Gmail. Running it twice with nothing new at Google writes nothing (idempotent). */
export async function syncSources(api: Api, world: World, opt: { now: number; take(node: Node): Promise<unknown> }): Promise<Synced> {
  const out: Synced = { added: 0, updated: 0, errors: [] };
  const put = (ops: Op[]) => { if (ops.length) world.commit("source", ops); };
  const intake = async (node: Node) => {
    const had = world.snap().state.nodes.get(node.id);
    if (!had) { await opt.take(node); out.added++; }
    else if (!P.same(had, node)) { const changes=sourceUpdate(had,node); if(changes.length){put(changes);out.updated++;} } // changed at its source: the newer one is the node
  };

  // A blocked submissions endpoint must not discard the assignments or stop later courses.
  const optional = async (url:string,what:string) => {
    try {return await get(api,url,what);} catch(e){out.errors.push(message(e));return {};}
  };
  try {
    const courses = (await get(api, `${CLASSROOM}/courses?courseStates=ACTIVE&studentId=me&pageSize=50`, "Classroom")).courses ?? [];
    for (const c of courses) {
      const base = `${CLASSROOM}/courses/${c.id}`;
      const [work, posts, subs] = await Promise.all([
        optional(`${base}/courseWork?pageSize=40&orderBy=dueDate%20desc`, "Classroom assignments"),
        optional(`${base}/announcements?pageSize=15`, "Classroom announcements"),
        optional(`${base}/courseWork/-/studentSubmissions?userId=me&pageSize=100`, "Classroom submissions"),
      ]);
      for (const w of work.courseWork ?? []) {
        await intake(P.courseWork(w, c));
        for (const m of P.materials(w, c)) {
          await intake(m.node);
          if (!world.snap().state.edges.some((e) => e.from === m.node.id && e.label === "attached-to" && e.to === m.to)) put([{ op: "link", from: m.node.id, label: "attached-to", to: m.to }]);
        }
      }
      for (const a of posts.announcements ?? []) await intake(P.announcement(a, c));
      for (const s of subs.studentSubmissions ?? []) {
        const { work: id, done } = P.submission(s);
        const st = world.snap().state;
        if (done && st.nodes.has(id) && st.fields.get(id)?.get("done") !== "1") put([{ op: "set", node: id, field: "done", value: "1" }]);
      }
    }
  } catch (e) { out.errors.push(message(e)); }

  try {
    const from = new Date(opt.now).toISOString(), to = new Date(opt.now + 21 * 86_400_000).toISOString();
    const events = (await get(api, `${CALENDAR}?timeMin=${encodeURIComponent(from)}&timeMax=${encodeURIComponent(to)}&singleEvents=true&orderBy=startTime&maxResults=50`, "Calendar")).items ?? [];
    for (const e of events) { const node = P.calendarEvent(e); if (node) await intake(node); }
    // an event whose time has passed is closed: it is not something left to do
    const st = world.snap().state;
    put([...st.nodes.values()].filter((n) => n.kind === "event" && Number(n.meta.due) < opt.now - 3_600_000 && st.fields.get(n.id)?.get("done") !== "1")
      .map((n): Op => ({ op: "set", node: n.id, field: "done", value: "1" })));
  } catch (e) { out.errors.push(message(e)); }

  try {
    const list = (await get(api, `${GMAIL}/messages?maxResults=25&q=${encodeURIComponent("in:inbox newer_than:14d")}`, "Gmail")).messages ?? [];
    const known = world.snap().state.nodes;
    for (const m of list) if (!known.has("gmail:" + m.id)) await intake(P.gmailMessage(await get(api, `${GMAIL}/messages/${m.id}?format=full`, "Gmail"))); // a message never changes
  } catch (e) { out.errors.push(message(e)); }
  return out;
}

// ---- The app's own data in the user's Drive: a folder of event segments and files ----
export type Local = {
  log(): Log;
  mergeIn(events: Event[]): number;
  blobKeys(): Promise<string[]>;
  getBlob(id: string): Promise<Blob | string | undefined>;
  putBlob(id: string, data: Blob): Promise<unknown>;
  memo(key: string, value?: string): string | null; // small notes kept on the device
};

function multipart(meta: object, data: Blob | string, type: string): RequestInit {
  const b = "mg" + Math.random().toString(36).slice(2);
  const head = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`, tail = `\r\n--${b}--`;
  return { method: "POST", headers: { "content-type": `multipart/related; boundary=${b}` }, body: typeof data === "string" ? head + data + tail : new Blob([head, data, tail]) };
}
async function upload(api: Api, meta: object, data: Blob | string, type: string, what: string) {
  const r = await api(UPLOAD + "?uploadType=multipart&fields=id,name", multipart(meta, data, type));
  if (!r.ok) throw new ApiError(r.status, what);
  return r.json() as Promise<{ id: string; name: string }>;
}

/** The app's folder in this account's Drive, made if it is not there. (With drive.file the app sees only files it made.) */
export async function folder(api: Api): Promise<string> {
  const q = encodeURIComponent("name='moreganize' and mimeType='application/vnd.google-apps.folder' and trashed=false");
  const found = (await get(api, `${DRIVE}?q=${q}&fields=files(id,name)&pageSize=10`, "Drive")).files ?? [];
  if (found[0]) return found[0].id;
  const r = await api(DRIVE + "?fields=id", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "moreganize", mimeType: "application/vnd.google-apps.folder" }) });
  if (!r.ok) throw new ApiError(r.status, "Drive");
  return (await r.json()).id;
}

const SEGMENT = 2000;
/**
 * Pull = merge in every segment not yet read (law 1: union, so any order, any number of times).
 * Push = upload the local events the folder does not have. What the folder has is remembered per folder as
 * "for each device, every event up to this counter", so a different account's empty folder gets the whole log.
 */
export async function syncDrive(api: Api, local: Local): Promise<{ pulled: number; pushed: number; files: number }> {
  const dir = await folder(api);
  const key = "drive:" + dir;
  const memo: { files: string[]; have: Record<string, number> } = JSON.parse(local.memo(key) ?? '{"files":[],"have":{}}');
  const listed: { id: string; name: string }[] = [];
  for (let token = ""; ; ) {
    const page = await get(api, `${DRIVE}?q=${encodeURIComponent(`'${dir}' in parents and trashed=false`)}&fields=nextPageToken,files(id,name)&pageSize=1000${token ? "&pageToken=" + token : ""}`, "Drive");
    listed.push(...(page.files ?? []));
    token = page.nextPageToken ?? "";
    if (!token) break;
  }
  // If a segment was deleted, rebuild the cursor from what still exists and resend missing changes.
  const present = new Set(listed.map(f => f.id));
  const rebuild = memo.files.some(id => !present.has(id));
  if (rebuild) { memo.files = []; memo.have = {}; }
  const note = (events: Event[]) => { for (const e of events) if (e.stamp[0] > (memo.have[e.stamp[1]] ?? 0)) memo.have[e.stamp[1]] = e.stamp[0]; };
  let pulled = 0, pushed = 0, files = 0;
  for (const f of listed) {
    if (!f.name.startsWith("events-") || memo.files.includes(f.id)) continue;
    const r = await api(`${DRIVE}/${f.id}?alt=media`);
    if (!r.ok) throw new ApiError(r.status, "Drive");
    const events = (await r.json()) as Event[];
    pulled += local.mergeIn(events);
    note(events); memo.files.push(f.id);
  }
  const missing = [...local.log().values()].filter((e) => rebuild || e.stamp[0] > (memo.have[e.stamp[1]] ?? 0)).sort((a, b) => a.stamp[0] - b.stamp[0]);
  for (let i = 0; i < missing.length; i += SEGMENT) {
    const seg = missing.slice(i, i + SEGMENT);
    const made = await upload(api, { name: `events-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.json`, parents: [dir] }, JSON.stringify(seg), "application/json", "Drive");
    memo.files.push(made.id); pushed += seg.length;
  }
  note(missing);
  // files (scans, uploads): each is kept once under its id and never changes
  const remote = new Map(listed.filter((f) => f.name.startsWith("blob-")).map((f) => [decodeURIComponent(f.name.slice(5)), f.id]));
  const here = (await local.blobKeys()).filter((k) => !k.startsWith("ink:"));
  for (const id of here) {
    if (remote.has(id)) continue;
    const data = await local.getBlob(id);
    if (!(data instanceof Blob)) continue;
    await upload(api, { name: "blob-" + encodeURIComponent(id), parents: [dir] }, data, data.type || "application/octet-stream", "Drive"); files++;
  }
  for (const [id, fileId] of remote) {
    if (here.includes(id)) continue;
    const r = await api(`${DRIVE}/${fileId}?alt=media`);
    if (!r.ok) throw new ApiError(r.status, "Drive file download");
    await local.putBlob(id, await r.blob()); files++;
  }
  local.memo(key, JSON.stringify(memo));
  return { pulled, pushed, files };
}

/** Handing in, the part the app does: a copy of the user's file in their own Drive folder. Turning it in is theirs. */
export async function saveForHandIn(api: Api, title: string, file: Blob, fileName: string): Promise<string> {
  const name = `${title} - ${fileName}`.slice(0, 200);
  await upload(api, { name, parents: [await folder(api)] }, file, file.type || "application/octet-stream", "Drive");
  return name;
}
