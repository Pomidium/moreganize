import { confidence, proposal, Decision, resolveFamily, combined, voteWeight, historyScore, offerTag, moveTag } from "./policy.generated.ts";
// Sorting: propose tags for a node from rules, facts, meaning, sender/teacher history, and nearest neighbors.
// It only proposes; it never removes. Deterministic and bounded.
import { pair, type State, type Node } from "./log.ts";
import { aboutOf, titleOf, words, wordsOf } from "./find.ts";
import { study } from "./study.ts";
import { documentHeadingCourses, explicitCourses, features, positiveText, teacherKey } from "./meaning.ts";

export type Proposal = { node: string; tag: string; sure: number; why: string }; // sure: 0..100
export type Sorted = { apply: Proposal[]; ask: Proposal[] };
export type Related = { id: string; score: number; why: string }; // score: 0..100
export type Move = { node: string; drop: string; add: string };

const NEAR = 0.28; // likeness of the nearest thing at which similarity alone is trusted
const SEMANTIC_BOOST = 1.8; // semantic/entity features outweigh raw lexical tokens
const TOP_K = 8; // nearest tagged neighbors that vote
const MAX_TOKENS_PER_NODE = 120;
const MAX_RELATED = 5;
const MAX_RELATED_CANDIDATES = 64;
const MAX_POSTING_SCAN = 250;
const MIN_RELATED_SCORE = 30;

// Common English stopwords and generic school/document boilerplate that must never drive cold-start matches.
const GENERIC = new Set([
  "the", "and", "for", "that", "this", "with", "from", "have", "has", "had", "are", "was", "were",
  "been", "being", "will", "would", "could", "should", "can", "may", "might", "must", "not", "but",
  "you", "your", "our", "their", "they", "them", "she", "her", "him", "his", "its", "all", "any",
  "one", "two", "three", "more", "most", "some", "such", "very", "just", "also", "than", "then",
  "now", "here", "there", "when", "where", "what", "which", "who", "whom", "how", "why", "each",
  "every", "both", "few", "many", "much", "other", "into", "over", "after", "before", "under",
  "between", "through", "during", "above", "below", "about", "only", "own", "same", "too", "out",
  "off", "per", "via", "did", "doe", "does", "done", "get", "got", "make", "made", "use", "used",
  "new", "old", "next", "last", "first", "second", "good", "great", "best", "well", "back", "still",
  // 2-letter stopwords
  "of", "to", "in", "on", "at", "by", "an", "as", "is", "it", "be", "or", "if", "so", "up", "do",
  "no", "my", "we", "he", "me", "us", "am", "re", "fw", "fwd",
  // Generic school / document / email filler (singularized to match words() output)
  "worksheet", "handout", "homework", "assignment", "document", "packet", "sheet", "form", "file",
  "scan", "img", "image", "photo", "pdf", "doc", "email", "mail", "message", "item", "node", "text",
  "note", "page", "chapter", "section", "part", "unit", "lesson", "module", "topic", "review",
  "study", "guide", "practice", "problem", "question", "answer", "summary", "outline", "slide",
  "due", "date", "time", "day", "today", "tomorrow", "yesterday", "week", "month", "year",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "please", "read", "complete", "finish", "submit", "bring", "check", "see", "attached", "attach",
  "link", "hello", "hi", "hey", "dear", "thank", "regard", "sincerely", "reminder", "update",
  "announcement", "info", "information", "detail", "class", "school", "student", "teacher",
  "period", "room", "grade", "score", "point", "credit", "extra", "quiz", "test", "exam",
  "name", "title", "general", "misc", "stuff", "thing", "work", "project", "paper", "report",
]);

export const slug = (x: string) => x.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const family = (t: string) => (t.includes("/") ? t.split("/")[0] : "");
const cmpStr = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function filterWords(raw: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const w of raw) {
    if (w.length < 2 || /^\d+$/.test(w) || GENERIC.has(w) || seen.has(w)) continue;
    seen.add(w);
    out.push(w);
  }
  return out;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const NEG_CUE = /\b(?:not|no|never|neither|nor|without|except|isn't|isnt|aren't|arent|wasn't|wasnt|don't|dont|doesn't|doesnt|didn't|didnt|wrong|non)\b|\b(?:instead\s+of|rather\s+than)\b/i;

function hasNegation(text: string): boolean {
  return NEG_CUE.test(text);
}

/** True when `phrase` appears in `text` only under negation (or its last mention is negated). */
function isNegatedIn(text: string, phrase: string): boolean {
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRe(phrase)}(?:[^a-z0-9]|$)`, "gi");
  const lower = text.toLowerCase();
  let lastNegated = false;
  let found = false;
  for (const m of lower.matchAll(re)) {
    found = true;
    const idx = m.index ?? 0;
    // Look back to the start of the current clause
    const before = lower.slice(0, idx);
    const clauseBreak = Math.max(
      before.lastIndexOf(","),
      before.lastIndexOf(";"),
      before.lastIndexOf("."),
      before.lastIndexOf("!"),
      before.lastIndexOf("?"),
      before.lastIndexOf("\n"),
    );
    let clause = before.slice(clauseBreak + 1);
    const contrast = clause.search(/\b(?:but|however|instead|actually|rather)\b(?!\s+(?:of|than)\b)/i);
    if (contrast >= 0) clause = clause.slice(contrast);
    lastNegated = NEG_CUE.test(clause);
  }
  return found && lastNegated;
}

function matchesPhrase(text: string, phrase: string): boolean {
  if (!phrase) return false;
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRe(phrase)}(?:[^a-z0-9]|$)`, "i");
  return re.test(text);
}

/** Match existing topical tags explicitly named (and not negated) in a user description. */
function matchedExistingTags(description: string, existingTags: string[]): string[] {
  const out: string[] = [];
  for (const tag of existingTags) {
    if (tag.startsWith("kind/") || tag.startsWith("when/")) continue;
    const fullPhrase = tag.replace(/[/-]+/g, " ").trim();
    const parts = tag.split("/");
    const leaf = parts[parts.length - 1].replace(/-+/g, " ").trim();
    const phrases: string[] = [tag];
    if (fullPhrase && !phrases.includes(fullPhrase)) phrases.push(fullPhrase);
    if (parts.length > 1 && leaf.length >= 3 && !/^\d+$/.test(leaf) && !GENERIC.has(leaf) && !phrases.includes(leaf)) {
      phrases.push(leaf);
    }
    let matched = false;
    for (const p of phrases) {
      if (matchesPhrase(description, p) && !isNegatedIn(description, p)) {
        matched = true;
        break;
      }
    }
    if (matched) out.push(tag);
  }
  return out;
}

type NodeInfo = {
  id: string;
  description: string;
  hasDescription: boolean;
  sender: string;
  teacher: string;
  rawTokens: string[]; // "w:<word>" and "f:<feature>"
  vec: Map<string, number>;
  norm: number;
  topicalTags: string[];
  certainTags: Set<string>;
};

const dismissed = (s:State,a:string,b:string) => s.fields.get(a)?.get("dismiss:"+b)==="1" || s.fields.get(b)?.get("dismiss:"+a)==="1";
type SortIndex = {
  N: number;
  df: Map<string, number>;
  nodes: Map<string, NodeInfo>;
  postings: Map<string, string[]>; // token -> sorted node ids
  bySender: Map<string, string[]>; // sender -> sorted node ids (all)
  byTeacher: Map<string, string[]>; // teacherKey -> sorted node ids (all)
  teacherFactCourses: Map<string, Map<string, string>>; // teacherKey -> courseTag -> fact id
  existingTags: string[]; // sorted topical tags in s.byTag
};

function idfWeight(N: number, df: number, token: string): number {
  const base = Math.log((N + 1) / (df + 0.5)) + 0.35;
  return token.startsWith("f:") ? base * SEMANTIC_BOOST : base;
}

function isCorpusGeneric(N: number, df: number): boolean {
  return N >= 10 && df / N > 0.7;
}

function extractRawTokens(s: State, n: Node, description: string, hasDescription: boolean): string[] {
  const lex = filterWords(hasDescription ? words(positiveText(description)) : wordsOf(s, n));
  const sem = features(n, description);
  const tokens: string[] = [];
  const seen = new Set<string>();
  for (const f of sem) {
    if (!f || f.startsWith("teacher:")) continue;
    const k = "f:" + f;
    if (!seen.has(k)) { seen.add(k); tokens.push(k); }
  }
  for (const w of lex) {
    const k = "w:" + w;
    if (!seen.has(k)) { seen.add(k); tokens.push(k); }
  }
  return tokens.slice(0, MAX_TOKENS_PER_NODE);
}

function buildVector(rawTokens: string[], N: number, df: Map<string, number>): { vec: Map<string, number>; norm: number } {
  const vec = new Map<string, number>();
  let sq = 0;
  for (const tok of rawTokens) {
    const d = df.get(tok) ?? 1;
    if (tok.startsWith("w:") && isCorpusGeneric(N, d)) continue;
    const w = idfWeight(N, d, tok);
    if (w > 0) {
      vec.set(tok, w);
      sq += w * w;
    }
  }
  return { vec, norm: Math.sqrt(sq) };
}

// Reuse expensive concept extraction across successive saves; replacement source
// objects and edits to the description or title invalidate this entry.
const cache = new WeakMap<Node, {description:string; title:string; teacher:string; rawTokens:string[]}>();
function buildSortIndex(s: State): SortIndex {
  const N = s.nodes.size;
  const df = new Map<string, number>();
  const prelim = new Map<string, Omit<NodeInfo, "vec" | "norm">>();
  const teacherFactCourses = new Map<string, Map<string, string>>();
  const bySender = new Map<string, string[]>();
  const byTeacher = new Map<string, string[]>();

  const nodeIds = [...s.nodes.keys()].sort(cmpStr);
  for (const id of nodeIds) {
    const n = s.nodes.get(id)!;
    const description = aboutOf(s, n).trim();
    const hasDescription = description.length > 0;
    const sender = hasDescription ? "" : (n.meta.sender ?? "").trim().toLowerCase();
    const title = titleOf(s,n);
    let item = cache.get(n);
    if (!item || item.description !== description || item.title !== title) {
      item = { description, title, teacher:teacherKey(n,description), rawTokens:extractRawTokens(s,n,description,hasDescription) };
      cache.set(n,item);
    }
    const {teacher,rawTokens} = item;

    for (const tok of rawTokens) df.set(tok, (df.get(tok) ?? 0) + 1);

    const tagSet = new Set<string>();
    const certainTags = new Set<string>();
    for (const t of s.tags.get(id) ?? []) {
      if (t.startsWith("kind/")) continue;
      tagSet.add(t);
      if (s.userTagged.has(pair(id, t))) certainTags.add(t);
    }
    const pinned = [...certainTags].some(t => t.startsWith("course/"));
    if (hasDescription && !pinned) {
      for (const t of explicitCourses(description)) if (!s.userUntagged.has(pair(id, t))) {
        tagSet.add(t); certainTags.add(t);
      }
    }
    if (!hasDescription && !pinned && n.meta.course) {
      const ct = "course/" + slug(n.meta.course);
      if (!s.userUntagged.has(pair(id, ct))) {
        tagSet.add(ct);
        certainTags.add(ct);
      }
    }
    if (n.kind === "fact") {
      const factText = hasDescription ? description : (titleOf(s, n) + " " + n.title + " " + n.text).trim();
      const factCourses = pinned ? [] : explicitCourses(factText).filter((c) => !s.userUntagged.has(pair(id, c)));
      for (const c of factCourses) {
        tagSet.add(c);
        certainTags.add(c);
      }
      if (teacher) {
        const allFactCourses = new Set<string>(factCourses);
        for (const t of certainTags) if (t.startsWith("course/")) allFactCourses.add(t);
        if (allFactCourses.size > 0) {
          let m = teacherFactCourses.get(teacher);
          if (!m) { m = new Map(); teacherFactCourses.set(teacher, m); }
          for (const c of allFactCourses) if (!m.has(c)) m.set(c, id);
        }
      }
    }

    prelim.set(id, {
      id,
      description,
      hasDescription,
      sender,
      teacher,
      rawTokens,
      topicalTags: [...tagSet].sort(cmpStr),
      certainTags,
    });

    if (sender) {
      let list = bySender.get(sender);
      if (!list) { list = []; bySender.set(sender, list); }
      list.push(id);
    }
    if (teacher) {
      let list = byTeacher.get(teacher);
      if (!list) { list = []; byTeacher.set(teacher, list); }
      list.push(id);
    }
  }

  const nodes = new Map<string, NodeInfo>();
  const postings = new Map<string, string[]>();
  for (const id of nodeIds) {
    const p = prelim.get(id)!;
    const { vec, norm } = buildVector(p.rawTokens, N, df);
    nodes.set(id, { ...p, vec, norm });
    for (const tok of vec.keys()) {
      let list = postings.get(tok);
      if (!list) { list = []; postings.set(tok, list); }
      list.push(id);
    }
  }

  const existingTags = [...s.byTag.keys()].filter((t) => !t.startsWith("kind/")).sort(cmpStr);
  return { N, df, nodes, postings, bySender, byTeacher, teacherFactCourses, existingTags };
}

type Signal = { score: number; why: string; certain: boolean; source: "explicit" | "content" | "teacher-fact" | "sender" | "teacher" | "sim" };

function combineSignals(signals: Signal[]): { sure: number; why: string } {
  const explicit = signals.filter((x) => x.source === "explicit");
  if (explicit.length) {
    explicit.sort((a, b) => b.score - a.score || cmpStr(a.why, b.why));
    return { sure: Math.min(100, explicit[0].score), why: explicit[0].why };
  }
  const hasCertain = signals.some((x) => x.certain);
  const sorted = [...signals].sort((a, b) => b.score - a.score || cmpStr(a.why, b.why));
  const sure = combined(sorted.map(s=>s.score),hasCertain,98);
  const why = sorted.length > 1 && sorted[1].score >= 35
    ? `${sorted[0].why}; ${sorted[1].why}`
    : sorted[0].why;
  return { sure, why };
}

function getOrComputeNodeInfo(s: State, ix: SortIndex, n: Node): NodeInfo {
  const cached = ix.nodes.get(n.id);
  if (cached) return cached;
  const description = aboutOf(s, n).trim();
  const hasDescription = description.length > 0;
  const sender = hasDescription ? "" : (n.meta.sender ?? "").trim().toLowerCase();
  const teacher = teacherKey(n, description);
  const rawTokens = extractRawTokens(s, n, description, hasDescription);
  const { vec, norm } = buildVector(rawTokens, Math.max(1, ix.N + 1), ix.df);
  return {
    id: n.id,
    description,
    hasDescription,
    sender,
    teacher,
    rawTokens,
    vec,
    norm,
    topicalTags: [],
    certainTags: new Set(),
  };
}

function similarityVotes(
  s: State,
  ix: SortIndex,
  info: NodeInfo,
  certainOnly: boolean,
): Map<string, { score: number; why: string; certain: boolean }> {
  const out = new Map<string, { score: number; why: string; certain: boolean }>();
  if (!(info.norm > 0)) return out;

  // Use inverted index to find candidates sharing at least one non-generic token
  const dots = new Map<string, number>();
  for (const [tok, w] of info.vec) {
    const list = ix.postings.get(tok);
    if (!list) continue;
    for (const oid of list) {
      if (oid === info.id || dismissed(s,info.id,oid)) continue;
      const o = ix.nodes.get(oid)!;
      if (o.topicalTags.length === 0) continue;
      const ow = o.vec.get(tok);
      if (ow) dots.set(oid, (dots.get(oid) ?? 0) + w * ow);
    }
  }

  const near: { id: string; score: number }[] = [];
  for (const [oid, dot] of dots) {
    const o = ix.nodes.get(oid)!;
    if (!(o.norm > 0)) continue;
    const sim = dot / (info.norm * o.norm);
    if (sim >= 0.12) near.push({ id: oid, score: sim });
  }
  if (!near.length) return out;

  near.sort((a, b) => b.score - a.score || cmpStr(a.id, b.id));
  const top = near.slice(0, TOP_K);

  const weightOf = (o: NodeInfo, t: string) => voteWeight(o.certainTags.has(t), certainOnly, false) / 100;
  const votes = new Map<string, number>();
  const certainVotes = new Map<string, number>();
  const bestNeighbor = new Map<string, string>();
  const families = new Set<string>();

  for (const { id, score } of top) {
    const o = ix.nodes.get(id)!;
    for (const t of o.topicalTags) {
      const w = weightOf(o, t);
      if (!(w > 0)) continue;
      votes.set(t, (votes.get(t) ?? 0) + score * w);
      if (o.certainTags.has(t)) certainVotes.set(t, (certainVotes.get(t) ?? 0) + score);
      if (!bestNeighbor.has(t)) bestNeighbor.set(t, id);
      families.add(family(t));
    }
  }

  const totals = new Map<string, number>();
  for (const f of families) {
    let total = 0;
    for (const { id, score } of top) {
      const o = ix.nodes.get(id)!;
      const inFamily = o.topicalTags.filter((t) => family(t) === f).map((t) => weightOf(o, t));
      const w = inFamily.length
        ? Math.max(...inFamily)
        : certainOnly
          ? 0
          : o.certainTags.size > 0 ? 1 : 0.3;
      total += score * w;
    }
    totals.set(f, total);
  }

  const topScore = top[0].score;
  for (const [t, v] of votes) {
    const total = totals.get(family(t)) ?? 0;
    if (!(total > 0)) continue;
    const hasCertain = (certainVotes.get(t) ?? 0) > 0;
    let score = Math.round(100 * (v / total) * Math.min(1, topScore / NEAR));
    score = confidence(score, hasCertain);
    if (score >= 30) {
      const refId = bestNeighbor.get(t) ?? top[0].id;
      const refNode = s.nodes.get(refId);
      const refLabel = refNode ? titleOf(s, refNode) : refId;
      out.set(t, { score, why: "like " + refLabel, certain: hasCertain });
    }
  }
  return out;
}

function groupHistoryVotes(
  s: State,
  ix: SortIndex,
  selfId: string,
  peers: string[] | undefined,
  certainOnly: boolean,
  label: string,
  highCap: number,
  singleCap: number,
): Map<string, { score: number; why: string; certain: boolean }> {
  const out = new Map<string, { score: number; why: string; certain: boolean }>();
  if (!peers || peers.length === 0) return out;

  const counts = new Map<string, number>();
  const certainCounts = new Map<string, number>();
  let totalWeight = 0;
  let totalItems = 0;

  for (const oid of peers) {
    if (oid === selfId || dismissed(s,selfId,oid)) continue;
    const o = ix.nodes.get(oid)!;
    if (o.topicalTags.length === 0) continue;
    const hasAnyCertain = o.certainTags.size > 0;
    const itemW = voteWeight(hasAnyCertain, certainOnly, true) / 100;
    if (!(itemW > 0)) continue;
    totalWeight += itemW;
    totalItems += 1;
    for (const t of o.topicalTags) {
      const tw = voteWeight(o.certainTags.has(t), certainOnly, true) / 100;
      if (!(tw > 0)) continue;
      counts.set(t, (counts.get(t) ?? 0) + tw);
      if (o.certainTags.has(t)) certainCounts.set(t, (certainCounts.get(t) ?? 0) + 1);
    }
  }
  if (!(totalWeight > 0)) return out;

  for (const [t, c] of counts) {
    const cc = certainCounts.get(t) ?? 0;
    const score = historyScore(c*4,totalWeight*4,cc,singleCap,highCap);
    if (score >= 30) {
      const shownCount = cc > 0 ? cc : Math.round(c);
      out.set(t, { score, why: `${shownCount} of ${totalItems} ${label}`, certain: cc > 0 });
    }
  }
  return out;
}

function sortWithIndex(
  s: State,
  ix: SortIndex,
  n: Node,
  ignore?: Set<string>,
  certainOnly = false,
): Sorted {
  const have = new Set([...(s.tags.get(n.id) ?? [])].filter((t) => !ignore?.has(t)));
  const info = getOrComputeNodeInfo(s, ix, n);
  const signalsByTag = new Map<string, Signal[]>();

  const addSignal = (tag: string, sig: Signal) => {
    const pinnedCourse = tag.startsWith("course/") && [...have].some(t => t.startsWith("course/") && s.userTagged.has(pair(n.id, t)));
    if (!tag || !offerTag(have.has(tag), s.userUntagged.has(pair(n.id, tag)), pinnedCourse, tag.startsWith("when/"))) return;
    let list = signalsByTag.get(tag);
    if (!list) { list = []; signalsByTag.set(tag, list); }
    list.push(sig);
  };

  addSignal("kind/" + n.kind, { score: 100, why: "its kind", certain: true, source: "explicit" });

  // Nonempty user `about` field overrides original words/meta/sender/title entirely.
  // For described nodes: ONLY propose topical tags explicitly named in description via explicitCourses
  // or matched existing tag name, not other guesses — EXCEPT allow high-confidence similar user tags
  // if no explicit course was named and description is not negated.
  if (info.hasDescription) {
    const courses = explicitCourses(info.description);
    for (const c of courses) {
      addSignal(c, { score: 100, why: "stated in description", certain: true, source: "explicit" });
    }
    for (const t of matchedExistingTags(info.description, ix.existingTags)) {
      if (t.startsWith("course/") && (courses.length || explicitCourses(t.slice(7).replace(/-/g, " ")).length)) continue;
      addSignal(t, { score: 90, why: "named in description", certain: true, source: "explicit" });
    }
    if (courses.length === 0 && !hasNegation(info.description) && !s.fields.get(n.id)?.has("aboutOverride")) {
      const sim = similarityVotes(s, ix, info, true);
      for (const [t, v] of sim) {
        if (v.certain && proposal(v.score) === Decision.Apply) {
          addSignal(t, { score: v.score, why: v.why, certain: true, source: "sim" });
        }
      }
    }
  } else {
    // Layer 1: exact rules and facts
    if (n.meta.course) {
      addSignal("course/" + slug(n.meta.course), {
        score: 100,
        why: "its Classroom course",
        certain: true,
        source: "explicit",
      });
    }

    const isDoc = n.kind === "scan" || n.kind === "file" || n.kind === "handwriting";
    const userTitle = s.fields.get(n.id)?.get("title") ?? "";
    const fullText = (titleOf(s, n) + " " + n.title + " " + n.text).trim();
    if (n.kind === "fact") {
      for (const c of explicitCourses(fullText)) {
        addSignal(c, { score: 100, why: "stated in fact", certain: true, source: "explicit" });
      }
    } else if (!isDoc || userTitle) {
      for (const c of explicitCourses(userTitle || titleOf(s, n))) {
        addSignal(c, { score: 92, why: "explicit course", certain: true, source: "explicit" });
      }
    }

    // Teacher facts
    if (info.teacher) {
      const factCourses = new Map<string,string>();
      for (const [tag,id] of ix.teacherFactCourses.get(info.teacher) ?? []) {
        if (id===n.id || dismissed(s,n.id,id)) continue;
        const fact = s.nodes.get(id)!;
        factCourses.set(tag, aboutOf(s,fact) || titleOf(s,fact));
      }
      if (factCourses && factCourses.size > 0) {
        if (factCourses.size === 1) {
          const [[courseTag, factTitle]] = factCourses.entries();
          addSignal(courseTag, {
            score: 92,
            why: "teacher fact: " + factTitle,
            certain: true,
            source: "teacher-fact",
          });
        } else {
          const per = Math.round(58 / factCourses.size);
          for (const [courseTag, factTitle] of factCourses) {
            addSignal(courseTag, {
              score: Math.max(35, per),
              why: "teacher fact: " + factTitle,
              certain: true,
              source: "teacher-fact",
            });
          }
        }
      }
    }

    // Sender history
    if (info.sender) {
      const senderVotes = groupHistoryVotes(
        s, ix,
        n.id,
        ix.bySender.get(info.sender),
        certainOnly,
        `from ${info.sender}`,
        95,
        58,
      );
      for (const [t, v] of senderVotes) {
        addSignal(t, { score: v.score, why: v.why, certain: v.certain, source: "sender" });
      }
    }

    // Teacher history (when distinct from or supplementing sender)
    if (info.teacher) {
      const teacherVotes = groupHistoryVotes(
        s, ix,
        n.id,
        ix.byTeacher.get(info.teacher),
        certainOnly,
        `with teacher ${info.teacher}`,
        90,
        55,
      );
      for (const [t, v] of teacherVotes) {
        // Avoid double-counting if the exact same sender signal already fired at high confidence
        const existing = signalsByTag.get(t);
        if (existing?.some((x) => x.source === "sender" && x.score >= v.score)) continue;
        addSignal(t, { score: v.score, why: v.why, certain: v.certain, source: "teacher" });
      }
    }

    // Similarity (lexical + semantic features)
    const simVotes = similarityVotes(s, ix, info, certainOnly);
    for (const [t, v] of simVotes) {
      addSignal(t, { score: v.score, why: v.why, certain: v.certain, source: "sim" });
    }
  }

  // On a new board there are no neighbours yet. Use unambiguous document
  // headings (including noisy OCR) or distinctive subject terms on documents
  // only, below explicit, teacher and learned filings.
  if ((n.kind==="scan" || n.kind==="file" || n.kind==="handwriting") && !info.hasDescription && !n.meta.course &&
      ![...have].some(t=>t.startsWith("course/")) && !s.fields.get(n.id)?.has("aboutOverride")) {
    const courseSignals=[...signalsByTag].filter(([tag])=>tag.startsWith("course/"));
    if (!courseSignals.some(([,signals])=>proposal(combineSignals(signals).sure)===Decision.Apply)) {
      const heading = documentHeadingCourses(n, titleOf(s, n));
      if (heading.courses.length === 1) {
        const tag = heading.courses[0];
        const rivals = courseSignals.some(([other, signals]) => other !== tag && proposal(combineSignals(signals).sure) !== Decision.Ignore);
        if (!rivals) {
          addSignal(tag, {
            score: heading.repaired ? 82 : 88,
            certain: true,
            source: "content",
            why: heading.repaired ? "Document heading (OCR)" : "Document heading",
          });
        }
      } else if (heading.courses.length === 0 && !heading.ambiguous) {
        const hint=study(n,"");
        if (hint.subject) {
          const tag="course/"+hint.subject;
          const rivals=courseSignals.some(([other,signals])=>other!==tag && proposal(combineSignals(signals).sure)!==Decision.Ignore);
          if (!rivals) addSignal(tag,{score:hint.strong ? 82 : 46, certain:hint.strong, source:"content",
            why:"Document terms: "+hint.evidence.slice(0,3).join(", ")});
        }
      }
    }
  }

  // Combine signals per tag and check for rival conflicts within the same family
  const proposals: Proposal[] = [];
  const hasExplicitFor = new Set<string>();
  for (const [tag, sigs] of signalsByTag) {
    if (sigs.some((x) => x.source === "explicit")) hasExplicitFor.add(tag);
    const { sure, why } = combineSignals(sigs);
    if (tag.startsWith("course/") && !info.hasDescription && n.meta.course && tag !== "course/" + slug(n.meta.course)) continue;
    if (proposal(sure) !== Decision.Ignore) proposals.push({ node: n.id, tag, sure, why });
  }

  // If two non-explicit rival tags in the same family both score close to each other, dampen below SURE to ask
  const byFam = new Map<string, Proposal[]>();
  for (const p of proposals) {
    const f = family(p.tag);
    if (!f || f === "kind") continue;
    let list = byFam.get(f);
    if (!list) { list = []; byFam.set(f, list); }
    list.push(p);
  }
  for (const group of byFam.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => b.sure - a.sure || cmpStr(a.tag, b.tag));
    const scores = group.map(p=>p.sure);
    resolveFamily(scores,group.map(p=>Number(hasExplicitFor.has(p.tag))),group[0].tag.startsWith('course/'));
    group.forEach((p,i)=>{p.sure=scores[i];});
  }

  proposals.sort((a, b) => b.sure - a.sure || cmpStr(a.tag, b.tag));
  return {
    apply: proposals.filter((p) => proposal(p.sure) === Decision.Apply),
    ask: proposals.filter((p) => proposal(p.sure) === Decision.Ask),
  };
}

/** Build a reusable sorter that shares its index across the whole collection. */
export function createSorter(s: State): (n: Node, ignore?: Set<string>, certainOnly?: boolean) => Sorted {
  const ix = buildSortIndex(s);
  return (n: Node, ignore?: Set<string>, certainOnly = false): Sorted => sortWithIndex(s, ix, n, ignore, certainOnly);
}

/** Layer 1: exact rules & facts. Layer 2: semantic, sender/teacher & nearest-neighbor learning. */
export function sortNode(s: State, n: Node, ignore?: Set<string>, certainOnly = false): Sorted {
  return createSorter(s)(n, ignore, certainOnly);
}

/**
 * Top few plausible pair connections (0..100) for nodes in the state, including untagged nodes.
 * Uses inverted, sender, and teacher indexes (not quadratic) and stays bounded.
 */
export function related(s: State): Map<string, Related[]> {
  const ix = buildSortIndex(s);
  const out = new Map<string, Related[]>();
  const nodeIds = [...ix.nodes.keys()].sort(cmpStr);

  for (const id of nodeIds) {
    const a = ix.nodes.get(id)!;
    const dots = new Map<string, number>();
    const bestSharedTok = new Map<string, { tok: string; contrib: number }>();

    // Gather lexical + semantic candidates via inverted index (bounded)
    if (a.norm > 0) {
      const topTokens = [...a.vec.entries()]
        .sort((x, y) => y[1] - x[1] || cmpStr(x[0], y[0]))
        .slice(0, 32);
      for (const [tok, wa] of topTokens) {
        const list = ix.postings.get(tok);
        if (!list || (ix.N > 500 && list.length > MAX_POSTING_SCAN)) continue;
        const limit = Math.min(list.length, MAX_POSTING_SCAN);
        for (let i = 0; i < limit; i++) {
          const oid = list[i];
          if (oid === id) continue;
          const o = ix.nodes.get(oid)!;
          const wo = o.vec.get(tok);
          if (!wo) continue;
          const contrib = wa * wo;
          dots.set(oid, (dots.get(oid) ?? 0) + contrib);
          const prev = bestSharedTok.get(oid);
          if (!prev || contrib > prev.contrib || (contrib === prev.contrib && tok < prev.tok)) {
            bestSharedTok.set(oid, { tok, contrib });
          }
        }
      }
    }

    // Add same-teacher and same-sender candidates (bounded)
    const candidateIds = new Set<string>(
      [...dots.entries()]
        .sort((x, y) => y[1] - x[1] || cmpStr(x[0], y[0]))
        .slice(0, MAX_RELATED_CANDIDATES)
        .map(([cid]) => cid),
    );
    if (a.teacher) {
      const peers = ix.byTeacher.get(a.teacher) ?? [];
      for (let i = 0; i < Math.min(peers.length, 40); i++) {
        if (peers[i] !== id) candidateIds.add(peers[i]);
      }
    }
    if (a.sender) {
      const peers = ix.bySender.get(a.sender) ?? [];
      for (let i = 0; i < Math.min(peers.length, 40); i++) {
        if (peers[i] !== id) candidateIds.add(peers[i]);
      }
    }

    const scored: Related[] = [];
    for (const oid of candidateIds) {
      if (dismissed(s,id,oid)) continue;
      const b = ix.nodes.get(oid)!;
      const dot = dots.get(oid) ?? 0;
      const sim = a.norm > 0 && b.norm > 0 ? dot / (a.norm * b.norm) : 0;
      const sameTeacher = !!a.teacher && a.teacher === b.teacher;
      const sameSender = !!a.sender && a.sender === b.sender;

      const simScore = sim >= 0.14 ? Math.min(100, Math.round(100 * Math.min(1, sim / 0.6))) : 0;
      const teacherScore = sameTeacher ? 55 : 0;
      const senderScore = sameSender ? 50 : 0;

      const parts: number[] = [];
      const reasons: string[] = [];
      if (simScore > 0) {
        parts.push(simScore);
        const topTok = bestSharedTok.get(oid)?.tok ?? "";
        const label = topTok.startsWith("f:") ? topTok.slice(2) : topTok.startsWith("w:") ? topTok.slice(2) : "";
        reasons.push(label ? `shared ${label}` : "similar content");
      }
      if (teacherScore > 0) {
        parts.push(teacherScore);
        reasons.push(`matching name (${a.teacher.slice(8)})`);
      } else if (senderScore > 0) {
        parts.push(senderScore);
        reasons.push(`same sender (${a.sender})`);
      }

      if (!parts.length) continue;
      const left = s.nodes.get(id)!, right = s.nodes.get(oid)!;
      if (!a.hasDescription && !b.hasDescription) {
        const dt = Math.abs(Number(left.meta.date || left.meta.due) - Number(right.meta.date || right.meta.due));
        if (dt < 86400000) { parts.push(12); reasons.push("within a day"); }
      }
      const score = combined(parts,true,100);
      if (score >= MIN_RELATED_SCORE) {
        scored.push({ id: oid, score, why: reasons.join("; ") });
      }
    }

    if (scored.length) {
      scored.sort((x, y) => y.score - x.score || cmpStr(x.id, y.id));
      out.set(id, scored.slice(0, MAX_RELATED));
    }
  }
  return out;
}

/**
 * `around` has just been filed with certainty (the user tagged it, or a rule did). Things like it that the app had
 * GUESSED into a rival tag are judged again with that evidence; where the guess no longer stands and `around`'s tag
 * does, they move. A tag the user put is never touched (law 4), and a tag the user took off is never put back (law 5).
 */
export function reorganise(s: State, around: string): Move[] {
  const a = s.nodes.get(around);
  if (!a) return [];
  const ix = buildSortIndex(s);
  const aInfo = ix.nodes.get(around)!;

  const want = new Map<string, string | null>();
  for (const t of aInfo.topicalTags) {
    const f = family(t);
    if (f) want.set(f, want.has(f) ? null : t); // two in one family: no single answer
  }
  if (![...want.values()].some(Boolean)) return [];

  // Gather candidate nodes via postings, sender, and teacher indexes
  const overlap = new Map<string, number>();
  for (const tok of aInfo.vec.keys()) {
    const list = ix.postings.get(tok);
    if (!list) continue;
    for (const oid of list) {
      if (oid !== around) overlap.set(oid, (overlap.get(oid) ?? 0) + (tok.startsWith("f:") ? 2 : 1));
    }
  }
  if (aInfo.sender) {
    for (const oid of ix.bySender.get(aInfo.sender) ?? []) {
      if (oid !== around) overlap.set(oid, (overlap.get(oid) ?? 0) + 2);
    }
  }
  if (aInfo.teacher) {
    for (const oid of ix.byTeacher.get(aInfo.teacher) ?? []) {
      if (oid !== around) overlap.set(oid, (overlap.get(oid) ?? 0) + 2);
    }
  }

  const near: { o: Node; rivals: string[]; score: number }[] = [];
  for (const [oid, ov] of overlap) {
    if (ov < 2) continue;
    const o = s.nodes.get(oid);
    const tags = s.tags.get(oid);
    if (!o || !tags) continue;
    const rivals = [...tags].filter((t) => {
      const w = want.get(family(t));
      return moveTag(!!w, w !== t, t.startsWith("kind/"), s.userTagged.has(pair(oid, t)), !!w && tags.has(w));
    });
    if (rivals.length) near.push({ o, rivals, score: ov });
  }

  near.sort((x, y) => y.score - x.score || cmpStr(x.o.id, y.o.id));
  const moves: Move[] = [];
  for (const { o, rivals } of near.slice(0, 40)) {
    const sure = new Set(sortWithIndex(s, ix, o, new Set(rivals), true).apply.map((p) => p.tag));
    for (const t of rivals) {
      const w = want.get(family(t))!;
      if (sure.has(w) && !sure.has(t)) moves.push({ node: o.id, drop: t, add: w });
    }
  }
  return moves;
}
