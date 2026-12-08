// Sorting: propose tags for a node from what is already tagged. It only proposes; it never removes.
import { pair, type State, type Node } from "./log.ts";
import { wordsOf } from "./find.ts";

export type Proposal = { node: string; tag: string; sure: number; why: string }; // sure: 0..100
export type Sorted = { apply: Proposal[]; ask: Proposal[] };

export const NEAR = 0.3; // likeness of the nearest thing at which wording alone is trusted
export const SURE = 70; // at or above: tagged without asking. Below: kept as a question.

/** Layer 1: exact rules. Layer 2: the nearest already-tagged nodes. (Layer 3, the model, sits outside the kernel.) */
export function sortNode(s: State, n: Node, ignore?: Set<string>, certainOnly = false): Sorted {
  const have = new Set([...(s.tags.get(n.id) ?? [])].filter((t) => !ignore?.has(t))); // `ignore`: judge it as if it did not carry these
  const best = new Map<string, Proposal>();
  const offer = (tag: string, sure: number, why: string) => {
    if (have.has(tag) || s.userUntagged.has(pair(n.id, tag))) return; // laws 4 and 5
    const old = best.get(tag);
    if (!old || sure > old.sure) best.set(tag, { node: n.id, tag, sure, why });
  };

  offer("kind/" + n.kind, 100, "its kind");
  if (n.meta.course) offer("course/" + slug(n.meta.course), 100, "its Classroom course");

  // Same sender: the tags that sender's earlier things carry, weighted by how consistently.
  // Same words: the tags of the nodes that share the most rare words with this one.
  const sender = n.meta.sender;
  const fromSender = new Map<string, number>();
  let senderTotal = 0;
  const bag = new Map<string, Set<string>>();
  const df = new Map<string, number>();
  for (const o of s.nodes.values()) {
    const ws = new Set(wordsOf(s, o));
    bag.set(o.id, ws);
    for (const w of ws) df.set(w, (df.get(w) ?? 0) + 1);
  }
  // a word found in few things says more than one found in most; one found everywhere says nothing
  const weight = (w: string) => Math.log(s.nodes.size / (df.get(w) ?? 1));
  const norm = (ws: Set<string>) => { let t = 0; for (const w of ws) t += weight(w); return t; };
  const mine = new Set(wordsOf(s, n));
  const mineNorm = norm(mine);
  const near: { id: string; score: number }[] = [];

  for (const o of s.nodes.values()) {
    if (o.id === n.id) continue;
    const tags = topical(s, o.id);
    if (!tags.length) continue;
    if (sender && o.meta.sender === sender) {
      senderTotal += 1;
      for (const t of tags) fromSender.set(t, (fromSender.get(t) ?? 0) + 1);
    }
    const theirs = bag.get(o.id)!;
    let shared = 0;
    for (const w of theirs) if (mine.has(w)) shared += weight(w);
    const both = Math.sqrt(mineNorm * norm(theirs));
    if (shared > 0 && both > 0) near.push({ id: o.id, score: shared / both });
  }
  for (const [t, c] of fromSender) {
    if (senderTotal >= 2) offer(t, Math.round((95 * c) / senderTotal), `${c} of ${senderTotal} from ${sender}`);
  }
  near.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  const top = near.slice(0, 5);
  // Each near thing votes for its tags. A tag the user put counts in full, one the app guessed counts half (so
  // guesses do not prop each other up), and when re-judging after a correction (`certainOnly`) guesses do not count.
  // Tags are weighed within their family (course/…, unit/…, plain): a thing filed several ways votes in each.
  const weightOf = (id: string, t: string) => (s.userTagged.has(pair(id, t)) ? 1 : certainOnly ? 0 : 0.5);
  const votes = new Map<string, number>();
  const famOf = (t: string) => (t.includes("/") ? t.split("/")[0] : "");
  const families = new Set<string>();
  for (const o of top) for (const t of topical(s, o.id)) { const w = weightOf(o.id, t); if (w) { votes.set(t, (votes.get(t) ?? 0) + o.score * w); families.add(famOf(t)); } }
  const totals = new Map<string, number>();
  for (const f of families) {
    let total = 0;
    for (const o of top) {
      const inFamily = topical(s, o.id).filter((t) => famOf(t) === f).map((t) => weightOf(o.id, t));
      // a near thing with nothing in this family is a quiet vote against (except when only certain evidence counts)
      total += o.score * (inFamily.length ? Math.max(...inFamily) : certainOnly ? 0 : topical(s, o.id).some((t) => s.userTagged.has(pair(o.id, t))) ? 1 : 0.5);
    }
    totals.set(f, total);
  }
  for (const [t, v] of votes) {
    const total = totals.get(famOf(t)) ?? 0;
    if (!(total > 0)) continue;
    // how much of the nearby weight carries this tag, scaled down when even the nearest is not near
    const sure = Math.round(100 * (v / total) * Math.min(1, top[0].score / NEAR));
    if (sure >= 40) offer(t, sure, "like " + (s.nodes.get(top[0].id)?.title ?? top[0].id));
  }

  const all = [...best.values()].sort((a, b) => b.sure - a.sure || (a.tag < b.tag ? -1 : 1));
  return { apply: all.filter((p) => p.sure >= SURE), ask: all.filter((p) => p.sure < SURE) };
}

/** Tags that say what a node is about (not what kind it is), which is what gets learned from. */
function topical(s: State, id: string): string[] {
  return [...(s.tags.get(id) ?? [])].filter((t) => !t.startsWith("kind/"));
}

export const slug = (x: string) => x.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ---- When something new contradicts how other things were filed ----
// A tag's family is what is before its first "/": course/biology and course/chemistry are rivals, course/biology and
// unit/3 are not, and neither are plain tags. A thing may carry many tags; only a guess can be overturned.
export type Move = { node: string; drop: string; add: string };
const family = (t: string) => (t.includes("/") ? t.split("/")[0] : "");

/**
 * `around` has just been filed with certainty (the user tagged it, or a rule did). Things like it that the app had
 * GUESSED into a rival tag are judged again with that evidence; where the guess no longer stands and `around`'s tag
 * does, they move. A tag the user put is never touched (law 4), and a tag the user took off is never put back (law 5).
 */
export function reorganise(s: State, around: string): Move[] {
  const a = s.nodes.get(around);
  if (!a) return [];
  const want = new Map<string, string | null>();
  for (const t of topical(s, around)) { const f = family(t); if (f) want.set(f, want.has(f) ? null : t); } // two in one family: no single answer
  const aw = new Set(wordsOf(s, a));
  const near: { o: Node; rivals: string[]; overlap: number }[] = [];
  for (const o of s.nodes.values()) {
    if (o.id === around) continue;
    const tags = s.tags.get(o.id);
    if (!tags) continue;
    const rivals = [...tags].filter((t) => { const w = want.get(family(t)); return !!w && w !== t && !t.startsWith("kind/") && !s.userTagged.has(pair(o.id, t)) && !tags.has(w); });
    if (!rivals.length) continue;
    let overlap = 0;
    for (const w of new Set(wordsOf(s, o))) if (aw.has(w)) overlap++;
    if (overlap >= 2 || (!!a.meta.sender && o.meta.sender === a.meta.sender)) near.push({ o, rivals, overlap });
  }
  near.sort((x, y) => y.overlap - x.overlap || (x.o.id < y.o.id ? -1 : 1));
  const moves: Move[] = [];
  for (const { o, rivals } of near.slice(0, 40)) {
    const sure = new Set(sortNode(s, o, new Set(rivals), true).apply.map((p) => p.tag));
    for (const t of rivals) { const w = want.get(family(t))!; if (sure.has(w) && !sure.has(t)) moves.push({ node: o.id, drop: t, add: w }); }
  }
  return moves;
}
