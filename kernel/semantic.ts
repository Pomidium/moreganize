import { allowLink, templateOverlap } from "./policy.generated.ts";
// Neural similarity suggests a neighbour. It never creates a tag, event or evidence for filing.
import { aboutOf } from "./find.ts";
import { pair, type State } from "./log.ts";
import { positiveText, explicitCourses } from "./meaning.ts";
import type { Related } from "./sort.ts";

export type Sample = { id: string; text: string; courses: string[]; dismissed: string[] };
export function samples(s: State): Sample[] {
  const result: Sample[] = [];
  for (const n of s.nodes.values()) {
    if (["board", "notebook", "widget", "extension", "template", "sticker", "view"].includes(n.kind)) continue;
    const about = aboutOf(s, n).trim();
    // Never mix the original text or source course back into a corrected description.
    const text = (about ? positiveText(about) : `${n.title} ${n.text.slice(0, 2000)}`).trim().replace(/\s+/g, " ");
    if (text.length < 8 || !/\p{L}.*\s.*\p{L}/u.test(text)) continue;
    const manual = [...(s.tags.get(n.id) ?? [])].filter((t) => s.userTagged.has(pair(n.id, t)));
    const courses = manual.filter((t) => t.startsWith("course/"));
    if (!courses.length)
      courses.push(...explicitCourses(about || n.meta.course || "").filter((t) => !s.userUntagged.has(pair(n.id, t))));
    const dismissed: string[] = [];
    for (const [k, v] of s.fields.get(n.id) ?? [])
      if (k.startsWith("dismiss:") && v === "1") dismissed.push(k.slice(8));
    result.push({ id: n.id, text, courses, dismissed });
  }
  return result.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// Compare normalized vectors once per pair. Above 1,000 items, shortlist using
// eight independent groups of coordinate signs (bounded locality-sensitive buckets).
function* candidates(vectors: Float32Array[]) {
  const buckets = new Map<number, number[]>();
  for (let i = 0; i < vectors.length; i++) {
    if (vectors.length <= 1000) {
      for (let j = 0; j < i; j++) yield [i, j];
      continue;
    }
    const seen = new Set<number>();
    for (let g = 0; g < 8; g++) {
      let key = g;
      for (let k = 0; k < 7; k++) key = key * 2 + Number(vectors[i][g * 7 + k] > 0);
      const bucket = buckets.get(key) ?? [];
      for (const j of bucket) seen.add(j);
      bucket.push(i);
      if (bucket.length > 64) bucket.shift();
      buckets.set(key, bucket);
    }
    for (const j of seen) yield [i, j];
  }
}

export function enrich(items: Sample[], base: Map<string, Related[]>, vectors: Float32Array[]) {
  const out = new Map(base);
  const best = items.map(() => ({ index: -1, similarity: 0.55 }));
  for (const [i, j] of candidates(vectors)) {
    const a = vectors[i],
      b = vectors[j];
    let similarity = 0;
    for (let k = 0; k < a.length; k++) similarity += a[k] * b[k];
    if (similarity <= best[i].similarity && similarity <= best[j].similarity) continue;
    const x = items[i],
      y = items[j];
    const bothKnown = !!x.courses.length && !!y.courses.length;
    if (!allowLink(x.dismissed.includes(y.id) || y.dismissed.includes(x.id), bothKnown,
      bothKnown && x.courses.some(t => y.courses.includes(t)))) continue;
    if (similarity > best[i].similarity) best[i] = { index: j, similarity };
    if (similarity > best[j].similarity) best[j] = { index: i, similarity };
  }
  for (const [i, { index: j, similarity }] of best.entries()) {
    if (j < 0 || best[j].index !== i) continue;
    const id = items[i].id,
      other = items[j].id;
    const list = base.get(id) ?? [],
      old = list.find((m) => m.id === other);
    // Template-like text often differs in the one word that matters. Don't add
    // or promote a link when most words are exact repeats but the texts differ.
    const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu));
    const a = words(items[i].text),
      b = words(items[j].text);
    const shared = [...a].filter((w) => b.has(w)).length;
    if (templateOverlap(shared, Math.max(a.size, b.size))) continue;
    const why = (old ? old.why + "; " : "") + "similar meaning · on device";
    const score = Math.max(old?.score ?? 0, Math.round(50 + 45 * similarity));
    out.set(
      id,
      [...list.filter((m) => m.id !== other), { id: other, score, why }].sort((a, b) => b.score - a.score).slice(0, 5),
    );
  }
  return out;
}
