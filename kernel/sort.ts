// Sorting: propose tags for a node from what is already tagged. It only proposes; it never removes.
import { pair, type State, type Node } from "./log.ts";
import { words } from "./find.ts";

export type Proposal = { node: string; tag: string; sure: number; why: string }; // sure: 0..100
export type Sorted = { apply: Proposal[]; ask: Proposal[] };

export const NEAR = 0.3; // likeness of the nearest thing at which wording alone is trusted
export const SURE = 70; // at or above: tagged without asking. Below: kept as a question.

/** Layer 1: exact rules. Layer 2: the nearest already-tagged nodes. (Layer 3, the model, sits outside the kernel.) */
export function sortNode(s: State, n: Node): Sorted {
  const have = s.tags.get(n.id) ?? new Set<string>();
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
    const ws = new Set(words(o.title + " " + o.text));
    bag.set(o.id, ws);
    for (const w of ws) df.set(w, (df.get(w) ?? 0) + 1);
  }
  // a word found in few things says more than one found in most; one found everywhere says nothing
  const weight = (w: string) => Math.log(s.nodes.size / (df.get(w) ?? 1));
  const norm = (ws: Set<string>) => { let t = 0; for (const w of ws) t += weight(w); return t; };
  const mine = new Set(words(n.title + " " + n.text));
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
  const votes = new Map<string, number>();
  let total = 0;
  for (const o of top) {
    total += o.score;
    for (const t of topical(s, o.id)) votes.set(t, (votes.get(t) ?? 0) + o.score);
  }
  for (const [t, v] of votes) {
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
