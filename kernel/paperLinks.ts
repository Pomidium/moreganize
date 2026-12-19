// Pure paper relationship ranking and idempotent co-use learning over kernel/log.ts.
// Never mutates State or changes filing tags; inferred links remain distinct from confirmed ones.

import { aboutOf, itemDate, titleOf, words } from "./find.ts";
import { isPaper } from "./library.ts";
import type { Associations } from "./learn.ts";
import type { Node, Op, State } from "./log.ts";
import { explicitCourses, teacherKey } from "./meaning.ts";
import { batchFor, packetFor } from "./packets.ts";
import { slug } from "./sort.ts";
import { study } from "./study.ts";

export type PaperLink = {
  id: string;
  why: string;
  score: number;
  suggested: boolean;
};

const MAX_RESULTS = 24;
const MAX_POSTING = 80;
const MAX_TITLE_TOKENS = 16;
const MAX_CANDIDATES = 160;
const DAY_MS = 86_400_000;

const FIELD_EXPLICIT = "packetExplicit";

const COURSE_PARENT: Record<string, string> = {
  "course/algebra-1": "course/algebra",
  "course/algebra-2": "course/algebra",
  "course/algebra": "course/math",
  "course/precalculus": "course/math",
  "course/calculus": "course/math",
  "course/geometry": "course/math",
  "course/trigonometry": "course/math",
  "course/statistics": "course/math",
  "course/us-history": "course/history",
  "course/world-history": "course/history",
  "course/european-history": "course/history",
  "course/art-history": "course/history",
  "course/anatomy": "course/biology",
};

const LEVEL_PREFIX_RE = /^(?:ap|ib|honors|hon|adv|advanced|intro|general|regular|cp)-/;

const GENERIC_WORDS = new Set([
  "homework", "worksheet", "worksheets", "class", "course", "lab", "labs", "report",
  "work", "pdf", "docx", "chapter", "unit", "assignment", "assignments", "note", "notes",
  "review", "project", "draft", "final", "group", "page", "pages", "file", "copy",
  "due", "deadline", "submit", "submitted", "activity", "question", "questions",
  "exercise", "exercises", "test", "quiz", "exam", "study", "guide", "sheet", "sheets",
  "practice", "document", "student", "teacher", "school", "classroom", "lesson",
  "reading", "material", "materials", "name", "date", "period", "grade", "score",
  "points", "total", "part", "section", "number", "attached", "scan", "scanned",
  "photo", "image", "img", "dsc", "pxl", "screenshot", "capture", "untitled", "handout",
  "packet", "problem", "problems", "answer", "answers", "key", "keys", "solution",
  "solutions", "complete", "explain", "describe", "show", "find", "solve", "write",
  "read", "below", "above", "following", "this", "that", "with", "from", "have",
  "your", "will", "about", "into", "week", "today", "tomorrow", "next", "first",
  "second", "third", "front", "back", "side", "paper", "papers", "binder", "folder",
  // Course names themselves are not specific title overlap
  "biology", "chemistry", "physics", "science", "math", "mathematics", "algebra",
  "geometry", "calculus", "precalculus", "trigonometry", "statistics", "history",
  "english", "literature", "spanish", "french", "german", "latin", "chinese",
  "japanese", "government", "economics", "psychology", "computer", "anatomy",
  "environmental", "earth", "astronomy", "health", "geography", "sociology",
]);

const GENERIC_RELATED_RE = /^(?:within a day|similar content|shared (?:worksheet|homework|notes|review|sheet|page|name|date|period|class|course|question|questions|problem|problems|practice|study|guide|scan|photo|image|file|unit|chapter|part|section|test|quiz|exam))$/i;

const UNIT_RE = /\bunit\s*[:#]?\s*(\d{1,3}[a-z]?)\b/i;
const CHAPTER_RE = /\b(?:chapter|ch\.?)\s*[:#]?\s*(\d{1,3}[a-z]?)\b/i;

function normalizeCourse(raw: string): string {
  const s = raw.startsWith("course/") ? raw : "course/" + slug(raw);
  return s === "course/" ? "" : s;
}

function stripLevel(course: string): string {
  if (!course.startsWith("course/")) return course;
  const body = course.slice(7).replace(LEVEL_PREFIX_RE, "");
  return body ? "course/" + body : course;
}

function courseMatches(a: string, b: string): boolean {
  if (a === b) return true;
  const sa = stripLevel(a), sb = stripLevel(b);
  if (sa === sb) return true;
  if (COURSE_PARENT[sa] === sb || COURSE_PARENT[sb] === sa) return true;
  return false;
}

function compareCourses(a: Set<string>, b: Set<string>): "same" | "conflict" | "unknown" {
  if (!a.size || !b.size) return "unknown";
  for (const ca of a) {
    for (const cb of b) {
      if (courseMatches(ca, cb)) return "same";
    }
  }
  return "conflict";
}

function sharedCourseName(a: Set<string>, b: Set<string>): string {
  for (const ca of a) {
    for (const cb of b) {
      if (courseMatches(ca, cb)) {
        return prettyLabel(ca.slice(7));
      }
    }
  }
  return "";
}

function prettyLabel(raw: string): string {
  return raw
    .replace(/^topic\//, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function prettyTopic(raw: string): string {
  return raw.replace(/^topic\//, "").replace(/[-_]+/g, " ").trim();
}

function isDismissed(s: State, a: string, b: string): boolean {
  return s.fields.get(a)?.get("dismiss:" + b) === "1" || s.fields.get(b)?.get("dismiss:" + a) === "1";
}

type NodeProfile = {
  id: string;
  paper: boolean;
  assignment: boolean;
  title: string;
  courses: Set<string>;
  topics: Set<string>;
  units: Set<string>;
  chapters: Set<string>;
  titleTokens: Set<string>;
  teacher: string;
  date: number | null;
};

type EdgeRef = { other: string; label: string; dir: "out" | "in" };

type LinkIndex = {
  nodeCount: number;
  edgeCount: number;
  profiles: Map<string, NodeProfile>;
  edgesByNode: Map<string, EdgeRef[]>;
  assignmentPapers: Map<string, { id: string; label: string }[]>;
  paperAssignments: Map<string, { id: string; label: string }[]>;
  byCourseUnit: Map<string, string[]>;
  byCourseChapter: Map<string, string[]>;
  byTopic: Map<string, string[]>;
  byTitleToken: Map<string, string[]>;
};

const indexCache = new WeakMap<State, LinkIndex>();
const materialsReverseCache = new WeakMap<Associations, Map<string, { assignmentId: string; suggested: boolean; why: string }[]>>();

function pushMap(map: Map<string, string[]>, key: string, id: string): void {
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  list.push(id);
}

function extractCourses(s: State, n: Node, about: string, studySubject?: string, studyStrong?: boolean): Set<string> {
  const courses = new Set<string>();
  const tags = s.tags.get(n.id);
  if (tags) {
    for (const t of tags) {
      if (t.startsWith("course/")) {
        const c = normalizeCourse(t);
        if (c) courses.add(c);
      }
    }
  }
  if (n.meta.course) {
    const c = normalizeCourse(n.meta.course);
    if (c) courses.add(c);
    for (const ec of explicitCourses(n.meta.course)) courses.add(ec);
  }
  if (!courses.size && studySubject && studyStrong) {
    const c = normalizeCourse(studySubject);
    if (c) courses.add(c);
  }
  if (!courses.size && about) {
    for (const ec of explicitCourses(about)) courses.add(ec);
  }
  return courses;
}

function extractTitleTokens(title: string, about: string, courses: Set<string>): Set<string> {
  const courseWords = new Set<string>();
  for (const c of courses) {
    for (const w of words(c.slice(7))) courseWords.add(w);
  }
  const out = new Set<string>();
  const combined = title + " " + about.slice(0, 200);
  for (const w of words(combined)) {
    if (out.size >= MAX_TITLE_TOKENS) break;
    if (w.length < 4 || /^\d+$/.test(w) || GENERIC_WORDS.has(w) || courseWords.has(w)) continue;
    if (!/^[a-z][a-z0-9]*$/.test(w)) continue;
    out.add(w);
  }
  return out;
}

function buildProfile(s: State, n: Node): NodeProfile {
  const paper = isPaper(n);
  const assignment = n.kind === "assignment";
  const title = titleOf(s, n) || "";
  const about = aboutOf(s, n);
  const info = study(n, about);
  const courses = extractCourses(s, n, about, info.subject, info.strong);

  const topics = new Set<string>();
  const units = new Set<string>();
  const chapters = new Set<string>();
  const tags = s.tags.get(n.id);
  if (tags) {
    for (const t of tags) {
      if (t.startsWith("topic/")) topics.add(t.slice(6).toLowerCase());
      else if (t.startsWith("unit/")) units.add(t.slice(5).toLowerCase());
      else if (t.startsWith("chapter/")) chapters.add(t.slice(8).toLowerCase());
    }
  }
  for (const t of info.topics) topics.add(t.toLowerCase());
  if (info.unit) units.add(info.unit.toLowerCase());
  if (info.chapter) chapters.add(info.chapter.toLowerCase());

  const titleUnit = title.match(UNIT_RE)?.[1]?.toLowerCase();
  if (titleUnit) units.add(titleUnit);
  const titleChapter = title.match(CHAPTER_RE)?.[1]?.toLowerCase();
  if (titleChapter) chapters.add(titleChapter);

  const titleTokens = extractTitleTokens(title, about, courses);
  const teacher = teacherKey(n, about);
  const date = itemDate(s, n).date;

  return {
    id: n.id,
    paper,
    assignment,
    title,
    courses,
    topics,
    units,
    chapters,
    titleTokens,
    teacher,
    date,
  };
}

function getIndex(s: State): LinkIndex {
  const cached = indexCache.get(s);
  if (cached && cached.nodeCount === s.nodes.size && cached.edgeCount === s.edges.length) {
    return cached;
  }

  const profiles = new Map<string, NodeProfile>();
  const edgesByNode = new Map<string, EdgeRef[]>();
  const assignmentPapers = new Map<string, { id: string; label: string }[]>();
  const paperAssignments = new Map<string, { id: string; label: string }[]>();
  const byCourseUnit = new Map<string, string[]>();
  const byCourseChapter = new Map<string, string[]>();
  const byTopic = new Map<string, string[]>();
  const byTitleToken = new Map<string, string[]>();

  for (const [id, n] of s.nodes) {
    const paper = isPaper(n);
    const assignment = n.kind === "assignment";
    if (!paper && !assignment) continue;
    const p = buildProfile(s, n);
    profiles.set(id, p);

    // Only index papers into inverted lookup tables because paperLinks returns papers only.
    if (!paper) continue;
    const baseCourses = new Set<string>();
    for (const c of p.courses) {
      const base = stripLevel(c);
      baseCourses.add(base);
      const parent = COURSE_PARENT[base];
      if (parent) baseCourses.add(parent);
    }
    for (const c of baseCourses) {
      for (const u of p.units) pushMap(byCourseUnit, c + "\0" + u, id);
      for (const ch of p.chapters) pushMap(byCourseChapter, c + "\0" + ch, id);
    }
    for (const t of p.topics) pushMap(byTopic, t, id);
    for (const tok of p.titleTokens) pushMap(byTitleToken, tok, id);
  }

  for (const e of s.edges) {
    const a = profiles.get(e.from);
    const b = profiles.get(e.to);
    if (!a || !b || e.from === e.to) continue;

    let listA = edgesByNode.get(e.from);
    if (!listA) { listA = []; edgesByNode.set(e.from, listA); }
    listA.push({ other: e.to, label: e.label, dir: "out" });

    let listB = edgesByNode.get(e.to);
    if (!listB) { listB = []; edgesByNode.set(e.to, listB); }
    listB.push({ other: e.from, label: e.label, dir: "in" });

    if (e.label === "for-assignment" || e.label === "attached-to" || e.label === "about") {
      if (a.paper && b.assignment) {
        let ap = assignmentPapers.get(b.id);
        if (!ap) { ap = []; assignmentPapers.set(b.id, ap); }
        ap.push({ id: a.id, label: e.label });
        let pa = paperAssignments.get(a.id);
        if (!pa) { pa = []; paperAssignments.set(a.id, pa); }
        pa.push({ id: b.id, label: e.label });
      } else if (b.paper && a.assignment) {
        let ap = assignmentPapers.get(a.id);
        if (!ap) { ap = []; assignmentPapers.set(a.id, ap); }
        ap.push({ id: b.id, label: e.label });
        let pa = paperAssignments.get(b.id);
        if (!pa) { pa = []; paperAssignments.set(b.id, pa); }
        pa.push({ id: a.id, label: e.label });
      }
    }
  }

  const idx: LinkIndex = {
    nodeCount: s.nodes.size,
    edgeCount: s.edges.length,
    profiles,
    edgesByNode,
    assignmentPapers,
    paperAssignments,
    byCourseUnit,
    byCourseChapter,
    byTopic,
    byTitleToken,
  };
  indexCache.set(s, idx);
  return idx;
}

function getMaterialsReverse(associations: Associations): Map<string, { assignmentId: string; suggested: boolean; why: string }[]> {
  const cached = materialsReverseCache.get(associations);
  if (cached) return cached;
  const rev = new Map<string, { assignmentId: string; suggested: boolean; why: string }[]>();
  for (const [assignmentId, list] of associations.materials) {
    for (const m of list) {
      let arr = rev.get(m.id);
      if (!arr) { arr = []; rev.set(m.id, arr); }
      arr.push({ assignmentId, suggested: m.suggested, why: m.why });
    }
  }
  materialsReverseCache.set(associations, rev);
  return rev;
}

type Signal = {
  score: number;
  why: string;
  confirmed: boolean;
  kind: "packet" | "edge" | "assignment" | "unit" | "topic" | "title" | "related" | "batch";
};

function addSignal(map: Map<string, Signal[]>, target: string, sig: Signal): void {
  let list = map.get(target);
  if (!list) {
    list = [];
    map.set(target, list);
  }
  list.push(sig);
}

function edgeSignal(label: string, srcIsAssignment: boolean): { score: number; why: string } {
  switch (label) {
    case "page-of":
      return { score: 96, why: "Linked page of the same sheet" };
    case "attached-to":
      return {
        score: srcIsAssignment ? 95 : 93,
        why: srcIsAssignment ? "Attached to this assignment" : "Attached together",
      };
    case "for-assignment":
      return {
        score: srcIsAssignment ? 94 : 92,
        why: srcIsAssignment ? "Linked to this assignment" : "Linked to the same assignment",
      };
    case "used-together":
      return { score: 90, why: "Used together" };
    case "about":
      return { score: 85, why: "Explicitly linked" };
    default:
      return { score: 84, why: `Explicitly linked (${label})` };
  }
}

function formatRelatedWhy(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || GENERIC_RELATED_RE.test(trimmed)) return "";
  const parts = trimmed.split(/\s*;\s*/).filter((p) => p && !GENERIC_RELATED_RE.test(p));
  if (!parts.length) return "";
  const formatted = parts.map((p) => {
    if (p.startsWith("shared ")) return "Shared content: " + p.slice(7);
    if (p.startsWith("matching name (")) return "Same teacher " + p.slice(14);
    if (p.startsWith("same sender (")) return "Same sender " + p.slice(12);
    return p.charAt(0).toUpperCase() + p.slice(1);
  });
  return formatted.slice(0, 2).join("; ");
}

function isBatchMixed(batchIds: string[], profiles: Map<string, NodeProfile>): boolean {
  const seen = new Set<string>();
  const known: Set<string>[] = [];
  const limit = Math.min(batchIds.length, 80);
  for (let i = 0; i < limit; i++) {
    const p = profiles.get(batchIds[i]);
    if (!p || !p.paper || !p.courses.size) continue;
    const sig = [...p.courses].sort().join("\0");
    if (seen.has(sig)) continue;
    for (const prev of known) {
      if (compareCourses(prev, p.courses) === "conflict") return true;
    }
    seen.add(sig);
    known.push(p.courses);
  }
  return false;
}

/**
 * Pure paper relationship finder.
 * Given a paper or assignment id, returns related papers only, sorted descending by score (0..100),
 * with concrete plain-language evidence and `suggested: false` only for confirmed relationships.
 */
export function paperLinks(s: State, id: string, associations?: Associations): PaperLink[] {
  if (!id || !s.nodes.has(id)) return [];
  const ix = getIndex(s);
  const src = ix.profiles.get(id);
  if (!src || (!src.paper && !src.assignment)) return [];

  const signals = new Map<string, Signal[]>();
  const packetMembers = new Set<string>();

  // 1. Packet membership (papers only)
  if (src.paper) {
    const pkt = packetFor(s, id);
    if (pkt.length > 1) {
      const myPos = pkt.indexOf(id);
      const srcExplicit = s.fields.get(id)?.get(FIELD_EXPLICIT) === "1";
      for (let i = 0; i < pkt.length; i++) {
        const other = pkt[i];
        if (other === id) continue;
        const op = ix.profiles.get(other);
        if (!op || !op.paper) continue;
        const explicit = srcExplicit || s.fields.get(other)?.get(FIELD_EXPLICIT) === "1";
        if (!explicit && isDismissed(s, id, other)) continue;
        packetMembers.add(other);
        const pageNum = i + 1;
        const total = pkt.length;
        const diff = i - myPos;
        let why: string;
        if (explicit) {
          if (diff === 1) why = `Next page in packet (page ${pageNum} of ${total})`;
          else if (diff === -1) why = `Previous page in packet (page ${pageNum} of ${total})`;
          else why = `Same packet (page ${pageNum} of ${total})`;
        } else {
          if (diff === 1) why = `Likely next page in packet (page ${pageNum} of ${total})`;
          else if (diff === -1) why = `Likely previous page in packet (page ${pageNum} of ${total})`;
          else why = `Likely same packet (page ${pageNum} of ${total})`;
        }
        const adjacent = Math.abs(diff) === 1;
        addSignal(signals, other, {
          score: explicit ? (adjacent ? 97 : 95) : (adjacent ? 89 : 86),
          why,
          confirmed: explicit,
          kind: "packet",
        });
      }
    }
  }

  // 2. Direct explicit edges
  for (const ref of ix.edgesByNode.get(id) ?? []) {
    const op = ix.profiles.get(ref.other);
    if (!op || !op.paper) continue;
    const { score, why } = edgeSignal(ref.label, src.assignment);
    addSignal(signals, ref.other, {
      score,
      why,
      confirmed: true,
      kind: "edge",
    });
  }

  // 3. Same assignment relationships
  if (src.assignment) {
    // Suggested/confirmed materials from associations
    for (const m of associations?.materials.get(id) ?? []) {
      const op = ix.profiles.get(m.id);
      if (!op || !op.paper) continue;
      if (m.suggested && isDismissed(s, id, m.id)) continue;
      const isClassroomLink = /classroom assignment link/i.test(m.why);
      addSignal(signals, m.id, {
        score: m.suggested ? (isClassroomLink ? 84 : 76) : 93,
        why: m.suggested ? m.why : (m.why === "Attachment" ? "Attached to this assignment" : "Linked to this assignment"),
        confirmed: !m.suggested,
        kind: "assignment",
      });
    }
  } else if (src.paper) {
    // Confirmed assignments connected to this paper
    const seenAssignmentPeer = new Set<string>();
    for (const pa of ix.paperAssignments.get(id) ?? []) {
      const aProfile = ix.profiles.get(pa.id);
      const aTitle = aProfile?.title || "the same assignment";
      // Other confirmed papers on this assignment
      for (const peer of ix.assignmentPapers.get(pa.id) ?? []) {
        if (peer.id === id) continue;
        seenAssignmentPeer.add(peer.id);
        addSignal(signals, peer.id, {
          score: 88,
          why: `Both linked to "${aTitle}"`,
          confirmed: true,
          kind: "assignment",
        });
      }
      // Suggested papers on this assignment from associations
      for (const m of associations?.materials.get(pa.id) ?? []) {
        if (m.id === id || seenAssignmentPeer.has(m.id)) continue;
        const op = ix.profiles.get(m.id);
        if (!op || !op.paper || isDismissed(s, id, m.id)) continue;
        addSignal(signals, m.id, {
          score: 72,
          why: `Likely for the same assignment ("${aTitle}")`,
          confirmed: false,
          kind: "assignment",
        });
      }
    }
    // If this paper is a suggested material for an assignment in associations
    if (associations) {
      const rev = getMaterialsReverse(associations).get(id) ?? [];
      for (const entry of rev) {
        if (!entry.suggested) continue;
        const aProfile = ix.profiles.get(entry.assignmentId);
        const aTitle = aProfile?.title || "the same assignment";
        for (const m of associations.materials.get(entry.assignmentId) ?? []) {
          if (m.id === id || seenAssignmentPeer.has(m.id)) continue;
          const op = ix.profiles.get(m.id);
          if (!op || !op.paper || isDismissed(s, id, m.id)) continue;
          addSignal(signals, m.id, {
            score: 70,
            why: `Likely for the same assignment ("${aTitle}")`,
            confirmed: false,
            kind: "assignment",
          });
        }
      }
    }
  }

  // 4. Upload/scan batch provenance (mixed batches are weak, never confirmed)
  if (src.paper) {
    const batch = batchFor(s, id);
    if (batch.length > 1) {
      const myPos = batch.indexOf(id);
      const mixed = isBatchMixed(batch, ix.profiles);
      const start = Math.max(0, myPos - 25);
      const end = Math.min(batch.length, myPos + 26);
      for (let i = start; i < end; i++) {
        const other = batch[i];
        if (other === id || packetMembers.has(other)) continue;
        const op = ix.profiles.get(other);
        if (!op || !op.paper || isDismissed(s, id, other)) continue;
        const adjacent = Math.abs(i - myPos) === 1;
        const rel = compareCourses(src.courses, op.courses);
        let score: number;
        let why: string;
        if (rel === "conflict") {
          score = adjacent ? 16 : 12;
          why = "Scanned in the same mixed batch (different class)";
        } else if (mixed) {
          if (rel === "same") {
            score = adjacent ? 40 : 32;
            why = adjacent ? "Scanned right next to this sheet in the same batch" : "Scanned in the same batch";
          } else {
            score = adjacent ? 22 : 16;
            why = "Scanned in the same mixed batch";
          }
        } else {
          if (rel === "same") {
            score = adjacent ? 54 : 44;
            why = adjacent ? "Scanned right next to this sheet" : "Scanned in the same batch";
          } else {
            score = adjacent ? 46 : 36;
            why = adjacent ? "Scanned right next to this sheet" : "Scanned in the same batch";
          }
        }
        addSignal(signals, other, {
          score,
          why,
          confirmed: false,
          kind: "batch",
        });
      }
    }
  }

  // 5. Gather bounded content-similarity candidates via inverted indexes
  const candidates = new Set<string>();
  const collect = (list: string[] | undefined) => {
    if (!list || list.length > MAX_POSTING) return;
    for (let i = 0; i < list.length && candidates.size < MAX_CANDIDATES; i++) {
      if (list[i] !== id) candidates.add(list[i]);
    }
  };

  const srcBaseCourses = new Set<string>();
  for (const c of src.courses) {
    const base = stripLevel(c);
    srcBaseCourses.add(base);
    const parent = COURSE_PARENT[base];
    if (parent) srcBaseCourses.add(parent);
  }
  for (const c of srcBaseCourses) {
    for (const u of src.units) collect(ix.byCourseUnit.get(c + "\0" + u));
    for (const ch of src.chapters) collect(ix.byCourseChapter.get(c + "\0" + ch));
  }
  for (const t of src.topics) collect(ix.byTopic.get(t));
  for (const tok of src.titleTokens) collect(ix.byTitleToken.get(tok));

  // Evaluate content candidates (unit/chapter within class, specific topics, specific title terms)
  for (const oid of candidates) {
    const op = ix.profiles.get(oid);
    if (!op || !op.paper || isDismissed(s, id, oid)) continue;
    const courseRel = compareCourses(src.courses, op.courses);
    if (courseRel === "conflict") continue;

    const courseName = courseRel === "same" ? sharedCourseName(src.courses, op.courses) : "";

    // Unit & chapter (strictly within same class)
    if (courseRel === "same") {
      const sharedUnits = [...src.units].filter((u) => op.units.has(u));
      const sharedChapters = [...src.chapters].filter((ch) => op.chapters.has(ch));
      if (sharedUnits.length && sharedChapters.length) {
        addSignal(signals, oid, {
          score: 74,
          why: `Same ${courseName} unit and chapter (Unit ${sharedUnits[0]}, Chapter ${sharedChapters[0]})`,
          confirmed: false,
          kind: "unit",
        });
      } else if (sharedUnits.length) {
        addSignal(signals, oid, {
          score: 63,
          why: `Same ${courseName} unit (Unit ${sharedUnits[0]})`,
          confirmed: false,
          kind: "unit",
        });
      } else if (sharedChapters.length) {
        addSignal(signals, oid, {
          score: 61,
          why: `Same ${courseName} chapter (Chapter ${sharedChapters[0]})`,
          confirmed: false,
          kind: "unit",
        });
      }
    }

    // Specific topics
    const sharedTopics = [...src.topics].filter((t) => op.topics.has(t));
    if (sharedTopics.length) {
      const labels = sharedTopics.slice(0, 2).map(prettyTopic).join(", ");
      if (courseRel === "same") {
        addSignal(signals, oid, {
          score: sharedTopics.length >= 2 ? 70 : 59,
          why: sharedTopics.length >= 2
            ? `Same ${courseName} topics: ${labels}`
            : `Same ${courseName} topic: ${labels}`,
          confirmed: false,
          kind: "topic",
        });
      } else {
        addSignal(signals, oid, {
          score: sharedTopics.length >= 2 ? 60 : 51,
          why: sharedTopics.length >= 2
            ? `Shared topics: ${labels}`
            : `Shared topic: ${labels}`,
          confirmed: false,
          kind: "topic",
        });
      }
    }

    // Specific title / description terms (skip generic noise)
    const sharedTitle = [...src.titleTokens].filter((tok) => op.titleTokens.has(tok));
    if (sharedTitle.length) {
      const rare = sharedTitle.filter((tok) => (ix.byTitleToken.get(tok)?.length ?? 0) <= 10);
      if (courseRel === "same" && sharedTitle.length >= 2) {
        addSignal(signals, oid, {
          score: 66,
          why: `Similar ${courseName} title (${sharedTitle.slice(0, 3).join(", ")})`,
          confirmed: false,
          kind: "title",
        });
      } else if (courseRel === "same" && rare.length >= 1 && rare[0].length >= 5) {
        addSignal(signals, oid, {
          score: 50,
          why: `Shared ${courseName} title term (${rare[0]})`,
          confirmed: false,
          kind: "title",
        });
      } else if (courseRel !== "same" && rare.length >= 2) {
        addSignal(signals, oid, {
          score: 54,
          why: `Similar title (${rare.slice(0, 3).join(", ")})`,
          confirmed: false,
          kind: "title",
        });
      }
    }
  }

  // 6. Related association matches (from kernel/sort.ts related())
  for (const m of associations?.matches.get(id) ?? []) {
    if (m.id === id || m.score < 35) continue;
    const op = ix.profiles.get(m.id);
    if (!op || !op.paper || isDismissed(s, id, m.id)) continue;
    if (compareCourses(src.courses, op.courses) === "conflict") continue;
    const why = formatRelatedWhy(m.why);
    if (!why) continue;
    addSignal(signals, m.id, {
      score: Math.min(68, Math.max(36, Math.round(m.score * 0.72))),
      why,
      confirmed: false,
      kind: "related",
    });
  }

  // 7. Combine signals per candidate paper
  const results: PaperLink[] = [];
  for (const [oid, list] of signals) {
    const op = ix.profiles.get(oid);
    if (!op || !op.paper) continue;

    // Sort candidate's own signals: confirmed first, then highest score
    list.sort((a, b) => Number(b.confirmed) - Number(a.confirmed) || b.score - a.score);
    const confirmed = list.some((sig) => sig.confirmed);
    const best = list[0];

    // Deduplicate signal kinds and compute diminishing bonus for corroborating evidence
    const usedKinds = new Set<Signal["kind"]>([best.kind]);
    const reasons = [best.why];
    let bonus = 0;
    for (let i = 1; i < list.length; i++) {
      const sig = list[i];
      if (usedKinds.has(sig.kind)) continue;
      // Don't tack generic batch text onto a packet or strong confirmed edge
      if (sig.kind === "batch" && (usedKinds.has("packet") || confirmed)) continue;
      usedKinds.add(sig.kind);
      bonus += Math.round(sig.score * 0.14);
      if (reasons.length < 2 && sig.score >= 45) reasons.push(sig.why);
    }

    // Small same-day corroboration when already strongly matched within class
    if (
      !confirmed &&
      best.score >= 50 &&
      src.date !== null &&
      op.date !== null &&
      Math.abs(src.date - op.date) < DAY_MS &&
      compareCourses(src.courses, op.courses) === "same"
    ) {
      bonus += 4;
    }

    // Cap inferred scores below confirmed edges/packets so confirmed always outranks inferred
    const cap = confirmed ? 100 : (best.kind === "packet" ? 91 : 84);
    const score = Math.max(0, Math.min(cap, best.score + Math.min(12, bonus)));

    results.push({
      id: oid,
      why: reasons.join("; "),
      score,
      suggested: !confirmed,
    });
  }

  results.sort((a, b) =>
    b.score - a.score ||
    Number(a.suggested) - Number(b.suggested) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );

  return results.slice(0, MAX_RESULTS);
}

/**
 * Emits an idempotent 'used-together' link op when the user explicitly chooses
 * a related sheet. Uses existing log link events and never modifies filing tags.
 */
export function coUseOps(s: State, a: string, b: string): Op[] {
  if (!a || !b || a === b) return [];
  const na = s.nodes.get(a);
  const nb = s.nodes.get(b);
  if (!na || !nb) return [];
  const validA = isPaper(na) || na.kind === "assignment";
  const validB = isPaper(nb) || nb.kind === "assignment";
  if (!validA || !validB || (!isPaper(na) && !isPaper(nb))) return [];

  const [from, to] = a < b ? [a, b] : [b, a];
  for (const e of s.edges) {
    if (
      e.label === "used-together" &&
      ((e.from === from && e.to === to) || (e.from === to && e.to === from))
    ) {
      return [];
    }
  }
  return [{ op: "link", from, label: "used-together", to }];
}
