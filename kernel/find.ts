// Finding: an index built from the state, so that a small model needs one call and few words.
import type { State, Node } from "./log.ts";

/** Words as they are compared: lowercase, and a plural counts as its singular ("stages" is "stage"). */
export const words = (s: string): string[] =>
  (s.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []).map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));

export type Index = { byWord: Map<string, Set<string>>; count: number };

/** What a thing is called and what was said about it: the user's own words (fields) come before what it arrived with. */
export const titleOf = (s: State, n: Node): string => s.fields.get(n.id)?.get("title") || n.title;
export const aboutOf = (s: State, n: Node): string => s.fields.get(n.id)?.get("about") ?? n.meta.about ?? "";
/** Everything a thing can be found or filed by. */
export const wordsOf = (s: State, n: Node): string[] => words(titleOf(s, n) + " " + n.title + " " + aboutOf(s, n) + " " + n.text);

export function buildIndex(s: State): Index {
  const byWord = new Map<string, Set<string>>();
  for (const n of s.nodes.values()) {
    for (const w of new Set([...wordsOf(s, n), ...words(Object.values(n.meta).join(" "))])) {
      if (!byWord.has(w)) byWord.set(w, new Set());
      byWord.get(w)!.add(n.id);
    }
  }
  return { byWord, count: s.nodes.size };
}

export type Query = { all?: string[]; any?: string[]; not?: string[]; words?: string; kind?: string; limit?: number };
export type Card = { id: string; kind: string; title: string; tags: string[]; date?: string };

/** A tag matches itself and everything under it: "math" matches "math/algebra". */
function tagged(s: State, tag: string): Set<string> {
  const out = new Set<string>();
  for (const [t, nodes] of s.byTag) if (t === tag || t.startsWith(tag + "/")) for (const n of nodes) out.add(n);
  return out;
}

/** Law 9: every card returned is a node of the state. Law 3: nothing is written. */
export function find(s: State, ix: Index, q: Query): Card[] {
  let pool: Set<string> | null = null;
  const narrow = (set: Set<string>) => {
    pool = pool === null ? new Set(set) : new Set([...pool].filter((x) => set.has(x)));
  };
  for (const t of q.all ?? []) narrow(tagged(s, t));
  if (q.any?.length) {
    const u = new Set<string>();
    for (const t of q.any) for (const n of tagged(s, t)) u.add(n);
    narrow(u);
  }
  const score = new Map<string, number>();
  const qw = [...new Set(words(q.words ?? ""))];
  for (const w of qw) {
    const hits = ix.byWord.get(w);
    if (!hits) continue;
    const weight = Math.log(1 + ix.count / hits.size); // rare words count more
    for (const n of hits) score.set(n, (score.get(n) ?? 0) + weight);
  }
  if (qw.length) narrow(new Set(score.keys()));
  const ids: string[] = [...(pool ?? s.nodes.keys())];
  const banned = new Set<string>();
  for (const t of q.not ?? []) for (const n of tagged(s, t)) banned.add(n);
  return ids
    .filter((id) => s.nodes.has(id) && !banned.has(id) && (!q.kind || s.nodes.get(id)!.kind === q.kind))
    .sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0) || (a < b ? -1 : 1))
    .slice(0, q.limit ?? 10)
    .map((id) => card(s, s.nodes.get(id)!));
}

export function card(s: State, n: Node): Card {
  const d = dateOf(s, n);
  return { id: n.id, kind: n.kind, title: titleOf(s, n), tags: [...(s.tags.get(n.id) ?? [])].sort(), ...(d === null ? {} : { date: day(d) }) };
}

/** What the model is shown before it searches: every tag with its count, one per line. */
export function catalog(s: State): string {
  return [...s.byTag.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([t, nodes]) => `${t} ${nodes.size}`)
    .join("\n");
}

/** When a thing is from: the date it carries (a mail's, a due date, the day it was scanned), else the day it was added. */
export function dateOf(s: State, n: Node): number | null {
  const f = s.fields.get(n.id);
  for (const v of [f?.get("date"), n.meta.date, f?.get("due"), n.meta.due, n.meta.scanned, f?.get("added")]) {
    if (!v) continue;
    const t = /^\d{9,}$/.test(v) ? Number(v) : Date.parse(v.length === 10 ? v + "T12:00:00" : v);
    if (Number.isFinite(t)) return t;
  }
  return null;
}
const two = (n: number) => String(n).padStart(2, "0");
export const day = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
/** The tag a date gives at a grain: when/2026-12-07, when/2026-w50, when/2026-12. */
export function whenTag(ms: number, grain: "day" | "week" | "month"): string {
  const d = new Date(ms);
  if (grain === "day") return "when/" + day(ms);
  if (grain === "month") return `when/${d.getFullYear()}-${two(d.getMonth() + 1)}`;
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); // ISO week: the week of that Thursday
  const week = Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
  return `when/${t.getUTCFullYear()}-w${two(week)}`;
}
