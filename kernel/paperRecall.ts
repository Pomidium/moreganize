import {paperEvidence,fold,linkEvidence} from './paperEvidence.ts';
// Pure local natural-language paper retrieval over kernel/log.ts.
// No external model, no mutations, O(N) per query.

import { aboutOf, dateOf, day, titleOf, words } from "./find.ts";
import type { Associations } from "./learn.ts";
import { isPaper, paperType } from "./library.ts";
import type { Node, State } from "./log.ts";
import { explicitCourses, COURSE_PARENTS } from "./meaning.ts";
import { packetFor } from "./packets.ts";
import { paperLinks } from "./paperLinks.ts";
import { study } from "./study.ts";

export type RecallContext = {
  board: string;
  now: number;
  anchor?: string;
  previous?: string[];
  associations?: Associations;
};

export type RecallChoice = {
  id: string;
  why: string;
};

export type RecallResult = {
  relatedTo?:string;
  refinement?:boolean;
  choices: RecallChoice[];
  direct: boolean;
  message: string;
};

const DAY_MS = 86_400_000;
const MAX_CHOICES = 24;

// ---- Query classification & guards ----

const EXACT_TAG_RE = /^\s*#[\w/-]+\s*$/;

// Explicit PDF page navigation (not "2-page worksheet" or "two page handout").
const PDF_PAGE_NAV_RE =
  /\b(?:(?:go\s+to|open|jump\s+to|turn\s+to|show)\s+)?(?:page|pg|p)\.?\s*#?\s*\d+\b|\b(?:what|which)\s+page\b|\b(?:in|inside)\s+(?:my|the)\s+(?:pdf|textbook)\b/i;

// Unrelated / unsupported imperative or app commands.
const COMMAND_LEADING_RE =
  /^\s*(?:please\s+)?(?:(?:can|could|would|will)\s+you\s+)?(?:make|create|build|draw|sketch|tag|untag|label|rename|delete|remove|erase|clear|remind|schedule|link|connect|unlink|split|separate|combine|join|merge|group|keep\s+together|organize|reorganize|sort|arrange|move|mark\s+(?:as\s+)?(?:done|undone|complete)|solve|calculate|compute|explain|summarize|summarise|translate|write\s+(?:an?\s+)?(?:essay|paragraph|summary|report)|change\s+(?:the\s+)?(?:theme|color|font)|set\s+(?:a\s+)?reminder)\b/i;

const APP_OPEN_RE =
  /^\s*(?:please\s+)?(?:open|show|launch|go\s+to)\s+(?:the\s+|my\s+)?(?:calculator|settings|due|deadlines?|graph|scan(?:ner)?|home|library|organizer|[\w\s]*\bnotebook)\s*[.!?]*$/i;

const MATH_EXPR_RE = /^\s*(?:what\s+is\s+)?\d+(?:\.\d+)?\s*[+\-*/^x×÷]\s*\d+/i;

const PAPER_NOUN_RE =
  /\b(?:worksheets?|sheets?|handouts?|papers?|scans?|scanned|pdfs?|packets?|photos?|pictures?|pics?|images?|documents?|docs?|files?|pages?|study\s+guides?|formula\s+sheets?|reference\s+sheets?|review\s+sheets?|practice\s+sheets?|lab\s+sheets?|cheat\s+sheets?)\b/i;

// Ordinary classroom language often names a type of material, not a file.
const MATERIAL_RE=/\b(notes?|packet|practice|guide|rubrics?|quiz|permission slip|form|problem set|reference|schedule|outline|draft|charts?|lab|checklist|reading|timeline|diagram|map|review|exercises?|questions?|answer key|data table|flashcards?|homework|assignment|slides?|vocab|prompt|report|test|essay|poster|experiment|project|syllabus|activity|drill|problems?|summary|table|passage|slip|plan|instructions|key|examples?|vocabulary|equations?|formulas?)\b/i;
const POINTING_RE=/\b(?:this|that)\s+(?:unit|packet|lab|quiz|one|assignment|experiment|project|book|presentation)\b|\b(?:after|before|with|for|of|to) (?:it|this|that)\b/i;
const PLURAL_BROWSE_RE =
  /\b(?:all\s+(?:my|the)\s+|every\s+|worksheets|sheets|handouts|papers|scans|pdfs|packets|photos|pictures|images|documents|files)\b/i;

const FORGOTTEN_RE =
  /\b(?:(?:i\s+)?forgot\s+(?:what\s+it(?:'s|\s+is|\s+was)\s+called|the\s+(?:name|title)(?:\s+of\s+it)?|its\s+(?:name|title))|(?:i\s+)?can(?:'t|not)\s+remember\s+(?:what\s+it(?:'s|\s+is|\s+was)\s+called|the\s+(?:name|title))|(?:i\s+)?don(?:'t|not)\s+(?:know|remember)\s+(?:what\s+it(?:'s|\s+is|\s+was)\s+called|the\s+(?:name|title))|whatever\s+it(?:'s|\s+is|\s+was)\s+called|not\s+sure\s+what\s+it(?:'s|\s+is|\s+was)\s+called)\b/i;

const RETRIEVAL_FRAME_RE =
  /\b(?:i\s+(?:need|want|lost|misplaced)|(?:can|could|would)\s+you\s+(?:grab|get|find|show|bring)|do\s+you\s+remember|pull\s+up|bring\s+up|show\s+me|find\s+me|get\s+me|give\s+me|where\s+is|where's|looking\s+for|help\s+me\s+find|do\s+you\s+have|can\s+i\s+(?:see|get|pull\s+up|open|find)|could\s+i\s+(?:see|get|pull\s+up|open)|let\s+me\s+see|retrieve)\b/i;

const MARKUP_POS_RE =
  /\b(?:wrote|circled|starred|scribbled|underlined|noted|marked[\s-]*up|markup|annotated|annotations?|wrote\s+on|written\s+on|drawn\s+on|drew\s+on|scribbled\s+on|highlighted|with\s+(?:my\s+)?(?:writing|notes|ink|markings?)|my\s+ink|filled\s+(?:out|in)|worked\s+on)\b/i;

const MARKUP_NEG_RE = /\b(?:unmarked|blank|clean|no\s+(?:ink|markup|writing))\b/i;

const BOARD_CLUE_RE = /\b(?:on\s+(?:this|the|my)\s+(?:home\s+)?board|on\s+here|pinned|left open|still open)\b/i;

const PRONOUN_ONE_RE = /\b(?:the|that|this|other|older|newer|earlier|latest|first|second|third|fourth|fifth|last|\d+(?:st|nd|rd|th))\s+one\b|\b(?:other|older|newer|earlier|second|third|fourth)\s+one\b/i;

const LINKED_ANCHOR_RE =
  /\b(?:what\s+(?:else\s+)?(?:went|goes|came|comes|was|is)\s+with\s+(?:this|it|that)|(?:sheets?|papers?|pages?|ones?|anything)\s+(?:that\s+)?(?:went|goes|came|comes)\s+with\s+(?:this|it|that)|(?:related|linked|attached|paired)\s+to\s+(?:this|it|that))\b/i;

const LINKED_TARGET_RE =
  /\b(?:(?:the\s+(?:one|sheet|paper|page|handout|worksheet|pdf|scan)\s+(?:that\s+)?|what\s+(?:else\s+)?)?(?:came|went|goes|comes)\s+with|(?:attached|linked|paired)\s+to|(?:the\s+(?:sheet|paper|handout|worksheet)\s+for))\s+(?:the\s+|my\s+)?(.+?)\s*[?!.]*$/i;

// ---- Course shorthand & hierarchy ----

const EXTRA_SHORTHAND: Record<string, string> = {
  phys: "course/physics",
  hist: "course/history",
  eng: "course/english",
  alg: "course/algebra",
  span: "course/spanish",
  fr: "course/french",
  cs: "course/computer-science",
  orgo: "course/chemistry",
  soc: "course/sociology",
  geog: "course/geography",
  lit: "course/english",
  lang: "course/english",
};


const COURSE_WORDS = new Set([
  "chem", "chemistry", "orgo", "bio", "biology", "phys", "physics",
  "math", "mathematics", "alg", "algebra", "geom", "geometry", "trig", "trigonometry",
  "calc", "calculus", "precalc", "stats", "statistics",
  "hist", "history", "apush", "whap", "econ", "economics", "gov", "government", "civics",
  "eng", "english", "ela", "lit", "literature", "lang",
  "span", "spanish", "fr", "french", "german", "latin", "chinese", "mandarin", "japanese",
  "psych", "psychology", "soc", "sociology", "geog", "geography",
  "cs", "compsci", "science", "anatomy", "astronomy", "geology", "apes",
  "ap", "honors", "ib", "music", "art", "drama", "pe", "health", "philosophy",
]);

const STOPWORDS = new Set([
  "a", "an", "the", "this", "that", "these", "those", "my", "our", "your", "its",
  "i", "me", "we", "you", "it", "they", "them",
  "is", "am", "are", "was", "were", "be", "been", "being", "do", "does", "did",
  "have", "has", "had", "can", "could", "would", "will", "should", "may", "might",
  "to", "of", "in", "on", "at", "for", "from", "with", "about", "by", "into", "onto",
  "and", "or", "but", "not", "no", "nope", "nah", "yes", "yeah", "yep",
  "what", "which", "where", "when", "who", "how", "why",
  "pull", "bring", "show", "find", "get", "give", "open", "see", "look", "looking",
  "retrieve", "grab", "fetch", "need", "want", "help", "let", "up", "out", "here", "there",
  "sheet", "sheets", "worksheet", "worksheets", "handout", "handouts", "paper", "papers",
  "scan", "scans", "scanned", "pdf", "pdfs", "packet", "packets", "photo", "photos",
  "picture", "pictures", "pic", "pics", "image", "images", "document", "documents",
  "doc", "docs", "file", "files", "page", "pages", "one", "ones", "thing", "things", "stuff",
  "um", "umm", "uh", "uhh", "uhhh", "er", "err", "hmm", "like", "know", "mean",
  "basically", "actually", "honestly", "please", "hey", "hi", "okay", "ok", "so",
  "well", "just", "kinda", "sorta", "kind", "sort", "maybe", "probably", "really",
  "again", "before", "picked", "chose", "something", "somewhere", "anyway", "thingy", "right", "dunno", "wasn", "dont", "doing", "whatever", "grab", "lost", "think", "forgot", "remember", "called", "name", "title", "sure", "whatever",
  "other", "different", "another", "else", "more", "some", "any", "all", "every",
  "older", "oldest", "newer", "newest", "earlier", "earliest", "recent", "recently",
  "latest", "last", "past", "ago", "today", "yesterday", "week", "weeks", "month", "months",
  "day", "days", "morning", "afternoon", "tonight", "couple", "few",
  "marked", "markup", "annotated", "annotation", "wrote", "written", "drawn", "drew",
  "pinned", "home", "circled", "noted", "starred", "underlined", "scribbled", "highlighted", "ink", "markings", "unmarked", "blank", "clean",
  "came", "went", "goes", "comes", "related", "linked", "attached", "paired",
  "first", "second", "third", "fourth", "fifth", "sixth", "board",
  "uploaded", "added", "imported", "saved",
]);

// The search tokenizer singularizes trailing s, including "this" and "physics".
for(const set of [STOPWORDS,COURSE_WORDS])for(const token of words([...set].join(' ')))set.add(token);
const COMMON=new Set(words('review notes practice reading activity lesson quiz problem questions report lab exam test work exercise assignment study chapter packet document handout sheet worksheet unit guide class homework lecture'));
const WORD_NUMS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, couple: 2, three: 3, few: 3, four: 4,
  five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

const ORDINALS: Record<string, number> = {
  first: 1, "1st": 1,
  second: 2, "2nd": 2,
  third: 3, "3rd": 3,
  fourth: 4, "4th": 4,
  fifth: 5, "5th": 5,
  sixth: 6, "6th": 6,
  seventh: 7, "7th": 7,
  eighth: 8, "8th": 8,
  ninth: 9, "9th": 9,
  tenth: 10, "10th": 10,
};

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];
const SHORT_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// ---- Normalization helpers ----

function normalizeQuery(raw: string): string {
  return raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\b(?:i dunno|i don['’]?t know|i can['’]?t remember|i forgot) (?:what (?:it['’]?s|it was|it is) (?:called|named)|the title|the name)\b/gi,"forgot the title")
    .replace(/\s+/g, " ")
    .trim();
}

function dedupeRepetitions(s: string): string {
  // Collapse immediate repeated words ("the the chem chem sheet" -> "the chem sheet")
  return s.replace(/\b([a-z0-9]+)(?:\s+\1)+\b/gi, "$1");
}

function extractCourses(text: string): string[] {
  const found = new Set<string>(explicitCourses(text));
  const tokens = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (Object.hasOwn(EXTRA_SHORTHAND,t)) {
      // Respect simple negation like "not bio" / "not phys"
      const prev = tokens[i - 1];
      if (prev !== "not" && prev !== "no") found.add(EXTRA_SHORTHAND[t]);
    }
  }
  return [...found];
}

function courseMatches(paperCourse: string, queryCourse: string): boolean {
  if (paperCourse === queryCourse) return true;
  // Query "course/math" matches paper "course/algebra-2" via parent chain.
  let cur: string | undefined = paperCourse;
  while (cur) {
    if (cur === queryCourse) return true;
    cur = COURSE_PARENTS[cur];
  }
  return false;
}

function niceCourse(tag: string): string {
  const name = tag.replace(/^course\//, "").replace(/-/g, " ");
  return name.replace(/\b\w/g, (c) => c.toUpperCase());
}

// ---- Time parsing ----

type TimeHint =
  | { kind: "targetDay"; targetMs: number; toleranceDays: number; label: string }
  | { kind: "month"; month: number; part?:number; label: string }
  | { kind: "recent" }
  | { kind: "older" };

function localDayStart(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function parseTimeHint(q: string, now: number): TimeHint | null {
  const lower = q.toLowerCase();
  const todayStart = localDayStart(now);

  if (/\b(?:today|earlier\s+today|this\s+morning|this\s+afternoon|tonight)\b/.test(lower)) {
    return { kind: "targetDay", targetMs: todayStart, toleranceDays: 1, label: "Today" };
  }
  if (/\byesterday\b/.test(lower)) {
    return { kind: "targetDay", targetMs: todayStart - DAY_MS, toleranceDays: 1.5, label: "Yesterday" };
  }
  const ago = lower.match(/\b(a\s+couple|a\s+few|\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(day|week|month)s?\s+ago\b/);
  if (ago) {
    const rawNum = ago[1].replace(/^a\s+/, "");
    const n = Number(rawNum) || WORD_NUMS[rawNum] || 1;
    const unit = ago[2];
    const days = unit === "month" ? n * 30 : unit === "week" ? n * 7 : n;
    const tol = unit === "month" ? 12 : unit === "week" ? 4 : Math.max(1.5, Math.min(4, Math.ceil(n * 0.4)));
    return { kind: "targetDay", targetMs: todayStart - days * DAY_MS, toleranceDays: tol, label: `${ago[1]} ${unit}${n === 1 ? "" : "s"} ago` };
  }
  if (/\b(?:this\s+week)\b/.test(lower)) {
    return { kind: "targetDay", targetMs: todayStart - 2 * DAY_MS, toleranceDays: 5, label: "This week" };
  }
  if (/\b(?:last\s+week|past\s+week)\b/.test(lower)) {
    return { kind: "targetDay", targetMs: todayStart - 7 * DAY_MS, toleranceDays: 5, label: "Last week" };
  }
  if (/\b(?:last\s+month)\b/.test(lower)) {
    return { kind: "targetDay", targetMs: todayStart - 30 * DAY_MS, toleranceDays: 15, label: "Last month" };
  }
  if (/\b(?:this\s+month)\b/.test(lower)) {
    const d = new Date(now);
    return { kind: "month", month: d.getMonth(), label: MONTHS[d.getMonth()].replace(/^./, (c) => c.toUpperCase()) };
  }

  for (let i = 0; i < WEEKDAYS.length; i++) {
    if (new RegExp(`\\b(?:last\\s+|on\\s+|from\\s+)?${WEEKDAYS[i]}\\b`).test(lower)) {
      const curDow = new Date(now).getDay();
      let diff = (curDow - i + 7) % 7;
      if (diff === 0 && /\blast\b/.test(lower)) diff = 7;
      return {
        kind: "targetDay",
        targetMs: todayStart - diff * DAY_MS,
        toleranceDays: 1.5,
        label: WEEKDAYS[i].replace(/^./, (c) => c.toUpperCase()),
      };
    }
  }

  for (let m = 0; m < MONTHS.length; m++) {
    const re = new RegExp(`\\b(?:in|from|during)?\\s*(?:${MONTHS[m]}|${SHORT_MONTHS[m]}\\.?)\\b`);
    // Avoid matching "may" as modal verb ("may have") unless preceded by in/from/during.
    if (m === 4 && !/\b(?:in|from|during)\s+may\b/.test(lower)) continue;
    if (re.test(lower)) {
      const part=/\b(?:early|beginning|start)\b/.test(lower)?0:/\b(?:middle|mid)\b/.test(lower)?1:/\b(?:late|end)\b/.test(lower)?2:undefined;
      return { kind: "month", month: m, part, label: MONTHS[m].replace(/^./, (c) => c.toUpperCase()) };
    }
  }

  if (/\b(?:recent|recently|latest|newest|just\s+(?:scanned|uploaded|added|imported))\b/.test(lower)) {
    return { kind: "recent" };
  }
  if (/\b(?:older|oldest|earlier)\b/.test(lower)) {
    return { kind: "older" };
  }
  return null;
}

// ---- Paper metadata extraction ----

function hasMarkup(s: State, id: string): boolean {
  const f = s.fields.get(id);
  if (!f) return false;
  for (const [k, v] of f) {
    if (v && (k.startsWith("paperNote:") || k === "markup" || k.startsWith("markup:") || k === "ink" || k.startsWith("ink:"))) return true;
  }
  return false;
}

function parseTimestamp(raw?: string): number | null {
  if (!raw || !raw.trim()) return null;
  const n = /^\d{9,}$/.test(raw) ? Number(raw) : Date.parse(raw.length === 10 ? raw + "T12:00:00" : raw);
  return Number.isFinite(new Date(n).getTime()) ? n : null;
}

function paperTimestamps(s: State, n: Node): { primary: number | null; all: number[] } {
  const d = dateOf(s, n);
  const f = s.fields.get(n.id);
  const added = parseTimestamp(f?.get("added"));
  const scanned = parseTimestamp(n.meta.scanned);
  const all: number[] = [];
  if (d !== null) all.push(d);
  if (added !== null && !all.includes(added)) all.push(added);
  if (scanned !== null && !all.includes(scanned)) all.push(scanned);
  return { primary: d ?? added ?? scanned, all };
}

function paperCourses(s: State, n: Node, title: string, about: string): { confirmed: string[]; inferred: string[] } {
  const confirmed = new Set<string>();
  const inferred = new Set<string>();
  for (const t of s.tags.get(n.id) ?? []) {
    if (t.startsWith("course/")) {
      confirmed.add(t);
      for(const subject of explicitCourses(t.slice(7).replace(/[-_]/g,' ')))confirmed.add(subject);
    }
  }
  if (n.meta.course) {
    for (const c of extractCourses(n.meta.course)) confirmed.add(c);
  }
  for (const c of extractCourses(title + " " + about + " " + (n.meta.name ?? ""))) {
    if (!confirmed.has(c)) inferred.add(c);
  }
  // A running heading may have survived even when the filename is generic.
  for(const c of explicitCourses(n.text.slice(0,110).split('\n')[0]))if(!confirmed.has(c))inferred.add(c);
  const info = study(n, about);
  if (info.subject) {
    const tag = "course/" + info.subject;
    if (!confirmed.has(tag)) inferred.add(tag);
  }
  return { confirmed: [...confirmed], inferred: [...inferred].filter(c=>!s.userUntagged.has(n.id+'\0'+c)) };
}

type NumberedRef = { kind: string; num: string };

function extractNumberedRefs(text: string): NumberedRef[] {
  const refs: NumberedRef[] = [];
  const re = /\b(unit|chapter|ch|lab|hw|homework|quiz|test|exam|worksheet|section|part|set)\s*#?\s*(\d{1,3}[a-z]?)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const kind = m[1].toLowerCase() === "ch" ? "chapter" : m[1].toLowerCase() === "hw" ? "homework" : m[1].toLowerCase();
    refs.push({ kind, num: m[2].toLowerCase() });
  }
  return refs;
}

function extractClueTerms(cleaned: string, courses: string[], timeHint: TimeHint | null): string[] {
  let text = cleaned.toLowerCase();
  text = text.replace(FORGOTTEN_RE, " ");
  text = text.replace(MARKUP_POS_RE, " ");
  text = text.replace(MARKUP_NEG_RE, " ");
  text = text.replace(BOARD_CLUE_RE, " ");
  if (timeHint) {
    for (const w of WEEKDAYS) text = text.replace(new RegExp(`\\b${w}\\b`, "g"), " ");
    for (const m of MONTHS) text = text.replace(new RegExp(`\\b${m}\\b`, "g"), " ");
    for (const m of SHORT_MONTHS) text = text.replace(new RegExp(`\\b${m}\\b`, "g"), " ");
  }
  const toks = words(text);
  const out: string[] = [];
  const seen = new Set<string>();
  const hasCourse = courses.length > 0;
  for (const t of toks) {
    if (seen.has(t) || STOPWORDS.has(t)) continue;
    if (hasCourse && COURSE_WORDS.has(t)) continue;
    if (/^\d+$/.test(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out.slice(0,16);
}

function timeMatchScore(
  timestamps: number[],
  hint: TimeHint,
  now: number,
): { score: number; reason?: string } {
  if (!timestamps.length) return { score: 0 };
  if (hint.kind === "targetDay") {
    let bestDiff = Infinity;
    for (const ts of timestamps) {
      const diff = Math.abs(localDayStart(ts) - hint.targetMs) / DAY_MS;
      if (diff < bestDiff) bestDiff = diff;
    }
    if (bestDiff <= 0.5) return { score: 30, reason: hint.label };
    if (bestDiff <= hint.toleranceDays) return { score: 22, reason: `Near ${hint.label.toLowerCase()}` };
    if (bestDiff <= hint.toleranceDays + 3) return { score: 8 };
    return { score: 0 };
  }
  if (hint.kind === "month") {
    for (const ts of timestamps) {
      const date=new Date(ts);
      if(date.getMonth()===hint.month){
        if(hint.part===undefined)return {score:24,reason:hint.label};
        const gap=Math.abs(date.getDate()-(hint.part*10+5));
        return {score:Math.max(6,54-gap*3),reason:hint.label};
      }
    }
    return { score: 0 };
  }
  if (hint.kind === "recent") {
    const newest = Math.max(...timestamps);
    const ageDays = Math.max(0, (now - newest) / DAY_MS);
    if (ageDays <= 2) return { score: 20, reason: "Recent" };
    if (ageDays <= 7) return { score: 14, reason: "This week" };
    if (ageDays <= 21) return { score: 7 };
    return { score: 2 };
  }
  // hint.kind === "older"
  const oldest = Math.min(...timestamps);
  const ageDays = Math.max(0, (now - oldest) / DAY_MS);
  if (ageDays >= 30) return { score: 18, reason: `From ${day(oldest)}` };
  if (ageDays >= 7) return { score: 12, reason: `From ${day(oldest)}` };
  return { score: 4 };
}

function passiveRecencyBonus(primary: number | null, now: number): number {
  if (primary === null) return 0;
  const ageDays = Math.max(0, (now - primary) / DAY_MS);
  if (ageDays <= 1) return 5;
  if (ageDays <= 7) return 3.5;
  if (ageDays <= 30) return 2;
  return 0.5;
}

type PaperKindHint = "pdf" | "scan" | "image" | "packet" | null;

function parsePaperKindHint(q: string): PaperKindHint {
  const lower = q.toLowerCase();
  if (/\bpdfs?\b/.test(lower)) return "pdf";
  if (/\bpackets?\b/.test(lower)) return "packet";
  if (/\b(?:scans?|scanned)\b/.test(lower)) return "scan";
  if (/\b(?:photos?|pictures?|pics?|images?)\b/.test(lower)) return "image";
  return null;
}

// ---- Scoring a set of candidate papers against parsed clues ----

type ParsedClues = {
  courses: string[];
  terms: string[];
  numbered: NumberedRef[];
  timeHint: TimeHint | null;
  markup: "yes" | "no" | null;
  kindHint: PaperKindHint;
  boardRequested: boolean;
  pluralBrowse: boolean;
  again:boolean;
  relational:boolean;
  pointing:boolean;
};

type ScoredPaper = {
  id: string;
  score: number;
  substantive: number;
  reasons: string[];
  primaryDate: number | null;
  uncertain?:boolean;
};

function parseClues(cleaned: string, now: number): ParsedClues {
  const courses = extractCourses(cleaned);
  const timeHint = parseTimeHint(cleaned, now);
  const terms = extractClueTerms(cleaned, courses, timeHint);
  const numbered = extractNumberedRefs(cleaned);
  const markup: "yes" | "no" | null = MARKUP_POS_RE.test(cleaned)
    ? "yes"
    : MARKUP_NEG_RE.test(cleaned)
      ? "no"
      : null;
  const kindHint = parsePaperKindHint(cleaned);
  const boardRequested = BOARD_CLUE_RE.test(cleaned);
  const pluralBrowse = PLURAL_BROWSE_RE.test(cleaned);
  const again=/\b(?:again|last (?:chose|picked)|picked before)\b/i.test(cleaned);
  return { courses, terms, numbered, timeHint, markup, kindHint, boardRequested, pluralBrowse, again, relational:/\b(?:for|came with|sent|gave|attached|linked|from|goes with|went with|belong|accompanied)\b/i.test(cleaned),pointing:POINTING_RE.test(cleaned) };
}

function hasAnySubstantiveClue(c: ParsedClues): boolean {
  return (
    c.courses.length > 0 ||
    c.terms.length > 0 ||
    c.numbered.length > 0 ||
    c.timeHint !== null ||
    c.markup !== null ||
    c.kindHint !== null ||
    c.boardRequested
  );
}

function scorePapers(
  s: State,
  papers: Node[],
  clues: ParsedClues,
  ctx: RecallContext,
  anchorLinks: Map<string, { score: number; why: string; suggested: boolean }>,
): ScoredPaper[] {
  // Single O(N) pass to compute document frequency for the query's clue terms (at most a few terms).
  const evidence=paperEvidence(s);
  const df = new Map<string, number>();
  if (clues.terms.length) {
    for (const n of papers) {
      const title = titleOf(s, n);
      const about = aboutOf(s, n);
      const hay = (title + " " + about + " " + (n.meta.name ?? "") + " " + n.text.slice(0, 6000)).toLowerCase();
      for (const t of clues.terms) {
        if (hay.includes(t)||evidence.get(n.id)?.body.has(fold(t))) df.set(t, (df.get(t) ?? 0) + 1);
      }
    }
  }

  const totalPapers = Math.max(1, papers.length);
  const boardField = ctx.board ? "at:" + ctx.board : "";
  const deskField = ctx.board ? "desk:" + ctx.board : "";
  const scored: ScoredPaper[] = [];
  let latestPick=0;
  // An unreadable handout can still be found via a known assignment or
  // companion. Do not propagate a course tag or pretend this is certainty.
  const connected=new Map<string,string>();
  if(clues.courses.length){
    for(const edge of s.edges){
      if(!['used-together','attached-to','for-assignment','page-of'].includes(edge.label))continue;
      for(const [from,to] of [[edge.from,edge.to],[edge.to,edge.from]]){
        const n=s.nodes.get(from);if(!n||s.fields.get(from)?.get('dismiss:'+to)==='1'||s.fields.get(to)?.get('dismiss:'+from)==='1')continue;
        const course=clues.courses.find(c=>[...s.tags.get(from)??[]].some(t=>courseMatches(t,c)));
        if(course&&!s.userUntagged.has(to+'\0'+course))connected.set(to,'Linked to '+niceCourse(course)+' · '+titleOf(s,n).slice(0,60));
      }
    }
  }

  for (const n of papers) {
    const id = n.id;
    const title = titleOf(s, n);
    const about = aboutOf(s, n);
    const titleLower = title.toLowerCase();
    const aboutLower = about.toLowerCase();
    const nameLower = (n.meta.name ?? "").toLowerCase();
    const textLower = n.text.slice(0, 6000).toLowerCase();
    const titleWords = new Set(words(title));
    const aboutWords = new Set(words(about));
    const textWords = clues.terms.length ? new Set(words(n.text.slice(0, 6000))) : null;
    const tags = s.tags.get(id) ?? new Set<string>();
    const info = study(n, about);
    const { primary, all: timestamps } = paperTimestamps(s, n);

    const row=evidence.get(id)!;
    const linked=linkEvidence(row,clues.terms,clues.pointing?ctx.anchor:undefined,clues.relational);
    let substantive = linked.score;
    const reasons: string[] = [];
    if(linked.why)reasons.push(linked.why);

    let matchedCourse = "";
    // 1. Class / subject matching
    if (clues.courses.length) {
      const pc = paperCourses(s, n, title, about);
      let confirmedHit = false;
      for (const qc of clues.courses) {
        if (pc.confirmed.some((c) => courseMatches(c, qc))) {
          matchedCourse = qc;
          confirmedHit = true;
          break;
        }
        if (pc.inferred.some((c) => courseMatches(c, qc))) {
          matchedCourse = qc;
        }
      }
      if (matchedCourse) {
        substantive += confirmedHit ? 32 : 24;
        reasons.push((confirmedHit?"":"Possible ")+niceCourse(matchedCourse));
      }
    }

    // 2. Numbered references (unit 4, chapter 3, lab 2, etc.)
    if (clues.numbered.length) {
      const combined = `${titleLower} ${aboutLower} ${nameLower} ${textLower.slice(0, 800)}`;
      for (const ref of clues.numbered) {
        let hit = false;
        if (ref.kind === "unit" && (tags.has("unit/" + ref.num) || info.unit?.toLowerCase() === ref.num)) hit = true;
        else if (ref.kind === "chapter" && (tags.has("chapter/" + ref.num) || info.chapter?.toLowerCase() === ref.num)) hit = true;
        else {
          const pat = new RegExp(`\\b${ref.kind === "chapter" ? "(?:chapter|ch)" : ref.kind === "homework" ? "(?:hw|homework)" : ref.kind}\\s*#?\\s*${ref.num}\\b`, "i");
          if (pat.test(combined)) hit = true;
        }
        if (hit) {
          substantive += 26;
          reasons.push(`${ref.kind.replace(/^./, (c) => c.toUpperCase())} ${ref.num}`);
        }
      }
    }

    // 3. Clue terms across tags, description, title, filename, topics, OCR text
    let matchedTerms = 0;
    const termHits: string[] = [];
    let noteHits=0,rareHits=0;
    for (const term of clues.terms) {
      const idf = Math.log(1 + totalPapers / Math.max(1, df.get(term) ?? 1));
      const scale = (0.6 + Math.min(3.2, idf*.7))*(COMMON.has(term)&&clues.terms.length>1 ? .48 : 1);
      let termScore = 0;

      // Exact tag / topic match
      for (const tag of tags) {
        const bare = tag.includes("/") ? tag.slice(tag.indexOf("/") + 1) : tag;
        if (bare === term || bare.split(/[-_\s]+/).includes(term)) {
          termScore = Math.max(termScore, 24);
          break;
        }
      }
      if (info.topics.some((tp) => tp === term || tp.split("-").includes(term))) {
        termScore = Math.max(termScore, 22);
      }

      // Description (user's own words)
      if (aboutWords.has(term)) termScore = Math.max(termScore, 26);
      else if (term.length >= 4 && aboutLower.includes(term)) termScore = Math.max(termScore, 18);

      // Title
      if (titleWords.has(term)) termScore = Math.max(termScore, 24);
      else if (term.length >= 4 && titleLower.includes(term)) termScore = Math.max(termScore, 16);

      // Filename
      if (term.length >= 3 && nameLower.includes(term)) termScore = Math.max(termScore, 14);

      // OCR / body text
      if (textWords?.has(term)) termScore = Math.max(termScore, 15);
      else if (term.length >= 4 && textLower.includes(term)) termScore = Math.max(termScore, 10);

      if(term.length>=3&&row.body.has(fold(term)))termScore=Math.max(termScore,18);
      // Allow inflected endings and a damaged final letter, with less
      // weight than an exact word. Do not fuzzy-match very short clues.
      if(!termScore&&term.length>=6){
        const root=fold(term).slice(0,-1);
        if(row.roots.has(root))termScore=11;
      }
      if(!termScore&&term.length>=5&&row.noisy.has(fold(term).replaceAll("c","e")))termScore=14;
      if(row.notes.has(fold(term))){termScore=Math.max(termScore,clues.markup?48:12);noteHits++;}
      if (termScore > 0) {
        substantive += termScore * scale;
        matchedTerms++;
        if(!COMMON.has(term)&&(df.get(term)??0)<=Math.max(3,totalPapers/40))rareHits++;
        if (termHits.length < 2) termHits.push(term);
      }
    }
    if(rareHits>=2)substantive+=22;
    if (matchedTerms > 1 && matchedTerms === clues.terms.length) {
      substantive += 10; // all clue terms matched
    }
    if(noteHits)reasons.unshift('In your notes');
    if (termHits.length) {
      reasons.push(`Matches ${termHits.join(", ")}`);
    }

    // 4. Markup clue
    const marked = hasMarkup(s, id);
    if (clues.markup === "yes" && marked) {
      substantive += 26;
      reasons.push("Marked up");
    } else if (clues.markup === "no" && !marked) {
      substantive += 18;
      reasons.push("Unmarked");
    }

    // When a clue conflicts with the only available candidate, let the
    // student recognize it rather than acting as if the clue matched.
    let uncertain = (clues.boardRequested && !s.fields.get(id)?.get('at:'+ctx.board)) ||
      (clues.relational && linked.score>0 && clues.terms.length>=3) ||
      (!!clues.courses.length && !matchedCourse) ||
      (clues.terms.length>=3 && matchedTerms===1 && !linked.score) ||
      (clues.markup==='yes' && !marked) || (clues.markup==='no' && marked) ||
      (!!clues.terms.length && !matchedTerms && !clues.numbered.length && !clues.timeHint && !clues.markup) ||
      (clues.terms.length>1 && matchedTerms*2<clues.terms.length && !noteHits);

    // 5. Time clue
    if (clues.timeHint) {
      const tm = timeMatchScore(timestamps, clues.timeHint, ctx.now);
      if (tm.score<20) uncertain=true;
      if (tm.score > 0) {
        substantive += tm.score;
        if (tm.reason) reasons.push(tm.reason);
      }
    }

    // 6. Paper type clue
    if (clues.kindHint) {
      const pk = paperType(n);
      if (clues.kindHint === "pdf" && pk === "pdf") {
        substantive += 12;
        reasons.push("PDF");
      } else if (clues.kindHint === "scan" && (pk === "scan" || pk === "image")) {
        substantive += 10;
        reasons.push("Scan");
      } else if (clues.kindHint === "image" && (pk === "image" || pk === "scan")) {
        substantive += 10;
        reasons.push("Photo");
      } else if (clues.kindHint === "packet" && packetFor(s, id).length > 1) {
        substantive += 16;
        reasons.push("Packet");
      }
    }

    // 7. Board membership
    const f = s.fields.get(id);
    const onBoard = Boolean(boardField && (f?.get(boardField) || f?.get(deskField) === "1"));
    if (clues.boardRequested && onBoard) {
      substantive += 80;
      reasons.push("On this board");
    }

    // No fabricated matches: if the user gave substantive clues, require real evidence.
    if (hasAnySubstantiveClue(clues)) {
      if(!matchedTerms&&clues.courses.length&&!matchedCourse&&connected.has(id)&&![...tags].some(t=>t.startsWith('course/'))){
        reasons.unshift('Class unknown',connected.get(id)!);
        scored.push({id,score:Math.min(22,substantive+12),substantive:12,reasons,primaryDate:primary});continue;
      }
      if (substantive <= 0) continue;
      // A date, markup or format alone cannot turn an unrelated paper into a course match.
      if(clues.courses.length&&!matchedCourse){
        if(!rareHits&&!noteHits&&linked.score<50&&matchedTerms<2&&(!matchedTerms||[...tags].some(t=>t.startsWith('course/'))))continue;
        reasons.unshift('Class unknown');
      }
      // If user asked ONLY for markup ("the sheet I marked up"), don't return unmarked sheets.
      if (clues.markup === "yes" && !marked && !clues.courses.length && !clues.terms.length && !clues.numbered.length && !clues.timeHint) {
        continue;
      }
    }

    // Contextual tie-breakers (kept modest so weak ties stay choices, not direct).
    let score = substantive;
    if(ctx.previous?.includes(id)&&ctx.previous.length>1&&(clues.pointing||clues.relational))score+=8;
    if (onBoard && !clues.boardRequested) {
      score += 4;
      if (reasons.length < 3) reasons.push("On this board");
    }
    const link = anchorLinks.get(id);
    if (link) {
      // Confirmed links give a meaningful contextual boost; suggested (e.g. mixed batch) stays tiny.
      if (!link.suggested) {
        score += Math.min(12, Math.round(link.score * 0.12));
        if (reasons.length < 3) reasons.push(link.why);
      } else {
        score += Math.min(3, Math.round(link.score * 0.03));
      }
    }
    if (marked && clues.markup === null && !hasAnySubstantiveClue(clues)) {
      score += 2;
    }
    score += passiveRecencyBonus(primary, ctx.now);

    // Fallback reason if generic request ("pull up my recent sheet" / "that sheet")
    if (!reasons.length) {
      const pc = paperCourses(s, n, title, about);
      const firstCourse = pc.confirmed[0] ?? pc.inferred[0];
      if (firstCourse) reasons.push(niceCourse(firstCourse));
      if (marked) reasons.push("Marked up");
      if (primary !== null) reasons.push(day(primary));
      if (!reasons.length) reasons.push(paperType(n) === "pdf" ? "PDF" : "Sheet");
    }

    const picked=Number(f?.get('lastPaperPick'));
    if(picked>0&&picked<=ctx.now)latestPick=Math.max(picked,latestPick);
    scored.push({ id, score, substantive, reasons: reasons.slice(0, 3), primaryDate: primary, uncertain });
  }

  if(latestPick){
    for(const row of scored){
      if(Number(s.fields.get(row.id)?.get('lastPaperPick'))!==latestPick)continue;
      row.score+=clues.again?32:6;
      if(clues.again)row.substantive+=32;
      row.reasons.unshift('Picked before');
    }
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      (b.primaryDate ?? -Infinity) - (a.primaryDate ?? -Infinity) ||
      (a.id < b.id ? -1 : 1),
  );
  return scored;
}

// ---- Mode A: Refinement over ordered ctx.previous ----

function tryRefinement(
  s: State,
  cleaned: string,
  papers: Node[],
  ctx: RecallContext,
  anchorLinks: Map<string, { score: number; why: string; suggested: boolean }>,
): RecallResult | null {
  const lower = cleaned.toLowerCase();
  const negated = /^(?:no|nope|nah|not\s+that(?:\s+one)?|wrong\s+one)\b/.test(lower);

  const prevIds: string[] = [];
  const seenPrev = new Set<string>();
  for (const id of ctx.previous ?? []) {
    if (seenPrev.has(id)) continue;
    const n = s.nodes.get(id);
    if (n && isPaper(n)) {
      seenPrev.add(id);
      prevIds.push(id);
    }
  }

  // 1. Explicit ordinal selection: "second one", "the 2nd one", "third one", "last one", "#2", "number 2"
  const ordMatch =
    lower.match(/\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|sixth|6th|seventh|7th|eighth|8th|ninth|9th|tenth|10th|last)\s+(?:one|sheet|paper|choice|option|result)\b/) ||
    lower.match(/^(?:no,?\s*|actually,?\s*)?(?:the\s+)?(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|last)\s*[.!?]*$/) ||
    lower.match(/^(?:no,?\s*)?(?:#|number\s+)(\d+)\s*[.!?]*$/);

  if (ordMatch && !/\b(?:last|first) (?:paper|sheet) (?:from|with|i|we)\b/.test(lower)) {
    if (!prevIds.length) {
      return {
        choices: [],
        direct: false,
        message: "No earlier paper choices to pick from yet. Describe the sheet you want.",
      };
    }
    const token = ordMatch[1];
    const idx = token === "last" ? prevIds.length - 1 : (ORDINALS[token] ?? Number(token)) - 1;
    if (!Number.isInteger(idx) || idx < 0 || idx >= prevIds.length) {
      return {
        choices: prevIds.slice(0, MAX_CHOICES).map((id, i) => ({ id, why: `Choice #${i + 1}` })),
        direct: false,
        message: `Only ${prevIds.length} earlier ${prevIds.length === 1 ? "choice" : "choices"} available.`,
      };
    }
    const chosen = prevIds[idx];
    return {
      choices: [{ id: chosen, why: `Choice #${idx + 1} from earlier matches` }],
      direct: true,
      message: `Opening ${titleOf(s, s.nodes.get(chosen)!) || "that sheet"}.`,
    };
  }

  // 2. Age refinement: "the older one", "no, the older one", "the newer one", "the earlier one"
  const wantOlder = /\b(?:the\s+)?(?:older|oldest|earlier)\s+one\b|^(?:no,?\s*)?(?:the\s+)?(?:older|oldest|earlier)\s*[.!?]*$/.test(lower);
  const wantNewer = /\b(?:the\s+)?(?:newer|newest|more\s+recent|latest)\s+one\b|^(?:no,?\s*)?(?:the\s+)?(?:newer|newest|more\s+recent|latest)\s*[.!?]*$/.test(lower);
  if ((wantOlder || wantNewer) && prevIds.length) {
    const firstDate = paperTimestamps(s, s.nodes.get(prevIds[0])!).primary;
    const dated = prevIds.map((id) => ({
      id,
      ts: paperTimestamps(s, s.nodes.get(id)!).primary,
    }));
    const withDates = dated.filter((x): x is { id: string; ts: number } => x.ts !== null);

    if (!withDates.length) {
      const rest = prevIds.slice(1);
      const pool = rest.length ? rest : prevIds;
      return {
        choices: pool.slice(0, MAX_CHOICES).map((id) => ({ id, why: "Undated sheet from earlier choices" })),
        direct: false,
        message: "Those sheets don't have dates recorded. Pick the one you mean.",
      };
    }

    // Prefer strictly older/newer than previous[0] when previous[0] has a date.
    let candidates = withDates;
    if (firstDate !== null) {
      const strict = withDates.filter((x) =>
        wantOlder ? x.ts < firstDate : x.ts > firstDate,
      );
      if (strict.length) candidates = strict;
      else if (negated) candidates = withDates.filter((x) => x.id !== prevIds[0]);
    } else if (negated) {
      candidates = withDates.filter((x) => x.id !== prevIds[0]);
    }

    candidates.sort((a, b) => (wantOlder ? a.ts - b.ts : b.ts - a.ts));
    if (!candidates.length) {
      return {
        choices: [],
        direct: false,
        message: wantOlder ? "No older sheet in those earlier choices." : "No newer sheet in those earlier choices.",
      };
    }

    const superlative = /\b(?:oldest|newest|latest)\b/.test(lower);
    const direct = candidates.length === 1 || (superlative && candidates[0].ts !== candidates[1].ts);
    const choices = candidates.slice(0, MAX_CHOICES).map((c) => ({
      id: c.id,
      why: `${wantOlder ? "Older" : "Newer"} · ${day(c.ts)}`,
    }));
    return {
      choices,
      direct,
      message: direct
        ? `Opening ${titleOf(s, s.nodes.get(choices[0].id)!) || "that sheet"}.`
        : `${choices.length} ${wantOlder ? "older" : "newer"} sheets from earlier choices.`,
    };
  }

  // 3. "no, the other one" / "the other one" / "not that one" / "different one"
  const isOther =
    /\b(?:the\s+)?other\s+(?:one|sheet|paper)\b|\bnot\s+that\s+(?:one|sheet|paper)\b|\bdifferent\s+(?:one|sheet|paper)\b|^(?:no|nope|nah),?\s+(?:the\s+)?other\s*[.!?]*$/.test(lower);

  if (isOther) {
    if (!prevIds.length) {
      return {
        choices: [],
        direct: false,
        message: "No earlier paper choices to switch from yet. Describe the sheet you want.",
      };
    }
    const rest = prevIds.slice(1);
    if (!rest.length) {
      return {
        choices: [],
        direct: false,
        message: "There isn't another earlier match. Add a clue like the class, topic, or date.",
      };
    }
    // Check if the user also gave extra clues ("no, the other one with titration")
    const clues = parseClues(cleaned, ctx.now);
    if (hasAnySubstantiveClue(clues)) {
      const restNodes = rest.map((id) => s.nodes.get(id)!);
      const ranked = scorePapers(s, restNodes, clues, ctx, anchorLinks);
      if (ranked.length) {
        const direct = isDirectMatch(ranked, clues.pluralBrowse);
        return {
          choices: ranked.slice(0, MAX_CHOICES).map((r) => ({ id: r.id, why: r.reasons.join(" · ") })),
          direct,
          message: direct
            ? `Opening ${titleOf(s, s.nodes.get(ranked[0].id)!) || "that sheet"}.`
            : `${ranked.length} other matching sheets.`,
        };
      }
    }
    const direct = rest.length === 1;
    return {
      choices: rest.slice(0, MAX_CHOICES).map((id, i) => ({
        id,
        why: i === 0 ? "Next match from earlier choices" : "From earlier choices",
      })),
      direct,
      message: direct
        ? `Opening ${titleOf(s, s.nodes.get(rest[0])!) || "the other sheet"}.`
        : `${rest.length} other earlier choices.`,
    };
  }

  // 4. Clue refinement over previous: "the one with ...", "no, the one about ...", "the chem one"
  const isOneRefinement =
    prevIds.length > 0 &&
    (/\b(?:the|that)\s+one\s+(?:with|about|that|from|i\s+|we\s+|on\s+)\b/i.test(lower) ||
      /^(?:no,?\s*|nope,?\s*|actually,?\s*)?(?:the|that)\s+[a-z0-9-]+\s+one\s*[.!?]*$/i.test(lower));

  if (isOneRefinement) {
    const clues = parseClues(cleaned, ctx.now);
    if (hasAnySubstantiveClue(clues)) {
      const poolIds = negated ? prevIds.slice(1) : prevIds;
      const poolNodes = poolIds.map((id) => s.nodes.get(id)!);
      const ranked = scorePapers(s, poolNodes, clues, ctx, anchorLinks);
      if (ranked.length) {
        const direct = isDirectMatch(ranked, clues.pluralBrowse);
        return {
          choices: ranked.slice(0, MAX_CHOICES).map((r) => ({ id: r.id, why: r.reasons.join(" · ") })),
          direct,
          message: direct
            ? `Opening ${titleOf(s, s.nodes.get(ranked[0].id)!) || "that sheet"}.`
            : `${ranked.length} matching sheets from earlier choices.`,
        };
      }
      // Fall back to searching all papers if none of the previous matched the new clue.
      const allPool = negated ? papers.filter((n) => n.id !== prevIds[0]) : papers;
      const fallback = scorePapers(s, allPool, clues, ctx, anchorLinks);
      if (fallback.length) {
        const direct = isDirectMatch(fallback, clues.pluralBrowse);
        return {
          choices: fallback.slice(0, MAX_CHOICES).map((r) => ({ id: r.id, why: r.reasons.join(" · ") })),
          direct,
          message: direct
            ? `Opening ${titleOf(s, s.nodes.get(fallback[0].id)!) || "that sheet"}.`
            : `${fallback.length} matching sheets found.`,
        };
      }
      return {
        choices: [],
        direct: false,
        message: "None of the sheets matched that clue. Try another topic or class name.",
      };
    }
  }

  return null;
}

// ---- Mode B: Linked / companion queries ("what went with this", "the one that came with the ...") ----

function findTargetForLinked(s: State, targetPhrase: string, now: number): Node | null {
  const clues = parseClues(targetPhrase, now);
  if (!hasAnySubstantiveClue(clues)) return null;

  // Targets can be papers OR assignments (or notes/emails).
  const eligible: Node[] = [];
  for (const n of s.nodes.values()) {
    if (isPaper(n) || n.kind === "assignment" || n.kind === "email" || n.kind === "note") {
      eligible.push(n);
    }
  }
  const emptyLinks = new Map<string, { score: number; why: string; suggested: boolean }>();
  const ranked = scorePapers(s, eligible, clues, { board: "", now }, emptyLinks);
  if (!ranked.length || ranked[0].substantive < 12) return null;
  return s.nodes.get(ranked[0].id) ?? null;
}

function tryLinkedQuery(s: State, cleaned: string, ctx: RecallContext): RecallResult | null {
  let targetId: string | undefined;
  let targetTitle = "";
  let extraClueText = "";

  if (LINKED_ANCHOR_RE.test(cleaned)) {
    const candidate = ctx.anchor && s.nodes.has(ctx.anchor)
      ? ctx.anchor
      : ctx.previous?.find((id) => s.nodes.has(id));
    if (!candidate) {
      return {
        choices: [],
        direct: false,
        message: "Open or select a sheet first so I know what 'this' refers to.",
      };
    }
    targetId = candidate;
    targetTitle = titleOf(s, s.nodes.get(candidate)!) || "that item";
  } else {
    const m = LINKED_TARGET_RE.exec(cleaned);
    if (!m) return null;
    const targetPhrase = m[1].trim();
    if (!targetPhrase || /^(?:this|it|that)$/i.test(targetPhrase)) {
      const candidate = ctx.anchor && s.nodes.has(ctx.anchor)
        ? ctx.anchor
        : ctx.previous?.find((id) => s.nodes.has(id));
      if (!candidate) {
        return {
          choices: [],
          direct: false,
          message: "Open or select a sheet first so I know what you mean.",
        };
      }
      targetId = candidate;
      targetTitle = titleOf(s, s.nodes.get(candidate)!) || "that item";
    } else {
      const targetNode = findTargetForLinked(s, targetPhrase, ctx.now);
      if (!targetNode) {
        return {
          choices: [],
          direct: false,
          message: `Couldn't find "${targetPhrase}" to check what went with it.`,
        };
      }
      targetId = targetNode.id;
      targetTitle = titleOf(s, targetNode) || targetPhrase;
      // Check for prefix clues like "the chem sheet that came with the lab"
      const prefix = cleaned.slice(0, m.index).trim();
      if (prefix) extraClueText = prefix;
    }
  }

  const rawLinks = paperLinks(s, targetId, ctx.associations);
  const validLinks = rawLinks.filter((l) => {
    if (l.id === targetId) return false;
    const n = s.nodes.get(l.id);
    return Boolean(n && isPaper(n));
  });

  if (!validLinks.length) {
    return {
      choices: [],
      direct: false,
      message: `No related papers found for ${targetTitle}.`,
    };
  }

  // If the user gave a prefix filter clue (e.g. "the chemistry sheet that came with ..."), gently re-rank.
  let ordered = validLinks.map((l) => ({ ...l, rankScore: l.score }));
  if (extraClueText) {
    const extraClues = parseClues(extraClueText, ctx.now);
    if (extraClues.courses.length || extraClues.terms.length || extraClues.markup !== null) {
      const linkNodes = ordered.map((l) => s.nodes.get(l.id)!);
      const empty = new Map<string, { score: number; why: string; suggested: boolean }>();
      const boostMap = new Map(
        scorePapers(s, linkNodes, extraClues, ctx, empty).map((r) => [r.id, r.substantive]),
      );
      ordered = ordered
        .map((l) => ({ ...l, rankScore: l.score + Math.min(25, (boostMap.get(l.id) ?? 0) * 0.5) }))
        .sort((a, b) => b.rankScore - a.rankScore || b.score - a.score);
    }
  }

  const top = ordered[0];
  const second = ordered[1];
  const isMixedBatchOnly =
    top.suggested && /\b(?:batch|uploaded\s+together|scanned\s+together|same\s+upload)\b/i.test(top.why);

  // Never let suggested / mixed-batch connections alone count as confirmed direct hits.
  const direct =
    !top.suggested &&
    !isMixedBatchOnly &&
    top.score >= 55 &&
    (!second || (top.rankScore - second.rankScore >= 18 && top.rankScore >= second.rankScore * 1.25));

  const choices = ordered.slice(0, MAX_CHOICES).map((l) => ({
    id: l.id,
    why: l.suggested && !/\b(?:possible|suggested|maybe|unconfirmed|mixed)\b/i.test(l.why)
      ? `Suggested · ${l.why}`
      : l.why,
  }));

  const anyConfirmed = ordered.some((l) => !l.suggested);
  const message = direct
    ? `Found ${titleOf(s, s.nodes.get(top.id)!) || "related sheet"} (${top.why}).`
    : anyConfirmed
      ? `${choices.length} related ${choices.length === 1 ? "sheet" : "sheets"} for ${targetTitle}.`
      : `Possible related ${choices.length === 1 ? "sheet" : "sheets"} for ${targetTitle} (not confirmed).`;

  return { choices, direct, message, relatedTo:targetId };
}

// ---- Directness rule for Mode C ----

function isDirectMatch(ranked: ScoredPaper[], pluralBrowse: boolean): boolean {
  if (!ranked.length) return false;
  const top = ranked[0];
  if (top.uncertain || top.reasons.includes('Class unknown') || top.substantive < 18) return false;
  if (ranked.length === 1) return !pluralBrowse || top.substantive >= 24;
  if (pluralBrowse) return false;
  const second = ranked[1];
  if(top.substantive===second.substantive)return false;
  return top.score - second.score >= 18 && top.score >= second.score * 1.35;
}

// ---- Intent detection: should recallPapers handle this query or return null? ----

function hasPaperIntent(cleaned: string, clues: ParsedClues): boolean {
  if (PAPER_NOUN_RE.test(cleaned)) return true;
  if (/\b(?:overdue|calendar|deadline|submit|send|email|notebook|reminder|due)\b/i.test(cleaned)&&!MATERIAL_RE.test(cleaned))return false;
  // Speech fragments often omit the article and the word “sheet”. Keep
  // short keyword searches and unrelated commands on the ordinary route.
  if(words(cleaned).length>=4&&!/\b(?:due|deadline|calendar|remind|notebook|schedule|submit|grade my)\b/i.test(cleaned)&&
    (MATERIAL_RE.test(cleaned)||clues.boardRequested||(clues.courses.length&&clues.terms.length>=2)))return true;
  if (/^(?:my|the|that|those|our)\b/i.test(cleaned)&&clues.terms.length>=2&&clues.timeHint)return true;
  if (MATERIAL_RE.test(cleaned)&&/^(?:the|that|this|my|our|which|where|what|those|can i|can you|find|open|show|pull|bring|i need)\b/i.test(cleaned)&&!/(?:due|overdue|deadline|remind|hand in|submit|when is)\b/i.test(cleaned))return true;
  if (FORGOTTEN_RE.test(cleaned)) return true;
  if (PRONOUN_ONE_RE.test(cleaned)) return true;
  if (/\b(?:thing|stuff|thingy|whatever)\b/i.test(cleaned)&&clues.courses.length)return true;
  if (clues.markup !== null) return true;
  if (LINKED_ANCHOR_RE.test(cleaned) || LINKED_TARGET_RE.test(cleaned)) return true;
  // Conversational retrieval framing + vague "thing" or time/class clue ("where is that bio thing from yesterday")
  if (RETRIEVAL_FRAME_RE.test(cleaned) && (clues.courses.length>0 || /\b(?:thing|that)\b/i.test(cleaned) || clues.timeHint !== null)) {
    return true;
  }
  return false;
}

// ---- Main export ----

export function recallPapers(
  s: State,
  q: string,
  ctx: RecallContext,
): RecallResult | null {
  const norm = normalizeQuery(q);
  if (!norm) return null;

  // 1. Pass through exact tags, explicit PDF page nav, and unrelated commands.
  if (EXACT_TAG_RE.test(norm)) return null;
  if (PDF_PAGE_NAV_RE.test(norm)) return null;
  if (APP_OPEN_RE.test(norm)) return null;
  if (MATH_EXPR_RE.test(norm)) return null;
  if (/\b(?:due date|overdue|deadline)\b/i.test(norm)&&/^(?:what|when|is|are|do|which|how)\b/i.test(norm))return null;
  if (COMMAND_LEADING_RE.test(norm)||/\b(?:and|then) (?:remind|send|tag|move|delete|create|rename|mark|link)\b/i.test(norm)) return null;

  const cleaned = dedupeRepetitions(norm).replace(/^(?:no,?\s+)?not [^,]+,\s*/i,'').replace(/,\s*not\s+[^,]+$/i,'');

  const clues = parseClues(cleaned, ctx.now);
  const contextual=!!ctx.anchor&&clues.pointing&&/\b(?:after|before|for|goes with|part of|with|next|page|same)\b/i.test(cleaned);
  if (!ctx.previous?.length && !contextual && !hasPaperIntent(cleaned, clues)) return null;
  // Collect all paper nodes once (O(N)).
  const papers: Node[] = [];
  for (const n of s.nodes.values()) {
    if (isPaper(n)) papers.push(n);
  }

  // Compute anchor links once (O(N)) if an anchor is present.
  const anchorLinks = new Map<string, { score: number; why: string; suggested: boolean }>();
  if (ctx.anchor && s.nodes.has(ctx.anchor)) {
    for (const l of paperLinks(s, ctx.anchor, ctx.associations)) {
      anchorLinks.set(l.id, { score: l.score, why: l.why, suggested: l.suggested });
    }
  }

  // 2. Linked / companion queries ("what went with this", "the one that came with the ...")
  if ((LINKED_ANCHOR_RE.test(cleaned)&&!clues.terms.length) || (!contextual&&/^(?:(?:show me |find )?(?:the )?(?:one|sheet|paper|handout|worksheet|pdf|scan) (?:that )?|what (?:else )?)(?:came|went|goes|comes|attached|linked|paired|for)\b/i.test(cleaned)&&LINKED_TARGET_RE.test(cleaned)&&!(/\bfor\b/i.test(cleaned)&&clues.courses.length&&!clues.terms.length))) {
    const linked=tryLinkedQuery(s,cleaned,ctx);
    if(linked?.choices.length||LINKED_ANCHOR_RE.test(cleaned))return linked;
  }

  // 3. Refinement over previous choices ("no, the other one", "the older one", "second one", "the one with ...")
  const refined = /\b(?:older|earlier|newer) one (?:about|with|from)\b/i.test(cleaned)?null:tryRefinement(s, cleaned, papers, ctx, anchorLinks);
  if (refined) return {...refined,refinement:true};

  // 4. General natural-language paper retrieval
  if (!contextual&&!hasPaperIntent(cleaned, clues)) return null;

  if (!papers.length) {
    // A lab, quiz or project can also be a message or an assignment.
    if(!PAPER_NOUN_RE.test(cleaned)&&!PRONOUN_ONE_RE.test(cleaned))return null;
    return {
      choices: [],
      direct: false,
      message: "No scanned sheets or PDFs yet. Add or scan a paper first.",
    };
  }

  const rejected=ctx.previous?.[0]&&/^(?:no\b|nope\b|not\b|the other\b)/i.test(norm)?ctx.previous[0]:null;
  const ranked = scorePapers(s, rejected?papers.filter(n=>n.id!==rejected):papers, clues, ctx, anchorLinks);
  if (!ranked.length) {
    if(!PAPER_NOUN_RE.test(cleaned)&&!PRONOUN_ONE_RE.test(cleaned)&&MATERIAL_RE.test(cleaned))return null;
    const subjectHint = clues.courses.length ? `${niceCourse(clues.courses[0])} ` : "";
    return {
      choices: [],
      direct: false,
      message: `No matching ${subjectHint}papers found. Try a topic word, class name, or when you scanned it.`,
    };
  }

  const direct = isDirectMatch(ranked, clues.pluralBrowse);
  const choices = ranked.slice(0, MAX_CHOICES).map((r) => ({
    id: r.id,
    why: r.reasons.join(" · "),
  }));

  const topTitle = titleOf(s, s.nodes.get(choices[0].id)!) || "that sheet";
  const message = direct
    ? `Opening ${topTitle}.`
    : choices.length === 1
      ? `Closest match: ${topTitle}.`
      : `Which one? Tap a sheet or add a clue, like “the older one”.`;

  return { choices, direct, message };
}
