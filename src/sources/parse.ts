// Google's answers turned into nodes. Pure: no network, no clock. Ids are stable, so the same item twice is one node.
import type { Node } from "../../kernel/log.ts";

/** Everything the app asks Google for. Reading, plus files the app itself makes. Nothing that sends, composes or modifies. */
export const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/classroom.courses.readonly",
  "https://www.googleapis.com/auth/classroom.coursework.me.readonly",
  "https://www.googleapis.com/auth/classroom.announcements.readonly",
  "https://www.googleapis.com/auth/classroom.student-submissions.me.readonly",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/calendar.readonly",
];

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const unHtml = (s: string) => s.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();

function b64(data: string): string {
  const bin = atob(data.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
function part(p: Json | undefined, mime: string): string {
  if (!p) return "";
  // (through Apps Script the bytes arrive already decoded, as a list of numbers)
  if (p.mimeType === mime && p.body?.data) return typeof p.body.data === "string" ? b64(p.body.data) : new TextDecoder().decode(Uint8Array.from(p.body.data as number[], (n) => n & 255));
  for (const q of p.parts ?? []) { const t = part(q, mime); if (t) return t; }
  return "";
}

export function gmailMessage(m: Json): Node {
  const header = (name: string) => (m.payload?.headers ?? []).find((h: Json) => String(h.name).toLowerCase() === name)?.value ?? "";
  const from = header("from");
  const sender = (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase();
  const text = (part(m.payload, "text/plain") || unHtml(part(m.payload, "text/html")) || m.snippet || "").replace(/\r/g, "").trim();
  return {
    id: "gmail:" + m.id, kind: "email", title: header("subject") || "(no subject)", text: text.slice(0, 20_000),
    meta: { sender, from, date: String(m.internalDate ?? ""), link: "https://mail.google.com/mail/u/0/#inbox/" + (m.threadId ?? m.id) },
  };
}

/** Classroom keeps due dates in UTC; with no time given, the end of that day. */
export function dueOf(w: Json): number | null {
  const d = w.dueDate;
  if (!d?.year) return null;
  return Date.UTC(d.year, (d.month ?? 1) - 1, d.day ?? 1, w.dueTime?.hours ?? (w.dueTime ? 0 : 23), w.dueTime?.minutes ?? (w.dueTime ? 0 : 59));
}

export function materials(w: Json, course: Json): { node: Node; to: string }[] {
  const to = `classroom:${course.id}:${w.id}`;
  const out: { node: Node; to: string }[] = [];
  for (const m of w.materials ?? []) {
    const it = m.link ? { url: m.link.url, title: m.link.title } : m.driveFile?.driveFile ? { url: m.driveFile.driveFile.alternateLink, title: m.driveFile.driveFile.title }
      : m.youtubeVideo ? { url: m.youtubeVideo.alternateLink, title: m.youtubeVideo.title } : m.form ? { url: m.form.formUrl, title: m.form.title } : null;
    if (!it?.url) continue;
    out.push({ to, node: { id: "material:" + it.url, kind: "link", title: it.title || it.url, text: "", meta: { link: it.url, course: course.name } } });
  }
  return out;
}

export function courseWork(w: Json, course: Json): Node {
  const due = dueOf(w);
  const attached = materials(w, course).map((m) => m.node.title);
  const meta: Record<string, string> = { course: course.name, link: w.alternateLink ?? "" };
  if (Number.isFinite(Date.parse(w.updateTime))) meta.updated = String(Date.parse(w.updateTime));
  if (due !== null) meta.due = String(due);
  if (w.maxPoints) meta.points = String(w.maxPoints);
  return { id: `classroom:${course.id}:${w.id}`, kind: "assignment", title: w.title ?? "(untitled)", text: [w.description ?? "", ...attached].filter(Boolean).join("\n").slice(0, 20_000), meta };
}

export function announcement(a: Json, course: Json): Node {
  const text = String(a.text ?? "").trim();
  return { id: `classroom:${course.id}:a:${a.id}`, kind: "announcement", title: clip(text.split("\n")[0] || "Announcement", 70), text: text.slice(0, 20_000),
    meta: { course: course.name, link: a.alternateLink ?? "", date: String(Date.parse(a.updateTime ?? a.creationTime ?? "") || "") } };
}

export function submission(s: Json): { work: string; done: boolean } {
  return { work: `classroom:${s.courseId}:${s.courseWorkId}`, done: s.state === "TURNED_IN" || s.state === "RETURNED" };
}

export function calendarEvent(e: Json): Node | null {
  const start = e.start?.dateTime ? Date.parse(e.start.dateTime) : e.start?.date ? new Date(e.start.date + "T00:00:00").getTime() : NaN;
  if (!Number.isFinite(start) || e.status === "cancelled") return null;
  const meta: Record<string, string> = { due: String(start), link: e.htmlLink ?? "" };
  if (e.location) meta.where = e.location;
  return { id: "calendar:" + e.id, kind: "event", title: e.summary || "(no title)", text: unHtml(e.description ?? "").slice(0, 5000), meta };
}

export const same = (a: Node, b: Node) => JSON.stringify([a.kind, a.title, a.text, a.meta]) === JSON.stringify([b.kind, b.title, b.text, b.meta]);
