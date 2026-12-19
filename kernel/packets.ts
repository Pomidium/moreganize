// Pure TypeScript packet grouping and reversible boundary learning over kernel/log.ts.
// Keeps every page as its own independent node (preserving ids, ink, and positions)
// and stores virtual ordered packet membership, upload provenance, and learned
// boundary preferences in reversible last-writer-wins fields.

import { aboutOf, titleOf } from "./find.ts";
import type { Node, Op, State } from "./log.ts";
import { documentHeadingCourses, explicitCourses, lessonTerms, teacherKey } from "./meaning.ts";

const FIELD_PACKET = "packet";
const FIELD_EXPLICIT = "packetExplicit";
const FIELD_BATCH = "packetBatch";
const FIELD_RULE = "packetRule";

const JOIN_THRESHOLD = 1.8;
const MAX_LEARNED_SHIFT = 2.6;
const MIN_RULE_SIMILARITY = 0.45;

const EXCLUDED_KINDS = new Set([
  "board",
  "notebook",
  "widget",
  "extension",
  "template",
  "sticker",
  "view",
  "preference",
  "email",
  "assignment",
  "note",
  "fact",
]);

const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|heic|heif|bmp|tiff?)$/i;
const PDF_EXT_RE = /\.pdf$/i;

const GENERIC_STEM_RE =
  /^(?:img|dsc|dscn|dscf|pxl|mvimg|photo|scan|scanned|image|pic|picture|screenshot|screen[\s_-]*shot|capture|doc|document|file|page|sheet|cam|dcim|untitled|download|attachment|whatsapp[\s_-]*image|signal|heic|jpg|png)?[\s_-]*(?:\d{1,8}[\s_-]*)*$/i;

const GENERIC_TITLE_RE =
  /^(?:scan|photo|image|img|screenshot|untitled|page|sheet|document)\b[\s\d:/._-]*$/i;

const BOILERPLATE_LINE_RE =
  /^\s*(?:name|date|period|block|hour|score|grade|total|points|teacher|instructor|student|id|seat)\s*[:_\-]/i;

const STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "your", "have", "are", "was",
  "were", "will", "would", "could", "should", "into", "onto", "upon", "about", "after",
  "before", "under", "over", "then", "than", "when", "where", "which", "while", "what",
  "each", "every", "some", "many", "more", "most", "other", "such", "only", "also",
  "very", "just", "been", "being", "does", "done", "doing", "make", "made", "take",
  "using", "used", "show", "work", "find", "solve", "write", "read", "answer", "below",
  "above", "following", "complete", "explain", "describe", "page", "name", "date",
  "period", "class", "score", "points", "total", "true", "false", "circle", "check",
]);

const GENERIC_HEADER_WORDS = new Set([
  "section", "part", "exam", "examination", "test", "quiz", "practice", "review",
  "multiple", "choice", "free", "response", "question", "questions", "problem", "problems",
  "directions", "instructions", "booklet", "sheet", "form", "answer", "answers",
  "continue", "continued", "next", "turn", "stop", "end", "time", "minutes", "hour",
  "hours", "calculator", "permitted", "required", "allowed", "write", "work", "space",
  "provided", "page", "pages", "name", "date", "period", "score", "grade", "total",
]);

const EXPLICIT_CONT_RE =
  /(?:\(\s*(?:continued|cont\.?|cont'd)\s*\)|^\s*[-–—*]?\s*(?:continued|cont\.?|cont'd)\s*[-–—*]?\s*$|\bcontinued\s+from\b)/i;

const GENERIC_PAGE_TURN_RE =
  /\b(?:go\s+(?:on\s+)?to\s+(?:the\s+)?next\s+page|continu(?:e|ed)\s+(?:on\s+to|on|to)\s+(?:the\s+)?next\s+page|turn\s+(?:over|the\s+page|to\s+(?:the\s+)?next\s+page)|see\s+reverse|p\.?t\.?o\.?)\b/i;

const COURSE_PARENT: Record<string, string> = {
  "course/biology": "course/science",
  "course/chemistry": "course/science",
  "course/physics": "course/science",
  "course/environmental-science": "course/science",
  "course/earth-science": "course/science",
  "course/astronomy": "course/science",
  "course/anatomy": "course/science",
  "course/computer-science": "course/science",
  "course/health": "course/science",
  "course/algebra": "course/math",
  "course/algebra-1": "course/algebra",
  "course/algebra-2": "course/algebra",
  "course/precalculus": "course/math",
  "course/calculus": "course/math",
  "course/geometry": "course/math",
  "course/trigonometry": "course/math",
  "course/statistics": "course/math",
  "course/us-history": "course/history",
  "course/world-history": "course/history",
  "course/european-history": "course/history",
  "course/art-history": "course/history",
  "course/history": "course/social-studies",
  "course/government": "course/social-studies",
  "course/economics": "course/social-studies",
  "course/geography": "course/social-studies",
  "course/political-science": "course/social-studies",
  "course/sociology": "course/social-studies",
  "course/psychology": "course/social-studies",
};

const TOPIC_TO_DISCIPLINE: Record<string, string> = {
  "photosynthesis": "biology",
  "cellular-respiration": "biology",
  "cell-division": "biology",
  "cell-structure": "biology",
  "genetics": "biology",
  "enzymes-proteins": "biology",
  "evolution-ecology": "biology",
  "anatomy-physiology": "biology",
  "atomic-structure": "chemistry",
  "chemical-bonding": "chemistry",
  "stoichiometry": "chemistry",
  "acids-bases": "chemistry",
  "thermochemistry": "chemistry",
  "gas-laws": "chemistry",
  "organic-chem": "chemistry",
  "redox": "chemistry",
  "kinematics": "physics",
  "dynamics": "physics",
  "energy-momentum": "physics",
  "waves-optics": "physics",
  "electricity-magnetism": "physics",
  "modern-physics": "physics",
  "quadratics": "math",
  "polynomials": "math",
  "linear-algebra": "math",
  "functions": "math",
  "geometry": "math",
  "trigonometry": "math",
  "calculus": "math",
  "statistics-prob": "math",
  "us-founding": "history-civics",
  "us-civil-war": "history-civics",
  "us-modern": "history-civics",
  "world-history": "history-civics",
  "government-civics": "history-civics",
  "economics": "economics",
  "literary-analysis": "english",
  "writing-essay": "english",
  "literature-works": "english",
  "programming": "computer-science",
  "language-grammar": "language",
  "psychology": "psychology",
};

const COURSE_TO_DISCIPLINE: Record<string, string> = {
  "course/biology": "biology",
  "course/anatomy": "biology",
  "course/chemistry": "chemistry",
  "course/physics": "physics",
  "course/math": "math",
  "course/algebra": "math",
  "course/algebra-1": "math",
  "course/algebra-2": "math",
  "course/precalculus": "math",
  "course/calculus": "math",
  "course/geometry": "math",
  "course/trigonometry": "math",
  "course/statistics": "math",
  "course/history": "history-civics",
  "course/us-history": "history-civics",
  "course/world-history": "history-civics",
  "course/european-history": "history-civics",
  "course/government": "history-civics",
  "course/political-science": "history-civics",
  "course/economics": "economics",
  "course/english": "english",
  "course/computer-science": "computer-science",
  "course/spanish": "language",
  "course/french": "language",
  "course/german": "language",
  "course/latin": "language",
  "course/chinese": "language",
  "course/japanese": "language",
  "course/psychology": "psychology",
};

const MATH_NOTATION_RE = /\b(?:d[xyf]\/d[xt]|lim\b|f'\(|g'\(|[a-z]\([xt]\)\s*=)|\u222b/i;

// ---- Eligibility & safe field parsing ----

function isEligiblePage(node: Node | undefined): node is Node {
  if (!node) return false;
  if (EXCLUDED_KINDS.has(node.kind)) return false;
  const type = (node.meta.type ?? "").toLowerCase();
  const name = node.meta.name ?? "";
  if (type === "application/pdf" || PDF_EXT_RE.test(name)) return false;
  if (node.kind === "scan" || node.kind === "image") return true;
  if (node.kind === "file") {
    return /^image\//i.test(type) || IMAGE_EXT_RE.test(name);
  }
  return false;
}

function parseIdList(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item === "string" && item.length > 0 && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
    return out;
  } catch {
    return [];
  }
}

function dedupeIds(ids: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (typeof id === "string" && id.length > 0 && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function fieldOf(state: State, id: string, field: string): string {
  return state.fields.get(id)?.get(field) ?? "";
}

function pushSet(ops: Op[], state: State, node: string, field: string, value: string): void {
  if (fieldOf(state, node, field) !== value) {
    ops.push({ op: "set", node, field, value });
  }
}

// ---- Public read APIs ----

/** Returns the ordered full packet containing `id`, or `[id]` as singleton fallback. */
export function packetFor(state: State, id: string): string[] {
  if (!id) return [];
  const node = state.nodes.get(id);
  if (!node || !isEligiblePage(node)) return [id];
  const encoded=fieldOf(state,id,FIELD_PACKET);
  const raw = parseIdList(encoded);
  if (raw.length <= 1 || !raw.includes(id)) return [id];

  // Reciprocal membership guard: exclude missing nodes, ineligible nodes, and
  // nodes whose own packet field no longer includes `id` (prevents cycles/splits).
  const out: string[] = [];
  for (const member of raw) {
    if (member === id) {
      out.push(member);
      continue;
    }
    const mNode = state.nodes.get(member);
    if (!isEligiblePage(mNode)) continue;
    const other=fieldOf(state,member,FIELD_PACKET);
    if (other===encoded||parseIdList(other).includes(id)) out.push(member);
  }
  return out.length > 1 ? out : [id];
}

/** Returns the ordered upload/scan provenance batch containing `id`, or `[id]` fallback. */
export function batchFor(state: State, id: string): string[] {
  if (!id) return [];
  if (!state.nodes.has(id)) return [id];
  const raw = parseIdList(fieldOf(state, id, FIELD_BATCH));
  if (raw.length <= 1 || !raw.includes(id)) return [id];
  const out = raw.filter((m) => state.nodes.has(m));
  return out.length > 1 && out.includes(id) ? out : [id];
}

// ---- Feature extraction ----

type PageNumberInfo = {
  page: number;
  total?: number;
  source: "of" | "standalone";
};

type FileStemInfo = {
  stem: string;
  tokens: string[];
  index?: number;
  side?: "front" | "back";
};

type PageProfile = {
  id: string;
  kind: string;
  lines: string[];
  turnNumber:number;
  pageNum: PageNumberInfo | null;
  topContinuation: boolean;
  bottomContinuation: boolean;
  bottomPageTurn: boolean;
  firstQuestion: number | null;
  lastQuestion: number | null;
  endsMidSentence: boolean;
  startsLowercase: boolean;
  headerLine: string;
  headerTokens: Set<string>;
  hasClearTitle: boolean;
  unitMarkers: Set<string>;
  partIndex: number | null;
  courses: Set<string>;
  discipline: string | null;
  teacher: string;
  contentTokens: Set<string>;
  fileStem: FileStemInfo | null;
};

function tokenizeWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []);
}

function meaningfulTokens(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of tokenizeWords(text)) {
    if (w.length < 3 || /^\d+$/.test(w) || STOPWORDS.has(w)) continue;
    out.add(w);
  }
  return out;
}

function extractPageNumber(lines: string[]): PageNumberInfo | null {
  // 1. Explicit "Page X of Y" / "Pg. X / Y" anywhere (prefer header/footer lines first).
  const ordered =
    lines.length <= 4
      ? lines
      : [...lines.slice(0, 2), ...lines.slice(-2), ...lines.slice(2, -2)];

  for (const line of ordered) {
    const m = line.match(/\b(?:page|pg\.?|p\.)\s*(\d{1,3})\s*(?:of|\/)\s*(\d{1,3})\b/i);
    if (m) {
      const page = Number(m[1]);
      const total = Number(m[2]);
      if (page >= 1 && total >= 2 && page <= total && total <= 200) {
        return { page, total, source: "of" };
      }
    }
  }

  // 2. Header/footer standalone "X of Y" (not bare "X/Y" which collides with dates like 10/12).
  const edgeLines = lines.length <= 4 ? lines : [...lines.slice(0, 2), ...lines.slice(-2)];
  for (const line of edgeLines) {
    const m = line.match(/^\s*[-–—(\[]?\s*(\d{1,3})\s+of\s+(\d{1,3})\s*[-–—)\]]?\s*$/i);
    if (m) {
      const page = Number(m[1]);
      const total = Number(m[2]);
      if (page >= 1 && total >= 2 && page <= total && total <= 200) {
        return { page, total, source: "of" };
      }
    }
  }

  // 3. Header/footer standalone "Page X" or "- X -".
  for (const line of edgeLines) {
    const m1 = line.match(/^\s*(?:page|pg\.?|p\.)\s*(\d{1,3})\s*$/i);
    if (m1) {
      const page = Number(m1[1]);
      if (page >= 1 && page <= 200) return { page, source: "standalone" };
    }
    const m2 = line.match(/^\s*[-–—]\s*(\d{1,3})\s*[-–—]\s*$/);
    if (m2) {
      const page = Number(m2[1]);
      if (page >= 1 && page <= 200) return { page, source: "standalone" };
    }
  }

  return null;
}

function isPageMarkerLine(line: string): boolean {
  return (
    /^\s*(?:page|pg\.?|p\.)\s*\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?\s*$/i.test(line) ||
    /^\s*[-–—(\[]?\s*\d{1,3}\s+of\s+\d{1,3}\s*[-–—)\]]?\s*$/i.test(line) ||
    /^\s*[-–—]\s*\d{1,3}\s*[-–—]\s*$/.test(line)
  );
}

function isNoiseLine(line: string): boolean {
  if (isPageMarkerLine(line)) return false;
  const letters = (line.match(/[a-z]/gi) ?? []).length;
  if (letters < 2) return true;
  const words = line.match(/[a-z]{2,}/gi) ?? [];
  if (words.length === 0) return true;
  const nonSpace = line.replace(/\s+/g, "").length;
  if (nonSpace >= 6 && letters / nonSpace < 0.3 && words.length <= 1 && !/\d{1,2}\s*[.):]/.test(line)) {
    return true;
  }
  return false;
}

function isProseLine(line: string): boolean {
  if (/[=<>^\\|{}[\]~]|(?:\b[a-z]\s*\(\s*[a-z0-9])/i.test(line)) return false;
  if (/^\s*(?:(?:problem|question|exercise|item|#)\s*)?\d{1,2}\s*[.):]\s+/i.test(line)) return false;
  if (BOILERPLATE_LINE_RE.test(line)) return false;
  const words = line.match(/[a-z]{2,}/gi) ?? [];
  if (words.length < 3) return false;
  const nonSpace = line.replace(/\s+/g, "").length;
  const letters = (line.match(/[a-z]/gi) ?? []).length;
  return nonSpace > 0 && letters / nonSpace >= 0.7;
}

function hasSpecificHeaderToken(tokens: ReadonlySet<string>): boolean {
  for (const t of tokens) {
    if (!GENERIC_HEADER_WORDS.has(t)) return true;
  }
  return false;
}

function isAncestorCourse(parent: string, child: string): boolean {
  let cur = COURSE_PARENT[child];
  while (cur) {
    if (cur === parent) return true;
    cur = COURSE_PARENT[cur];
  }
  return false;
}

function coursesCompatible(
  a: ReadonlySet<string>,
  b: ReadonlySet<string>,
): "same" | "related" | "conflict" {
  if (intersectSets(a, b).size > 0) return "same";
  for (const ca of a) {
    for (const cb of b) {
      if (isAncestorCourse(ca, cb) || isAncestorCourse(cb, ca)) return "related";
    }
  }
  return "conflict";
}

function inferDiscipline(text: string): string | null {
  const byTopic = lessonTerms(text);
  const counts = new Map<string, number>();
  let total = 0;
  for (const [topic, terms] of byTopic) {
    const disc = TOPIC_TO_DISCIPLINE[topic];
    if (!disc) continue;
    counts.set(disc, (counts.get(disc) ?? 0) + terms.size);
    total += terms.size;
  }
  if (MATH_NOTATION_RE.test(text)) {
    counts.set("math", (counts.get("math") ?? 0) + 1);
    total += 1;
  }
  if (total < 2) return null;
  let best = "";
  let bestCount = 0;
  for (const [disc, count] of counts) {
    if (count > bestCount) {
      bestCount = count;
      best = disc;
    }
  }
  if (bestCount >= 2 && bestCount / total >= 0.75) return best;
  return null;
}

function extractQuestionNumbers(lines: string[]): { first: number | null; last: number | null } {
  let first: number | null = null;
  let last: number | null = null;
  for (const line of lines) {
    if (isPageMarkerLine(line)) continue;
    const m = line.match(/^\s*(?:(?:problem|question|exercise|item|#)\s*)?(\d{1,2})\s*[.):]\s+(?=.*[a-z0-9])/i);
    if (!m) continue;
    const rest = line.slice(m[0].length).trim();
    if (rest.length < 3) continue;
    if (!(/[a-z]{2,}/i.test(rest) || (/\d/.test(rest) && /[=+\-*/^]/.test(rest)))) continue;
    if (/^(?:cm|mm|km|mg|kg|ml|hz|s|m|g|l|n|j|w|v|a|mol|deg|rad)\b/i.test(rest) && rest.length < 10) continue;
    const num = Number(m[1]);
    if (num < 1 || num > 99) continue;
    if (first === null) first = num;
    last = num;
  }
  return { first, last };
}

function extractUnitMarkers(text: string): Set<string> {
  const out = new Set<string>();
  const re =
    /\b(unit|chapter|ch\.?|lesson|lab|worksheet|ws|homework|hw|quiz|module|packet|activity|problem\s+set|pset)\s*#?\s*(\d{1,3}[a-z]?)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    let kind = m[1].toLowerCase().replace(/\./g, "").replace(/\s+/g, "-");
    if (kind === "ch") kind = "chapter";
    if (kind === "ws") kind = "worksheet";
    if (kind === "hw") kind = "homework";
    out.add(`${kind}:${m[2].toLowerCase()}`);
  }
  return out;
}

function extractPartIndex(text: string): number | null {
  const mNum = text.match(/\bpart\s+(\d{1,2})\b/i);
  if (mNum) return Number(mNum[1]);
  const mRoman = text.match(/\bpart\s+(i|ii|iii|iv|v)\b/i);
  if (mRoman) {
    const map: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5 };
    return map[mRoman[1].toLowerCase()] ?? null;
  }
  const mAlpha = text.match(/\bpart\s+([a-e])\b/i);
  if (mAlpha) return mAlpha[1].toLowerCase().charCodeAt(0) - 96;
  return null;
}

function parseInformativeFilename(rawName: string): FileStemInfo | null {
  const trimmed = rawName.trim();
  if (!trimmed) return null;
  const base = trimmed.replace(/\.[^.\/\\]+$/, "").trim();
  if (!base || GENERIC_STEM_RE.test(base)) return null;

  // Reject pure dates / timestamps / UUID-like names
  if (/^[\d_\-:.T]+$/.test(base) || /^[0-9a-f]{12,}$/i.test(base)) return null;

  let stem = base;
  let index: number | undefined;
  let side: "front" | "back" | undefined;

  const sideMatch = stem.match(/^(.*?)[\s_-]+(front|back)$/i);
  if (sideMatch && sideMatch[1].trim().length >= 3) {
    stem = sideMatch[1].trim();
    side = sideMatch[2].toLowerCase() as "front" | "back";
  } else {
    const pageMatch = stem.match(/^(.*?)[\s_-]+(?:page|pg|p|part|pt|sheet|s)?[\s_-]*(\d{1,3})$/i);
    if (pageMatch && pageMatch[1].trim().length >= 3) {
      stem = pageMatch[1].trim();
      index = Number(pageMatch[2]);
    }
  }

  if (GENERIC_STEM_RE.test(stem)) return null;
  const tokens = tokenizeWords(stem).filter((w) => w.length >= 2 && !/^\d+$/.test(w));
  if (tokens.length === 0) return null;
  const letters = tokens.join("").replace(/[^a-z]/g, "");
  if (letters.length < 4) return null;

  return { stem: tokens.join("-"), tokens, index, side };
}

function extractHeader(lines: string[], title: string, about: string): {
  headerLine: string;
  headerTokens: Set<string>;
  hasClearTitle: boolean;
} {
  const candidateLines: string[] = [];
  for (const line of lines.slice(0, 6)) {
    if (isPageMarkerLine(line)) continue;
    if (BOILERPLATE_LINE_RE.test(line)) continue;
    if (GENERIC_PAGE_TURN_RE.test(line)) continue;
    // Skip continuation banner as a title
    if (/^\s*\(?\s*(?:continued|cont\.?|cont'd)\b/i.test(line)) continue;
    // If the very first content line is a numbered question (e.g. "5. Solve..."), there is no header
    if (candidateLines.length === 0 && /^\s*(?:(?:problem|question|exercise|#)\s*)?\d{1,2}\s*[.):]\s+/i.test(line)) {
      break;
    }
    // If the first content line starts lowercase, it's prose continuation, not a header
    if (candidateLines.length === 0 && /^[a-z]/.test(line)) {
      break;
    }
    // Header lines are reasonably short
    if (line.length <= 100) {
      candidateLines.push(line);
      if (candidateLines.length >= 1) break;
    } else {
      break;
    }
  }

  let headerLine = candidateLines[0] ?? "";
  // Strip inline "Page X of Y" or "(continued)" from the header
  headerLine = headerLine
    .replace(/\b(?:page|pg\.?|p\.)\s*\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?\b/gi, "")
    .replace(/\(?\b(?:continued|cont\.?|cont'd)\b\)?/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!headerLine) {
    const fallback = (about || title).trim();
    if (fallback && !GENERIC_TITLE_RE.test(fallback)) {
      headerLine = fallback;
    }
  }

  const headerTokens = meaningfulTokens(headerLine);
  const looksTitleLike =
    headerLine.length >= 4 &&
    headerLine.length <= 90 &&
    headerTokens.size >= 2 &&
    hasSpecificHeaderToken(headerTokens) &&
    !/[.!?]$/.test(headerLine);

  return { headerLine, headerTokens, hasClearTitle: looksTitleLike };
}

function buildProfile(state: State, node: Node): PageProfile {
  const title = titleOf(state, node);
  const about = aboutOf(state, node);
  const lines = node.text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const cleanLines = lines.filter((l) => !isNoiseLine(l));

  // A page-turn footer with a printed number can support a sequence,
  // but only with the same course (never assume the next photo belongs).
  const turnNumber=Number(lines.at(-1)?.match(/^([1-9]\d{0,2})\s+go on to the next page\.?$/i)?.[1]);
  const pageNum = extractPageNumber(lines);

  const topLines = (cleanLines.length > 0 ? cleanLines : lines).slice(0, 3);
  const bottomLines = (cleanLines.length > 0 ? cleanLines : lines).slice(-3);
  const topContinuation = topLines.some((l) => EXPLICIT_CONT_RE.test(l));
  const bottomContinuation = bottomLines.some((l) => EXPLICIT_CONT_RE.test(l));
  const bottomPageTurn =
    !bottomContinuation && bottomLines.some((l) => GENERIC_PAGE_TURN_RE.test(l));

  const { first: firstQuestion, last: lastQuestion } = extractQuestionNumbers(lines);

  const nonMarkerLines = cleanLines.filter((l) => !isPageMarkerLine(l));
  const firstContentLine = nonMarkerLines[0] ?? "";
  const lastContentLine = nonMarkerLines[nonMarkerLines.length - 1] ?? "";
  const endsMidSentence =
    lastContentLine.length >= 20 &&
    isProseLine(lastContentLine) &&
    !GENERIC_PAGE_TURN_RE.test(lastContentLine) &&
    !EXPLICIT_CONT_RE.test(lastContentLine) &&
    /[a-z]{2,}[,\-]?$/.test(lastContentLine) &&
    !/[.!?:;]$/.test(lastContentLine);
  const startsLowercase =
    firstContentLine.length >= 15 &&
    isProseLine(firstContentLine) &&
    /^[a-z]{2,}\s+[a-z]{2,}/.test(firstContentLine);

  const { headerLine, headerTokens, hasClearTitle } = extractHeader(
    cleanLines.length > 0 ? cleanLines : lines,
    title,
    about,
  );

  const unitSource = [title, about, ...(cleanLines.length > 0 ? cleanLines : lines).slice(0, 4)].join(" ");
  const unitMarkers = extractUnitMarkers(unitSource);
  const partIndex = extractPartIndex(unitSource);

  const courses = new Set<string>();
  for (const t of state.tags.get(node.id) ?? []) {
    if (t.startsWith("course/")) courses.add(t);
  }
  if (node.meta.course) {
    for (const c of explicitCourses(node.meta.course)) courses.add(c);
  }
  const heading = documentHeadingCourses(node, title);
  let headingAmbiguous = heading.ambiguous;
  for (const c of heading.courses) courses.add(c);
  if (courses.size === 0 && !headingAmbiguous && cleanLines.length > 0) {
    const topHeading = documentHeadingCourses(
      { ...node, text: cleanLines.slice(0, 8).join("\n") },
      title,
    );
    headingAmbiguous = topHeading.ambiguous;
    for (const c of topHeading.courses) courses.add(c);
  }
  if (courses.size === 0 && !headingAmbiguous && cleanLines.length > 8) {
    const footHeading = documentHeadingCourses(
      { ...node, title: "", meta: {}, text: cleanLines.slice(-3).join("\n") },
      "",
    );
    headingAmbiguous = footHeading.ambiguous;
    for (const c of footHeading.courses) courses.add(c);
  }
  if (courses.size === 0 && !headingAmbiguous && about) {
    for (const c of explicitCourses(about)) courses.add(c);
  }

  const disciplineText = [headerLine, about, node.text.slice(0, 2000)].join(" ");
  const inferred = inferDiscipline(disciplineText);
  let discipline: string | null = null;
  if (courses.size > 0) {
    const mapped = new Set<string>();
    for (const c of courses) {
      const d = COURSE_TO_DISCIPLINE[c];
      if (d) mapped.add(d);
    }
    if (mapped.size === 1) {
      discipline = [...mapped][0];
    } else if (mapped.size === 0) {
      discipline = inferred;
    }
  } else {
    discipline = inferred;
  }

  const teacher = teacherKey(node, about);
  const contentTokens = meaningfulTokens([headerLine, about, node.text.slice(0, 2000)].join(" "));
  const fileStem = parseInformativeFilename(node.meta.name ?? "");

  return {
    id: node.id,
    kind: node.kind,
    lines,
    turnNumber,pageNum,
    topContinuation,
    bottomContinuation,
    bottomPageTurn,
    firstQuestion,
    lastQuestion,
    endsMidSentence,
    startsLowercase,
    headerLine,
    headerTokens,
    hasClearTitle,
    unitMarkers,
    partIndex,
    courses,
    discipline,
    teacher,
    contentTokens,
    fileStem,
  };
}

// ---- Set similarity helpers ----

function intersectSets(a: ReadonlySet<string>, b: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const x of small) if (large.has(x)) out.add(x);
  return out;
}

function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let inter = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const x of small) if (large.has(x)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

// ---- Boundary scoring ----

type BoundaryAnalysis = {
  baseScore: number;
  cues: Set<string>;
  context: Set<string>;
  hardSplit: boolean;
};

function analyzeBoundary(a: PageProfile, b: PageProfile): BoundaryAnalysis {
  let score = 0;
  const cues = new Set<string>();
  const context = new Set<string>();
  let hardSplit = false;

  // 1. Explicit page numbering (Page X of Y, standalone Page X)
  if (a.pageNum && b.pageNum) {
    if (a.pageNum.total && a.pageNum.page === a.pageNum.total) {
      score -= 4.5;
      cues.add("cue:page-end");
      hardSplit = true;
    } else if (b.pageNum.page === 1) {
      score -= 4.5;
      cues.add("cue:page-restart");
      hardSplit = true;
    } else if (a.pageNum.total && b.pageNum.total && a.pageNum.total !== b.pageNum.total) {
      score -= 3.5;
      cues.add("cue:page-total-mismatch");
      hardSplit = true;
    } else if (b.pageNum.page === a.pageNum.page + 1) {
      if (a.pageNum.total && b.pageNum.total && a.pageNum.total === b.pageNum.total) {
        score += 4.5;
        cues.add("cue:page-seq");
      } else {
        score += 2.8;
        cues.add("cue:page-num-seq");
      }
    } else if (b.pageNum.page <= a.pageNum.page) {
      score -= 3.5;
      cues.add("cue:page-nonincreasing");
      hardSplit = true;
    }
  } else if (a.pageNum && !b.pageNum) {
    if (a.pageNum.total && a.pageNum.page === a.pageNum.total) {
      score -= 4.5;
      cues.add("cue:page-end");
      hardSplit = true;
    }
  } else if (!a.pageNum && b.pageNum) {
    if (b.pageNum.page === 1) {
      score -= 4.0;
      cues.add("cue:page-restart");
      hardSplit = true;
    } else if (b.pageNum.page === 2 && (a.contentTokens.size >= 2 || a.fileStem !== null)) {
      score += 2.2;
      cues.add("cue:page-2-after-unnumbered");
    }
  }

  // 2. Explicit continuation cues vs generic exam page-turn footers
  if (a.bottomContinuation && b.topContinuation) {
    score += 3.0;
    cues.add("cue:continuation-marker");
  } else if (b.topContinuation) {
    score += 2.6;
    cues.add("cue:continuation-marker");
  } else if (a.bottomContinuation) {
    score += 2.2;
    cues.add("cue:continuation-marker");
  } else if (a.bottomPageTurn) {
    // Generic "GO ON TO THE NEXT PAGE" / "Turn over" is supporting evidence only, never joins alone.
    score += 0.7;
    cues.add("cue:page-turn-footer");
  }

  if (a.partIndex !== null && b.partIndex !== null) {
    if (b.partIndex === a.partIndex + 1) {
      score += 2.4;
      cues.add("cue:part-seq");
    } else if (b.partIndex === 1) {
      score -= 2.2;
      cues.add("cue:part-restart");
    }
  }

  // Numbered problem/question sequence
  if (a.lastQuestion !== null && b.firstQuestion !== null) {
    if (b.firstQuestion === a.lastQuestion + 1) {
      score += 2.8;
      cues.add("cue:numbered-seq");
    } else if (b.firstQuestion === 1 && a.lastQuestion >= 1) {
      score -= 2.0;
      cues.add("cue:numbered-restart");
    }
  }

  // Sentence continuation across page break
  if (a.endsMidSentence && b.startsLowercase) {
    score += 2.0;
    cues.add("cue:sentence-cont");
  }

  // 3. Class / course identity & discipline consistency
  if (a.courses.size > 0 && b.courses.size > 0) {
    const compat = coursesCompatible(a.courses, b.courses);
    if (compat === "same") {
      score += 0.4;
      if(b.turnNumber===a.turnNumber+1){score+=3.4;cues.add("cue:page-num-seq");}
      cues.add("cue:same-class");
      for (const c of intersectSets(a.courses, b.courses)) context.add(`course:${c}`);
    } else if (compat === "related") {
      score += 0.2;
      cues.add("cue:same-class");
    } else {
      score -= 4.0;
      cues.add("cue:diff-class");
      hardSplit = true;
    }
  }

  if (!hardSplit && a.discipline && b.discipline && a.discipline !== b.discipline) {
    score -= 4.0;
    cues.add("cue:diff-subject");
    hardSplit = true;
  }

  if (a.teacher && b.teacher && a.teacher === b.teacher) {
    context.add(`teacher:${a.teacher}`);
  }

  // 4. Shared worksheet headers vs distinct titles
  const sharedHeaderTokens = intersectSets(a.headerTokens, b.headerTokens);
  const headerSim = jaccard(a.headerTokens, b.headerTokens);
  if (a.headerTokens.size >= 2 && b.headerTokens.size >= 2) {
    if (headerSim >= 0.65 && sharedHeaderTokens.size >= 2 && hasSpecificHeaderToken(sharedHeaderTokens)) {
      score += 2.6;
      cues.add("cue:shared-header");
      for (const w of [...sharedHeaderTokens].sort().slice(0, 5)) {
        context.add(`header:${w}`);
      }
    } else if (a.hasClearTitle && b.hasClearTitle && headerSim < 0.2) {
      score -= 2.5;
      cues.add("cue:distinct-title");
    } else if (sharedHeaderTokens.size >= 1) {
      for (const w of [...sharedHeaderTokens].sort().slice(0, 3)) {
        context.add(`header:${w}`);
      }
    }
  }

  // Shared explicit unit / chapter / lab / worksheet markers
  const sharedUnits = intersectSets(a.unitMarkers, b.unitMarkers);
  if (sharedUnits.size > 0) {
    score += 1.6;
    cues.add("cue:shared-unit");
    for (const u of [...sharedUnits].sort().slice(0, 3)) {
      context.add(`unit:${u}`);
    }
  }

  // 5. Informative filenames
  if (a.fileStem && b.fileStem) {
    const stemOverlap = jaccard(new Set(a.fileStem.tokens), new Set(b.fileStem.tokens));
    const sameStem = a.fileStem.stem === b.fileStem.stem || stemOverlap >= 0.75;
    if (sameStem) {
      context.add(`file:${a.fileStem.stem}`);
      if (a.fileStem.side === "front" && b.fileStem.side === "back") {
        score += 3.2;
        cues.add("cue:file-seq");
      } else if (
        a.fileStem.index !== undefined &&
        b.fileStem.index !== undefined
      ) {
        if (b.fileStem.index === a.fileStem.index + 1) {
          score += 3.2;
          cues.add("cue:file-seq");
        } else if (b.fileStem.index === 1 || b.fileStem.index <= a.fileStem.index) {
          score -= 2.5;
          cues.add("cue:file-nonincreasing");
        }
      } else {
        score += 1.0;
        cues.add("cue:file-same-stem");
      }
    } else if (stemOverlap < 0.25) {
      score -= 2.5;
      cues.add("cue:file-diff");
    }
  }

  // 6. Vocabulary overlap (supporting evidence only, never joins alone)
  if (a.contentTokens.size >= 5 && b.contentTokens.size >= 5) {
    const overlap = jaccard(a.contentTokens, b.contentTokens);
    if (overlap >= 0.35) {
      score += 0.6;
      cues.add("cue:high-overlap");
      const sharedWords = [...intersectSets(a.contentTokens, b.contentTokens)].sort().slice(0, 4);
      for (const w of sharedWords) context.add(`vocab:${w}`);
    } else if (a.contentTokens.size >= 8 && b.contentTokens.size >= 8 && overlap < 0.05) {
      score -= 0.5;
      cues.add("cue:low-overlap");
    }
  }

  if (cues.size === 0) {
    cues.add("cue:no-strong-cue");
  }

  return { baseScore: score, cues, context, hardSplit };
}

// ---- Reversible learned boundary rules ----

type LearnedRule = {
  dir: "join" | "split";
  cues: Set<string>;
  context: Set<string>;
};

function serializeRule(dir: "join" | "split", analysis: BoundaryAnalysis): string {
  return JSON.stringify({
    v: 1,
    dir,
    cues: [...analysis.cues].sort(),
    context: [...analysis.context].sort(),
  });
}

function parseRule(raw: string): LearnedRule | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as {
      dir?: unknown;
      cues?: unknown;
      context?: unknown;
    };
    if (parsed.dir !== "join" && parsed.dir !== "split") return null;
    if (!Array.isArray(parsed.cues) || !Array.isArray(parsed.context)) return null;
    const cues = new Set(parsed.cues.filter((x): x is string => typeof x === "string"));
    const context = new Set(parsed.context.filter((x): x is string => typeof x === "string"));
    if (cues.size === 0) return null;
    return { dir: parsed.dir, cues, context };
  } catch {
    return null;
  }
}

function readLearnedRules(state: State): LearnedRule[] {
  const rules: LearnedRule[] = [];
  for (const [nodeId, fields] of state.fields) {
    if (!state.nodes.has(nodeId)) continue;
    const raw = fields.get(FIELD_RULE);
    if (!raw) continue;
    const rule = parseRule(raw);
    if (rule) rules.push(rule);
  }
  return rules;
}

function isSpecificCueSet(cues: ReadonlySet<string>): boolean {
  for (const c of cues) {
    if (c !== "cue:no-strong-cue" && c !== "cue:low-overlap") return true;
  }
  return false;
}

function ruleSimilarity(cand: BoundaryAnalysis, rule: LearnedRule): number {
  // Never generalize a completely featureless correction into global always-join / always-split.
  if (rule.context.size === 0 && !isSpecificCueSet(rule.cues)) return 0;

  const cueSim = jaccard(cand.cues, rule.cues);
  if (cueSim < 0.25) return 0;

  if (cand.context.size > 0 && rule.context.size > 0) {
    const sharedCtx = intersectSets(cand.context, rule.context);
    // Different domains / headers / subjects must not bleed into each other.
    if (sharedCtx.size === 0) return 0;
    const ctxJaccard = jaccard(cand.context, rule.context);
    const ctxOverlap = sharedCtx.size / Math.min(cand.context.size, rule.context.size);
    const ctxSim = 0.5 * ctxJaccard + 0.5 * ctxOverlap;
    return 0.45 * cueSim + 0.55 * ctxSim;
  }

  // If one side lacks domain context, require high structural cue specificity.
  if (cand.context.size === 0 && rule.context.size === 0) {
    return cueSim >= 0.7 ? cueSim * 0.85 : 0;
  }
  return 0;
}

function learnedAdjustment(cand: BoundaryAnalysis, rules: readonly LearnedRule[]): number {
  if (rules.length === 0) return 0;
  let weighted = 0;
  for (const rule of rules) {
    // Hard structural splits (different classes, Page Y of Y, Page 1 restart) are not
    // overridden by learned joins; explicit user correction still wins directly.
    if (cand.hardSplit && rule.dir === "join") continue;
    const sim = ruleSimilarity(cand, rule);
    if (sim < MIN_RULE_SIMILARITY) continue;
    weighted += (rule.dir === "join" ? 1 : -1) * sim;
  }
  if (weighted === 0) return 0;
  return MAX_LEARNED_SHIFT * Math.tanh(weighted * 1.4);
}

// ---- Public write APIs ----

function isProtectedFromInference(state: State, id: string): boolean {
  if (fieldOf(state, id, FIELD_EXPLICIT) === "1") return true;
  return packetFor(state, id).length > 1;
}

function packetConflictsWithPage(
  current: readonly string[],
  profileOf: (id: string) => PageProfile,
  candidate: PageProfile,
): boolean {
  const pktCourses = new Set<string>();
  const pktDisciplines = new Set<string>();
  for (const memberId of current) {
    const p = profileOf(memberId);
    for (const c of p.courses) pktCourses.add(c);
    if (p.discipline) pktDisciplines.add(p.discipline);
  }
  if (pktCourses.size > 0 && candidate.courses.size > 0) {
    if (coursesCompatible(pktCourses, candidate.courses) === "conflict") return true;
  }
  if (pktDisciplines.size === 1 && candidate.discipline) {
    const [pktDisc] = pktDisciplines;
    if (pktDisc !== candidate.discipline) return true;
  }
  return false;
}

/**
 * Infer virtual ordered packets for a newly saved batch of images/scans in input order.
 * Conservative default: unrelated or ambiguous pages stay separate.
 * Protects existing packet membership and explicit user decisions; idempotent on repeat calls.
 */
export function inferPackets(state: State, ids: string[]): Op[] {
  const unique = dedupeIds(ids);
  const eligible = unique.filter((id) => isEligiblePage(state.nodes.get(id)));
  if (eligible.length === 0) return [];

  const ops: Op[] = [];

  // Record upload/scan batch provenance for multi-page batches without overwriting earlier batches.
  if (eligible.length >= 2) {
    const batchJson = JSON.stringify(eligible);
    for (const id of eligible) {
      if (!fieldOf(state, id, FIELD_BATCH)) {
        pushSet(ops, state, id, FIELD_BATCH, batchJson);
      }
    }
  }

  const rules = readLearnedRules(state);
  const profiles = new Map<string, PageProfile>();
  const profileOf = (id: string): PageProfile => {
    let p = profiles.get(id);
    if (!p) {
      p = buildProfile(state, state.nodes.get(id)!);
      profiles.set(id, p);
    }
    return p;
  };

  // Partition eligible ids into runs of unprotected pages; protected nodes act as barriers.
  const packets: string[][] = [];
  let current: string[] = [];

  for (const id of eligible) {
    if (isProtectedFromInference(state, id)) {
      if (current.length > 0) {
        packets.push(current);
        current = [];
      }
      continue;
    }

    if (current.length === 0) {
      current = [id];
      continue;
    }

    const prevId = current[current.length - 1];
    const candProfile = profileOf(id);
    const analysis = analyzeBoundary(profileOf(prevId), candProfile);
    const totalScore = analysis.baseScore + learnedAdjustment(analysis, rules);
    const pktConflict = packetConflictsWithPage(current, profileOf, candProfile);

    if (!analysis.hardSplit && !pktConflict && totalScore >= JOIN_THRESHOLD) {
      current.push(id);
    } else {
      packets.push(current);
      current = [id];
    }
  }
  if (current.length > 0) packets.push(current);

  for (const members of packets) {
    if (members.length < 2) continue;
    const packetJson = JSON.stringify(members);
    for (const member of members) {
      pushSet(ops, state, member, FIELD_PACKET, packetJson);
    }
  }

  return ops;
}

/**
 * Apply an explicit user packet correction.
 * - `join === true`: merges the packets of `>= 2` ordered eligible ids in input order.
 * - `join === false`: splits each selected packet into individual pages.
 * Keeps original nodes, ids, and ink untouched; records reversible boundary learning rules.
 */
export function correctPackets(state: State, ids: string[], join: boolean): Op[] {
  const unique = dedupeIds(ids);
  const valid = unique.filter((id) => isEligiblePage(state.nodes.get(id)));
  if (valid.length === 0) return [];

  const ops: Op[] = [];

  if (join) {
    if (valid.length < 2) return [];

    // Expand each id to its current packet in first-seen order without duplicates.
    const groups: string[][] = [];
    const seen = new Set<string>();
    for (const id of valid) {
      if (seen.has(id)) continue;
      const pkt = packetFor(state, id);
      const group: string[] = [];
      for (const m of pkt) {
        if (!seen.has(m)) {
          seen.add(m);
          group.push(m);
        }
      }
      if (group.length > 0) groups.push(group);
    }

    const merged = groups.flat();
    if (merged.length < 2) return [];

    const packetJson = JSON.stringify(merged);
    for (const m of merged) {
      pushSet(ops, state, m, FIELD_PACKET, packetJson);
      pushSet(ops, state, m, FIELD_EXPLICIT, "1");
    }

    // Teach each newly-joined boundary between distinct source packets.
    for (let i = 0; i < groups.length - 1; i++) {
      const leftId = groups[i][groups[i].length - 1];
      const rightId = groups[i + 1][0];
      const leftNode = state.nodes.get(leftId);
      const rightNode = state.nodes.get(rightId);
      if (!leftNode || !rightNode) continue;
      const analysis = analyzeBoundary(buildProfile(state, leftNode), buildProfile(state, rightNode));
      pushSet(ops, state, leftId, FIELD_RULE, serializeRule("join", analysis));
    }

    return ops;
  }

  // join === false: split each selected packet into individual pages.
  const packetsToSplit: string[][] = [];
  const seen = new Set<string>();
  for (const id of valid) {
    if (seen.has(id)) continue;
    const pkt = packetFor(state, id);
    const group: string[] = [];
    for (const m of pkt) {
      if (!seen.has(m)) {
        seen.add(m);
        group.push(m);
      }
    }
    if (group.length > 0) packetsToSplit.push(group);
  }

  for (const pkt of packetsToSplit) {
    if (pkt.length >= 2) {
      for (let i = 0; i < pkt.length - 1; i++) {
        const leftId = pkt[i];
        const rightId = pkt[i + 1];
        const leftNode = state.nodes.get(leftId);
        const rightNode = state.nodes.get(rightId);
        if (!leftNode || !rightNode) continue;
        const analysis = analyzeBoundary(buildProfile(state, leftNode), buildProfile(state, rightNode));
        pushSet(ops, state, leftId, FIELD_RULE, serializeRule("split", analysis));
      }
    }
    for (const m of pkt) {
      pushSet(ops, state, m, FIELD_PACKET, "");
      pushSet(ops, state, m, FIELD_EXPLICIT, "1");
    }
  }

  return ops;
}
