// What the reader sees on Classroom's and Gmail's pages, turned into the shapes Google's own APIs use, so the app
// files them exactly as it files the other ways' answers. Pure: no browser, no network, no clock of its own.

/** A link on a page: where it leads and the words on it. */
export type Link = { href: string; text: string };
export type Work = { id: string; courseId: string; title: string; description: string; alternateLink: string; maxPoints?: number;
  dueDate?: { year: number; month: number; day: number }; dueTime?: { hours: number; minutes: number } };

// Classroom writes ids into its addresses as base64 of the number its API uses: read back, both ways give one id.
const plain = (s: string) => { try { const d = atob(s.replace(/-/g, "+").replace(/_/g, "/")); return /^\d{6,}$/.test(d) ? d : s; } catch { return s; } };
export function workIds(href: string): { course: string; work: string } | null {
  const m = href.match(/\/c\/([\w-]+)\/(?:a|sa|mc|sp)\/([\w-]+)/);
  return m ? { course: plain(m[1]), work: plain(m[2]) } : null;
}
export function courseId(href: string): string | null {
  const m = href.match(/\/c\/([\w-]+)\/?(?:[?#].*)?$/);
  return m ? plain(m[1]) : null;
}
const lines = (s: string) => s.split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);

/** The classes on Classroom's home page: each card links to its class and starts with its name. */
export function courses(links: Link[]): { id: string; name: string }[] {
  const out = new Map<string, string>();
  for (const l of links) { const id = courseId(l.href), name = lines(l.text)[0]; if (id && name && !out.has(id)) out.set(id, name); }
  return [...out].map(([id, name]) => ({ id, name }));
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
/**
 * "Due Dec 12, 11:59 PM", "Due Tomorrow", "Due Friday, 8:00 AM", "Due Jan 5, 2027": the moment, in the Mac's own time.
 * With no time written, the end of that day. With no year written, the year that puts it nearest to now.
 */
export function dueFrom(text: string, now: number): number | null {
  const m = text.match(/\bDue\s+([^\n]{2,60})/i);
  if (!m || /^no due/i.test(m[1])) return null;
  const s = m[1].toLowerCase(), today = new Date(now);
  let y = today.getFullYear(), mo = today.getMonth(), d = today.getDate();
  const named = s.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/);
  const week = s.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*/);
  if (/\btoday\b/.test(s)) { /* as it is */ }
  else if (/\btomorrow\b/.test(s)) d += 1;
  else if (/\byesterday\b/.test(s)) d -= 1;
  else if (named) {
    mo = MONTHS.indexOf(named[1]); d = Number(named[2]);
    if (named[3]) y = Number(named[3]);
    else { const at = (yy: number) => Math.abs(new Date(yy, mo, d).getTime() - now); y = [y - 1, y, y + 1].sort((a, b) => at(a) - at(b))[0]; }
  } else if (week) d += (DAYS.indexOf(week[1]) - today.getDay() + 7) % 7;
  else return null;
  const t = s.match(/(\d{1,2}):(\d{2})\s*([ap])?\.?m?/);
  let h = 23, min = 59;
  if (t) { h = Number(t[1]) % 12 + (t[3] === "p" ? 12 : 0); if (!t[3]) h = Number(t[1]); min = Number(t[2]); }
  const at = new Date(y, mo, d, h, min).getTime();
  return Number.isFinite(at) ? at : null;
}

/** One assignment, from its own page: the address, the heading, and the words on the page. */
export function work(href: string, heading: string, text: string, now: number): Work | null {
  const id = workIds(href);
  if (!id) return null;
  const ls = lines(text);
  const title = heading.trim() || ls[0] || "(untitled)";
  const w: Work = { id: id.work, courseId: id.course, title, description: ls.filter((l) => l !== title).join("\n").slice(0, 6000), alternateLink: href.split("?")[0] };
  const due = dueFrom(text, now);
  if (due !== null) { // the app reads these as UTC (as Google's API gives them)
    const u = new Date(due);
    w.dueDate = { year: u.getUTCFullYear(), month: u.getUTCMonth() + 1, day: u.getUTCDate() };
    w.dueTime = { hours: u.getUTCHours(), minutes: u.getUTCMinutes() };
  }
  const pts = text.match(/\b(\d{1,4})\s+points\b/i);
  if (pts) w.maxPoints = Number(pts[1]);
  return w;
}

/** A row of the inbox as Gmail shows it. The reader does not open mail (opening would mark it read). */
export type Row = { id: string; name: string; email: string; subject: string; snippet: string; date: string };
export function mail(r: Row, now: number) {
  const at = Date.parse(r.date.replace(/\u202f/g, " "));
  return { id: r.id, threadId: r.id, internalDate: String(Number.isFinite(at) ? at : now), snippet: r.snippet.replace(/^\s*[-–]\s*/, "").trim(),
    payload: { headers: [{ name: "From", value: r.email ? `${r.name} <${r.email}>` : r.name }, { name: "Subject", value: r.subject }] } };
}
