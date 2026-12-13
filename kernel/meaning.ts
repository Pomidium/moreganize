// Offline semantic concepts, explicit course detection, and teacher/sender identity.
// Pure functions, zero dependencies. Nonempty description overrides node title/text/meta.
import type { Node } from "./log.ts";

// ---- Normalization helpers ----

function fold(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function normalizeText(s: string): string {
  return fold(s)
    .replace(/[\u2018\u2019`]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\bu\.s\.a?\./gi, "us")
    .replace(/\bp\.e\./gi, "pe")
    .replace(/\ba\.p\./gi, "ap")
    .replace(/\b(mr|mrs|ms|miss|mx|dr|prof|sr|sra|srta|mme)\./gi, "$1");
}

function tokenize(s: string): string[] {
  return (normalizeText(s).toLowerCase().match(/[a-z0-9]+(?:'[a-z]+)?/g) ?? []);
}

function stemToken(w: string): string {
  if (w.endsWith("'s")) w = w.slice(0, -2);
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && (w.endsWith("ches") || w.endsWith("shes") || w.endsWith("xes") || w.endsWith("zes") || w.endsWith("ses"))) {
    return w.slice(0, -2);
  }
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is")) {
    return w.slice(0, -1);
  }
  return w;
}

// ---- Clause splitting & negation polarity ----

type Clause = { text: string; negated: boolean };

const NEG_CUE = /\b(?:not|no|never|neither|nor|isn't|isnt|aren't|arent|wasn't|wasnt|weren't|werent|don't|dont|doesn't|doesnt|didn't|didnt|won't|wont|can't|cant|cannot|without|except|excluding|wrongly|mistakenly|incorrectly|instead\s+of|rather\s+than|other\s+than|no\s+longer|used\s+to\s+be|formerly)\b/i;
const AFFIRM_PIVOT = /\b(?:instead(?!\s+of\b)|actually|rather(?!\s+than\b)|but|however|now|should\s+be|it's|its|it\s+is|this\s+is|tag\s+as|moved\s+to)\b/i;
const CONTINUES_NEG = /^\s*(?:or|nor)\b/i;

/**
 * Split text into clauses and tag each clause with whether it is negated.
 * Handles corrections like:
 * - "not biology, chemistry instead"
 * - "not biology or physics, it's chemistry"
 * - "this is chemistry, not biology"
 * - "biology? no, chemistry"
 * - "was biology, now chemistry"
 * - "biology -> chemistry"
 * - "chemistry rather than biology"
 */
function splitClauses(raw: string): Clause[] {
  const norm = normalizeText(raw)
    .replace(/\s+(?:and\s+)?not\s+(?!only\b)/gi, ", not ")
    .replace(/\bis (?:wrong|incorrect)\b/gi, "is wrong,");
  // First mark arrow corrections "X -> Y" or "X => Y" by turning left side into negated clause.
  // Split into rough segments on sentence/clause punctuation while keeping delimiters to inspect.
  const parts = norm.split(/([.!?;,\n()\[\]\u2014\u2013]|(?:\s+-\s+)|(?:->|=>))/);

  type Piece = { text: string; sepAfter: string };
  const pieces: Piece[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const text = (parts[i] ?? "").trim();
    const sepAfter = (parts[i + 1] ?? "").trim();
    if (text) pieces.push({ text, sepAfter });
  }

  // Sub-split a piece on inline pivots like "not X but Y", "X rather than Y", "X instead of Y".
  type Sub = { text: string; sepAfter: string; forcedNeg?: boolean; afterComma: boolean };
  const subs: Sub[] = [];
  for (let i = 0; i < pieces.length; i++) {
    const { text, sepAfter } = pieces[i];
    const afterComma = i > 0 && pieces[i - 1].sepAfter === ",";
    // Split on inline "but" / "however" / "rather than" / "instead of" / "not" after a non-negated lead
    const inlineSplit = text.split(/\b(?=but\b|however\b|rather\s+than\b|instead\s+of\b|other\s+than\b|except\b|without\b)/i);
    for (let j = 0; j < inlineSplit.length; j++) {
      const seg = inlineSplit[j].trim();
      if (!seg) continue;
      const isLast = j === inlineSplit.length - 1;
      subs.push({ text: seg, sepAfter: isLast ? sepAfter : "", afterComma: j === 0 && afterComma });
    }
  }

  const out: Clause[] = [];
  for (let i = 0; i < subs.length; i++) {
    const cur = subs[i];
    const next = subs[i + 1];
    let negated = false;

    // Arrow correction: "biology -> chemistry" negates left side
    if (cur.sepAfter === "->" || cur.sepAfter === "=>") {
      negated = true;
    }
    // Question followed by denial: "biology? no, chemistry"
    else if (cur.sepAfter === "?" && next && /^(?:no|nope|nah|not|actually)\b/i.test(next.text)) {
      negated = true;
    }
    // "was X, now Y" / "was X, actually Y"
    else if (/\bwas\b/i.test(cur.text) && next && /^(?:now|actually|instead)\b/i.test(next.text)) {
      negated = true;
    }
    // Direct negation cue in this clause
    else if (/\bis wrong$/i.test(cur.text)) negated = true;
    else if (NEG_CUE.test(cur.text)) {
      // Check if an affirmative pivot appears AFTER the negation cue inside the same clause,
      // e.g. "no actually chemistry" or "not sure, actually chemistry"
      const negMatch = NEG_CUE.exec(cur.text);
      const pivMatch = AFFIRM_PIVOT.exec(cur.text);
      if (negMatch && pivMatch && pivMatch.index > negMatch.index) {
        const left = cur.text.slice(0, pivMatch.index).trim();
        const right = cur.text.slice(pivMatch.index).trim();
        if (left) out.push({ text: left, negated: true });
        if (right) out.push({ text: right, negated: false });
        continue;
      }
      negated = true;
    }
    // Negation continuation across comma: "not bio, or physics" / "not bio, chem, or physics"
    else if (
      cur.afterComma &&
      out.length > 0 &&
      out[out.length - 1].negated &&
      (CONTINUES_NEG.test(cur.text) ||
        (!!next && next.afterComma && CONTINUES_NEG.test(next.text) && !AFFIRM_PIVOT.test(cur.text)))
    ) {
      negated = true;
    }

    out.push({ text: cur.text, negated });
  }
  return out;
}

export function positiveText(text:string): string {
  return splitClauses(text).filter(c => !c.negated).map(c => c.text).join(" ");
}

// ---- Explicit courses ----

type CourseRule = { tag: string; phrases: string[] };

const COURSE_RULES: CourseRule[] = [
  // Multi-word / specific subjects first (matched longest-first)
  { tag: "course/us-history", phrases: ["ap us history", "us history", "united states history", "american history", "apush"] },
  { tag: "course/world-history", phrases: ["ap world history", "world history", "ap world", "global history", "whap"] },
  { tag: "course/european-history", phrases: ["ap european history", "european history", "ap euro", "euro history"] },
  { tag: "course/art-history", phrases: ["ap art history", "art history"] },
  { tag: "course/history", phrases: ["history"] },

  { tag: "course/algebra-2", phrases: ["honors algebra 2", "algebra 2", "algebra ii", "alg 2", "alg ii"] },
  { tag: "course/algebra-1", phrases: ["honors algebra 1", "algebra 1", "algebra i", "alg 1", "alg i"] },
  { tag: "course/algebra", phrases: ["algebra"] },
  { tag: "course/precalculus", phrases: ["honors precalculus", "precalculus", "pre calculus", "precalc", "pre calc"] },
  { tag: "course/calculus", phrases: ["ap calculus bc", "ap calculus ab", "ap calculus", "calculus bc", "calculus ab", "ap calc bc", "ap calc ab", "ap calc", "calc bc", "calc ab", "calculus", "calc"] },
  { tag: "course/geometry", phrases: ["honors geometry", "geometry", "geom"] },
  { tag: "course/trigonometry", phrases: ["trigonometry", "trig"] },
  { tag: "course/statistics", phrases: ["ap statistics", "ap stats", "statistics", "stats"] },
  { tag: "course/math", phrases: ["mathematics", "math"] },

  { tag: "course/biology", phrases: ["ap biology", "honors biology", "ib biology", "ap bio", "honors bio", "biology", "bio"] },
  { tag: "course/chemistry", phrases: ["ap chemistry", "honors chemistry", "ib chemistry", "organic chemistry", "ap chem", "honors chem", "chemistry", "chem"] },
  { tag: "course/physics", phrases: ["ap physics c", "ap physics 1", "ap physics 2", "ap physics", "honors physics", "ib physics", "physics"] },
  { tag: "course/environmental-science", phrases: ["ap environmental science", "environmental science", "env sci", "apes"] },
  { tag: "course/earth-science", phrases: ["earth science", "geology"] },
  { tag: "course/astronomy", phrases: ["astronomy"] },
  { tag: "course/anatomy", phrases: ["anatomy and physiology", "human anatomy", "anatomy", "physiology"] },
  { tag: "course/computer-science", phrases: ["ap computer science a", "ap computer science principles", "ap computer science", "computer science", "comp sci", "compsci", "ap csa", "ap csp", "ap cs", "apcs"] },
  { tag: "course/political-science", phrases: ["political science", "poli sci"] },
  { tag: "course/health", phrases: ["health science", "health class", "health ed", "health education"] },
  { tag: "course/science", phrases: ["science"] },

  { tag: "course/english", phrases: ["ap english literature", "ap english language", "ap english", "english literature", "english language", "english lit", "ap lit", "ap lang", "language arts", "english", "ela", "literature"] },
  { tag: "course/spanish", phrases: ["ap spanish", "spanish 1", "spanish 2", "spanish 3", "spanish 4", "spanish"] },
  { tag: "course/french", phrases: ["ap french", "french 1", "french 2", "french 3", "french 4", "french"] },
  { tag: "course/german", phrases: ["ap german", "german 1", "german 2", "german 3", "german"] },
  { tag: "course/latin", phrases: ["ap latin", "latin 1", "latin 2", "latin 3", "latin"] },
  { tag: "course/chinese", phrases: ["ap chinese", "mandarin chinese", "mandarin", "chinese"] },
  { tag: "course/japanese", phrases: ["ap japanese", "japanese"] },

  { tag: "course/economics", phrases: ["ap macroeconomics", "ap microeconomics", "macroeconomics", "microeconomics", "ap economics", "ap econ", "economics", "econ"] },
  { tag: "course/government", phrases: ["ap us government", "us government", "ap government", "ap gov", "government", "civics"] },
  { tag: "course/psychology", phrases: ["ap psychology", "ap psych", "psychology", "psych"] },
  { tag: "course/sociology", phrases: ["sociology"] },
  { tag: "course/geography", phrases: ["ap human geography", "human geography", "world geography", "ap hug", "geography"] },
  { tag: "course/social-studies", phrases: ["social studies"] },
  { tag: "course/philosophy", phrases: ["philosophy"] },
  { tag: "course/music", phrases: ["ap music theory", "music theory", "orchestra", "music", "band", "choir"] },
  { tag: "course/art", phrases: ["ap studio art", "studio art", "visual art", "art class", "art"] },
  { tag: "course/drama", phrases: ["drama", "theater", "theatre"] },
  { tag: "course/pe", phrases: ["physical education", "pe class", "pe"] },
];

// Build longest-first phrase index for O(T) matching
const COURSE_PHRASE_MAP = new Map<string, string>();
let MAX_COURSE_LEN = 1;
for (const { tag, phrases } of COURSE_RULES) {
  for (const p of phrases) {
    const words = p.split(" ");
    if (words.length > MAX_COURSE_LEN) MAX_COURSE_LEN = words.length;
    if (!COURSE_PHRASE_MAP.has(p)) COURSE_PHRASE_MAP.set(p, tag);
  }
}

function matchCoursesInClause(clauseText: string): string[] {
  const toks = tokenize(clauseText);
  const found: string[] = [];
  for (let i = 0; i < toks.length; ) {
    let matchedTag: string | undefined;
    let matchedLen = 0;
    const maxLen = Math.min(MAX_COURSE_LEN, toks.length - i);
    for (let len = maxLen; len >= 1; len--) {
      const phrase = toks.slice(i, i + len).join(" ");
      const tag = COURSE_PHRASE_MAP.get(phrase);
      if (tag) {
        matchedTag = tag;
        matchedLen = len;
        break;
      }
    }
    if (matchedTag) {
      found.push(matchedTag);
      i += matchedLen;
    } else {
      i += 1;
    }
  }
  return found;
}

/**
 * Returns `course/...` tags for explicitly stated subjects only.
 * Robust to negations and corrections ("not biology, chemistry instead"),
 * teacher facts ("Mr. Chen teaches biology"), and multiple subjects.
 */
export function explicitCourses(text: string): string[] {
  if (!text || !text.trim()) return [];
  const clauses = splitClauses(text);
  const polarity = new Map<string, boolean>();
  for (const cl of clauses) {
    const tags = matchCoursesInClause(cl.text);
    for (const tag of tags) {
      polarity.set(tag, !cl.negated);
    }
  }
  const out: string[] = [];
  for (const [tag, active] of polarity) {
    if (active) out.push(tag);
  }
  return out.sort();
}

// ---- Teacher & sender identity ----

const HONORIFICS = new Set([
  "mr", "mrs", "ms", "miss", "mx", "dr", "prof", "professor", "coach",
  "senor", "senora", "sr", "sra", "srta", "madame", "mme", "monsieur", "herr", "frau",
]);

const GENERIC_LOCAL = new Set([
  "noreply", "no-reply", "donotreply", "do-not-reply", "notifications", "notification",
  "alerts", "alert", "info", "information", "support", "admin", "administrator",
  "office", "registrar", "attendance", "library", "helpdesk", "help", "billing",
  "mailer-daemon", "mailer", "postmaster", "newsletter", "newsletters", "updates",
  "update", "calendar", "classroom", "school", "news", "team", "staff", "hello",
  "contact", "system", "bot", "digest", "announcements", "announcement", "grades",
  "guidance", "counseling", "athletics", "principal", "frontdesk", "automated",
  "auto", "reply", "bounce", "daemon", "webmaster", "admissions", "records",
  "accounts", "account", "security", "privacy", "feedback", "events", "event",
  "studentservices", "students", "parents", "it", "tech", "canvas", "schoology",
  "blackboard", "google", "district", "mail", "email", "service", "services",
  "notifications-noreply", "classroom-noreply",
]);

const NON_NAME_WORDS = new Set([
  ...HONORIFICS,
  ...GENERIC_LOCAL,
  "the", "a", "an", "my", "our", "your", "his", "her", "their", "this", "that", "these", "those",
  "he", "she", "they", "we", "you", "it", "who", "whom", "someone", "anyone", "nobody",
  "is", "am", "are", "was", "were", "be", "been", "being", "has", "have", "had", "does", "do", "did",
  "teaches", "teach", "teaching", "taught", "teacher", "teachers", "instructor", "faculty",
  "class", "course", "period", "room", "grade", "school", "high", "middle", "department",
  "for", "from", "to", "in", "on", "at", "by", "of", "with", "about", "and", "or", "but", "not",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "homework", "worksheet", "assignment", "handout", "notes", "note", "lab", "quiz", "test", "exam", "review",
  "biology", "bio", "chemistry", "chem", "physics", "algebra", "geometry", "calculus", "calc",
  "math", "mathematics", "history", "english", "spanish", "french", "german", "latin", "science",
  "economics", "econ", "government", "psychology", "psych", "statistics", "stats", "trigonometry", "trig",
  "music", "art", "drama", "health", "geography", "astronomy", "anatomy", "philosophy", "sociology",
  "ap", "ib", "honors", "us", "world", "european", "american", "computer", "environmental", "earth",
  "new", "old", "good", "great", "best", "nice", "strict", "here", "there", "now", "then", "also", "instead",
]);

function cleanSurname(raw: string): string {
  const s = fold(raw)
    .toLowerCase()
    .replace(/['\u2018\u2019]s$/i, "")
    .replace(/['\u2018\u2019]/g, "")
    .replace(/\d+$/g, "")
    .replace(/[^a-z-]/g, "")
    .replace(/^-+|-+$/g, "");
  if (s.length < 2 || s.length > 28) return "";
  if (NON_NAME_WORDS.has(s)) return "";
  return s;
}

function surnameFromDisplayName(display: string): string {
  const cleaned = fold(display)
    .replace(/\([^)]*\)/g, " ")
    .replace(/["']/g, " ")
    .replace(/\b(jr|sr|ii|iii|iv|phd|md|edd)\b\.?/gi, " ")
    .trim();
  if (!cleaned) return "";

  // "Last, First" format
  const commaIdx = cleaned.indexOf(",");
  if (commaIdx > 0) {
    const left = cleaned.slice(0, commaIdx).trim().split(/\s+/).filter((w) => !HONORIFICS.has(w.toLowerCase().replace(/\.$/, "")));
    if (left.length > 0) {
      const cand = cleanSurname(left[left.length - 1]);
      if (cand) return cand;
    }
  }

  const words = cleaned
    .split(/\s+/)
    .map((w) => w.replace(/\.$/, ""))
    .filter((w) => w.length > 0 && !HONORIFICS.has(w.toLowerCase()));
  if (words.length === 0) return "";
  // Reject generic multi-word org names like "Google Classroom" or "School Office"
  if (words.every((w) => NON_NAME_WORDS.has(w.toLowerCase()))) return "";
  // Take last word as surname
  return cleanSurname(words[words.length - 1]);
}

function teacherFromSender(sender: string): string {
  const trimmed = sender.trim();
  if (!trimmed) return "";

  let display = "";
  let email = "";
  const angle = trimmed.match(/^(.*?)<([^>]+)>/);
  if (angle) {
    display = angle[1].trim();
    email = angle[2].trim();
  } else if (trimmed.includes("@")) {
    email = trimmed;
  } else {
    display = trimmed;
  }

  // Check if email local-part is generic/noreply
  if (email) {
    const at = email.indexOf("@");
    const local = (at >= 0 ? email.slice(0, at) : email).toLowerCase().trim();
    const localParts = local.split(/[._+-]+/).filter(Boolean);
    const isGeneric =
      GENERIC_LOCAL.has(local) ||
      localParts.length === 0 ||
      localParts.every((p) => GENERIC_LOCAL.has(p) || /^\d+$/.test(p));
    if (isGeneric) {
      // Only allow if display name explicitly carries a teacher honorific (e.g. "Mr. Chen (via Classroom)")
      if (display && /\b(?:mr|mrs|ms|miss|mx|dr|prof|professor|coach)\.?\s+[a-z]/i.test(fold(display))) {
        const s = surnameFromDisplayName(display);
        return s ? "teacher:" + s : "";
      }
      return "";
    }

    // Prefer display name when present and valid
    if (display) {
      const s = surnameFromDisplayName(display);
      if (s) return "teacher:" + s;
    }

    // Otherwise extract from email local-part
    const meaningful = localParts
      .map((p) => p.replace(/\d+$/g, ""))
      .filter((p) => p.length >= 2 && !HONORIFICS.has(p) && !GENERIC_LOCAL.has(p));
    if (meaningful.length === 0) return "";
    const cand = cleanSurname(meaningful[meaningful.length - 1]);
    return cand ? "teacher:" + cand : "";
  }

  // Display name only (no @)
  const s = surnameFromDisplayName(display);
  return s ? "teacher:" + s : "";
}

const HONORIFIC_RE = /\b(?:mr|mrs|ms|miss|mx|dr|prof|professor|coach|senor|senora|srta|madame|mme|monsieur|herr|frau)\.?\s+([a-z][a-z'\u2018\u2019-]{1,24})(?:\s+([a-z][a-z'\u2018\u2019-]{1,24}))?/gi;

function isCapitalized(w: string): boolean {
  return w.length > 0 && w[0] >= "A" && w[0] <= "Z";
}

function teachersFromClause(clauseText: string): string[] {
  const folded = fold(clauseText);
  const out: string[] = [];

  // 1. Honorific + Name (e.g. "Mr. Chen", "Ms. Elena Rivera", "Dr. Okafor")
  HONORIFIC_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = HONORIFIC_RE.exec(folded)) !== null) {
    const w1 = m[1];
    const w2 = m[2];
    const c2 = w2 && isCapitalized(w2) ? cleanSurname(w2) : "";
    const c1 = cleanSurname(w1);
    const chosen = c2 || c1;
    if (chosen) out.push("teacher:" + chosen);
  }

  // 2. Teacher-role patterns without honorific:
  // "<Name> teaches ..." / "<Name> is my/our/the ... teacher/professor/instructor"
  const roleBefore = folded.match(/\b([A-Za-z][a-z'\u2018\u2019-]{1,24})(?:\s+([A-Za-z][a-z'\u2018\u2019-]{1,24}))?\s+(?:teaches|is\s+(?:my|our|the)\s+(?:[a-z0-9\s-]{0,30}\s+)?(?:teacher|professor|instructor))\b/i);
  if (roleBefore) {
    const c2 = roleBefore[2] ? cleanSurname(roleBefore[2]) : "";
    const c1 = cleanSurname(roleBefore[1]);
    const chosen = c2 || c1;
    if (chosen) out.push("teacher:" + chosen);
  }

  // "teacher/professor/instructor is/: <Name>" or "taught by <Name>"
  const roleAfter = folded.match(/\b(?:(?:teacher|professor|instructor)\s*(?::|is)|taught\s+by)\s*([A-Za-z][a-z'\u2018\u2019-]{1,24})(?:\s+([A-Za-z][a-z'\u2018\u2019-]{1,24}))?/i);
  if (roleAfter) {
    const w1 = roleAfter[1];
    const w2 = roleAfter[2];
    if (HONORIFICS.has(w1.toLowerCase())) {
      const c2 = w2 ? cleanSurname(w2) : "";
      if (c2) out.push("teacher:" + c2);
    } else {
      const c2 = w2 && isCapitalized(w2) ? cleanSurname(w2) : "";
      const c1 = cleanSurname(w1);
      const chosen = c2 || c1;
      if (chosen) out.push("teacher:" + chosen);
    }
  }

  return [...new Set(out)];
}

function extractTeachersFromText(text: string): string[] {
  if (!text.trim()) return [];
  const clauses = splitClauses(text);
  const polarity = new Map<string, boolean>();
  for (const cl of clauses) {
    for (const t of teachersFromClause(cl.text)) {
      polarity.set(t, !cl.negated);
    }
  }
  const out: string[] = [];
  for (const [t, active] of polarity) if (active) out.push(t);
  return out;
}

/**
 * Returns a consistent teacher identity key (e.g. "teacher:chen") for email senders
 * and teacher facts/mentions, or "" for non-teacher facts and email senders without names.
 * Nonempty description overrides original node fields and metadata.
 */
export function teacherKey(n: Node, description: string): string {
  const desc = (description ?? "").trim();
  if (desc) {
    const found = extractTeachersFromText(desc);
    if (found.length > 0) return found[0];
    // Also handle if description itself is an email address like "from mr.chen@school.org"
    const emailMatch = desc.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
    if (emailMatch) return teacherFromSender(emailMatch[0]);
    return "";
  }

  // If node has a sender metadata field, sender is authoritative for email identity
  const sender = n.meta?.sender?.trim() ?? "";
  if (sender) {
    return teacherFromSender(n.meta.from || sender) || teacherFromSender(sender);
  }

  // Otherwise check title + text (teacher facts, handouts naming a teacher)
  const combined = `${n.title ?? ""} ${n.text ?? ""}`.trim();
  const found = extractTeachersFromText(combined);
  return found[0] ?? "";
}

// ---- Semantic concepts ontology ----

const CONCEPTS: Record<string, string[]> = {
  // Biology
  "photosynthesis": [
    "photosynthesis", "photosynthetic", "chloroplast", "chlorophyll", "calvin cycle",
    "light reaction", "light reactions", "thylakoid", "stroma", "stomata", "autotroph", "carbon fixation",
  ],
  "cellular-respiration": [
    "atp", "adenosine triphosphate", "mitochondria", "mitochondrion", "mitochondrial",
    "cellular respiration", "respiration", "krebs cycle", "citric acid cycle", "glycolysis",
    "oxidative phosphorylation", "electron transport chain", "aerobic", "anaerobic", "fermentation", "nadh", "fadh2",
  ],
  "cell-division": [
    "mitosis", "mitotic", "meiosis", "meiotic", "spindle", "spindle fiber", "metaphase",
    "prophase", "anaphase", "telophase", "cytokinesis", "interphase", "chromatid", "centromere",
    "centrosome", "cell cycle", "cell division", "daughter cell", "diploid", "haploid", "crossing over",
  ],
  "cell-structure": [
    "cell", "organelle", "membrane", "plasma membrane", "cell membrane", "cytoplasm", "cytosol",
    "nucleus", "ribosome", "endoplasmic reticulum", "golgi", "lysosome", "vacuole", "cell wall",
    "eukaryote", "eukaryotic", "prokaryote", "prokaryotic", "phospholipid", "bilayer",
    "osmosis", "diffusion", "active transport", "passive transport", "homeostasis", "microscope",
  ],
  "genetics": [
    "dna", "rna", "mrna", "trna", "rrna", "gene", "genetic", "genetics", "allele", "chromosome",
    "mutation", "transcription", "translation", "codon", "anticodon", "punnett", "punnett square",
    "genotype", "phenotype", "dominant", "recessive", "heterozygous", "homozygous",
    "heredity", "inheritance", "genome", "double helix", "nucleotide", "replication", "crispr", "mendel",
  ],
  "enzymes-proteins": [
    "enzyme", "enzymatic", "protein", "amino acid", "polypeptide", "peptide", "substrate",
    "active site", "denature", "denaturation", "macromolecule", "lipid", "carbohydrate",
    "monosaccharide", "polysaccharide", "metabolism", "metabolic", "biomolecule",
  ],
  "evolution-ecology": [
    "evolution", "evolutionary", "natural selection", "darwin", "adaptation", "speciation", "fossil",
    "ecosystem", "biome", "food web", "food chain", "trophic", "biodiversity", "symbiosis",
    "mutualism", "parasitism", "predator", "prey", "carbon cycle", "nitrogen cycle",
    "taxonomy", "phylogeny", "cladogram", "organism", "species", "carrying capacity",
  ],
  "anatomy-physiology": [
    "neuron", "synapse", "axon", "dendrite", "circulatory", "respiratory", "digestive", "immune",
    "antibody", "antigen", "vaccine", "pathogen", "bacteria", "virus", "hormone", "endocrine",
    "nervous system", "cardiovascular", "skeletal", "muscular", "hemoglobin", "artery", "vein",
  ],

  // Chemistry
  "atomic-structure": [
    "atom", "atomic", "proton", "neutron", "electron", "orbital", "valence", "isotope",
    "ion", "cation", "anion", "periodic table", "element", "atomic number", "atomic mass",
    "bohr", "electron configuration", "electronegativity", "ionization", "subatomic",
  ],
  "chemical-bonding": [
    "covalent", "ionic", "metallic bond", "molecule", "molecular", "compound", "lewis structure",
    "vsepr", "polarity", "polar", "nonpolar", "dipole", "hydrogen bond", "intermolecular",
    "hybridization", "octet rule", "chemical bond", "van der waals",
  ],
  "stoichiometry": [
    "mole", "molar", "molarity", "molality", "stoichiometry", "stoichiometric", "avogadro",
    "limiting reactant", "limiting reagent", "percent yield", "empirical formula",
    "molecular formula", "chemical equation", "chemical reaction", "chemical reactions", "reactant", "molar mass", "grams to moles",
  ],
  "acids-bases": [
    "acid", "acidic", "base", "basic", "alkaline", "ph", "poh", "titration", "burette", "buret",
    "indicator", "endpoint", "equivalence point", "buffer", "neutralization", "hydronium",
    "hydroxide", "conjugate", "bronsted", "arrhenius", "phenolphthalein",
  ],
  "thermochemistry": [
    "enthalpy", "entropy", "gibbs", "exothermic", "endothermic", "calorimetry", "calorimeter",
    "specific heat", "hess", "activation energy", "kinetics", "reaction rate", "equilibrium",
    "le chatelier", "catalyst", "catalysis",
  ],
  "gas-laws": [
    "ideal gas", "boyle", "charles law", "avogadro law", "kelvin", "partial pressure",
    "dalton", "vapor pressure", "phase change", "boiling point", "melting point",
    "solubility", "precipitate", "molar volume", "stp",
  ],
  "organic-chem": [
    "hydrocarbon", "alkane", "alkene", "alkyne", "functional group", "isomer", "ketone",
    "aldehyde", "carboxylic", "ester", "amine", "aromatic", "benzene", "polymer", "monomer",
  ],
  "redox": [
    "oxidation", "reduction", "redox", "anode", "cathode", "galvanic", "voltaic",
    "electrolysis", "electrochemical", "half reaction", "oxidation number", "oxidizing", "reducing",
  ],

  // Physics
  "kinematics": [
    "velocity", "acceleration", "accelerate", "displacement", "projectile", "trajectory", "free fall",
    "kinematics", "kinematic", "vector", "scalar", "uniform motion", "terminal velocity",
  ],
  "dynamics": [
    "newton", "friction", "tension", "normal force", "gravity", "gravitational", "inertia",
    "free body diagram", "net force", "centripetal", "torque", "angular momentum", "rotational",
  ],
  "energy-momentum": [
    "kinetic energy", "potential energy", "joule", "conservation of energy", "momentum",
    "impulse", "collision", "elastic collision", "inelastic collision", "hooke", "mechanical energy",
  ],
  "waves-optics": [
    "wavelength", "frequency", "amplitude", "doppler", "interference", "diffraction",
    "refraction", "reflection", "snell", "optics", "photon", "electromagnetic spectrum",
    "sound wave", "standing wave", "harmonic", "concave", "convex", "focal length",
  ],
  "electricity-magnetism": [
    "circuit", "voltage", "current", "resistance", "ohm", "resistor", "capacitor", "inductor",
    "coulomb", "electric field", "magnetic field", "faraday", "lenz", "electromagnetic",
    "kirchhoff", "ampere", "volt", "watt", "solenoid", "magnetism",
  ],
  "modern-physics": [
    "quantum", "relativity", "einstein", "photoelectric", "planck", "nuclear", "radioactive",
    "half life", "fission", "fusion", "alpha decay", "beta decay", "gamma ray",
  ],

  // Math
  "quadratics": [
    "quadratic", "parabola", "parabolic", "vertex", "discriminant", "completing the square",
    "quadratic formula", "factor", "factoring", "root", "zero", "x intercept", "foil",
  ],
  "polynomials": [
    "polynomial", "monomial", "binomial", "trinomial", "synthetic division", "long division",
    "remainder theorem", "rational root", "end behavior", "leading coefficient",
  ],
  "linear-algebra": [
    "linear equation", "slope", "y intercept", "system of equations", "system by elimination", "matrix", "matrices",
    "determinant", "eigenvalue", "eigenvector", "vector space", "dot product", "cross product",
    "inequality", "linear function", "gaussian elimination",
  ],
  "functions": [
    "domain", "asymptote", "exponential", "logarithm", "logarithmic", "log", "ln",
    "inverse function", "composition", "piecewise", "rational function", "equation",
  ],
  "geometry": [
    "triangle", "polygon", "congruence", "congruent", "pythagorean", "hypotenuse",
    "theorem", "postulate", "perimeter", "circumference", "radius", "diameter",
    "chord", "bisect", "bisector", "transversal", "perpendicular", "parallel lines",
    "quadrilateral", "trapezoid", "parallelogram", "rhombus", "isosceles", "equilateral",
  ],
  "trigonometry": [
    "sine", "cosine", "tangent", "cosecant", "secant", "cotangent", "sin", "cos", "tan",
    "radian", "unit circle", "trig identity", "law of sines", "law of cosines", "polar coordinates",
  ],
  "calculus": [
    "derivative", "differentiate", "differentiation", "integral", "integrate", "integration",
    "antiderivative", "continuity", "chain rule", "product rule", "quotient rule",
    "hopital", "riemann", "taylor series", "maclaurin", "differential equation",
    "related rates", "inflection", "concavity", "fundamental theorem", "limits",
  ],
  "statistics-prob": [
    "probability", "median", "standard deviation", "variance", "normal distribution",
    "z score", "p value", "hypothesis test", "confidence interval", "regression",
    "correlation", "chi square", "binomial distribution", "permutation", "combination",
    "histogram", "boxplot", "quartile", "outlier", "expected value",
  ],

  // History & Civics & Economics
  "us-founding": [
    "revolution", "revolutionary war", "declaration of independence", "constitution",
    "constitutional", "federalist", "antifederalist", "bill of rights", "amendment",
    "colony", "colonial", "founding fathers", "articles of confederation", "continental congress",
  ],
  "us-civil-war": [
    "civil war", "slavery", "abolition", "abolitionist", "emancipation", "lincoln",
    "confederacy", "confederate", "reconstruction", "gettysburg", "secession", "antebellum", "jim crow",
  ],
  "us-modern": [
    "industrial revolution", "gilded age", "progressive era", "great depression", "new deal",
    "roosevelt", "cold war", "civil rights", "martin luther king", "mlk", "vietnam war",
    "korean war", "watergate", "suffrage", "prohibition", "imperialism", "manifest destiny",
  ],
  "world-history": [
    "renaissance", "reformation", "enlightenment", "feudalism", "medieval", "middle ages",
    "roman empire", "ancient greece", "mesopotamia", "silk road", "ottoman", "mongol",
    "french revolution", "napoleon", "decolonization", "world war", "wwi", "wwii",
    "holocaust", "treaty of versailles", "united nations", "league of nations", "dynasty",
  ],
  "government-civics": [
    "congress", "senate", "house of representatives", "supreme court", "judicial",
    "executive branch", "legislative", "checks and balances", "federalism", "electoral college",
    "election", "democracy", "republic", "parliament", "treaty", "diplomacy", "legislation",
  ],
  "economics": [
    "supply and demand", "inflation", "gdp", "fiscal policy", "monetary policy", "federal reserve",
    "tariff", "monopoly", "oligopoly", "opportunity cost", "elasticity", "recession",
    "unemployment", "trade deficit", "comparative advantage", "scarcity", "microeconomic", "macroeconomic",
  ],

  // English & Writing
  "literary-analysis": [
    "poem", "poetry", "metaphor", "simile", "symbolism", "imagery", "foreshadowing", "irony", "motif",
    "allegory", "protagonist", "antagonist", "narrator", "characterization", "soliloquy",
    "sonnet", "stanza", "iambic", "alliteration", "personification", "hyperbole",
    "rhetoric", "rhetorical", "ethos", "pathos", "logos", "juxtaposition", "oxymoron",
  ],
  "writing-essay": [
    "essay", "thesis", "thesis statement", "argumentative", "persuasive", "rhetorical analysis",
    "citation", "bibliography", "mla", "apa", "rough draft", "peer review",
    "topic sentence", "counterclaim", "synthesis essay", "works cited",
  ],
  "literature-works": [
    "shakespeare", "macbeth", "hamlet", "romeo and juliet", "othello", "gatsby",
    "mockingbird", "odyssey", "iliad", "frankenstein", "crucible", "animal farm",
    "catcher in the rye", "scarlet letter", "huckleberry finn", "grapes of wrath",
    "of mice and men", "lord of the flies", "fahrenheit 451", "brave new world", "pride and prejudice",
  ],

  // Computer Science
  "programming": [
    "algorithm", "recursion", "recursive", "linked list", "binary tree", "hash map", "hashmap",
    "binary search", "big o", "object oriented", "polymorphism", "encapsulation",
    "compiler", "debugging", "boolean", "logic gate", "hexadecimal", "sql", "database",
    "javascript", "typescript", "python", "java", "html", "css", "pseudocode", "array",
  ],

  // World Languages
  "language-grammar": [
    "conjugation", "conjugate", "preterite", "imperfect", "subjunctive", "infinitive",
    "reflexive", "participle", "irregular verb", "vocabulary", "vocab", "listening comprehension",
  ],

  // Psychology
  "psychology": [
    "conditioning", "pavlov", "skinner", "freud", "cognitive", "behavioral",
    "neurotransmitter", "hippocampus", "amygdala", "piaget", "erikson",
    "social psychology", "conformity", "milgram", "stanford prison",
  ],
};

// Build fast lookup maps for 1-gram and multi-word concept phrases
const CONCEPT_PHRASES = new Map<string, string[]>();
let MAX_CONCEPT_LEN = 1;

function registerConcept(phrase: string, key: string) {
  const words = tokenize(phrase);
  if (words.length === 0) return;
  if (words.length > MAX_CONCEPT_LEN) MAX_CONCEPT_LEN = words.length;
  const norm = words.join(" ");
  const list = CONCEPT_PHRASES.get(norm);
  if (list) {
    if (!list.includes(key)) list.push(key);
  } else {
    CONCEPT_PHRASES.set(norm, [key]);
  }
  // Also index stemmed single tokens
  if (words.length === 1) {
    const st = stemToken(words[0]);
    if (st !== words[0]) {
      const slist = CONCEPT_PHRASES.get(st);
      if (slist) {
        if (!slist.includes(key)) slist.push(key);
      } else {
        CONCEPT_PHRASES.set(st, [key]);
      }
    }
  }
}

for (const [concept, terms] of Object.entries(CONCEPTS)) {
  const key = "concept:" + concept;
  for (const term of terms) registerConcept(term, key);
}

function matchConceptsInClause(clauseText: string, record?: (key:string,term:string)=>void): string[] {
  const toks = tokenize(clauseText);
  const found: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    const maxLen = Math.min(MAX_CONCEPT_LEN, toks.length - i);
    let matchedMulti = false;
    for (let len = maxLen; len >= 2; len--) {
      const phrase = toks.slice(i, i + len).join(" ");
      const keys = CONCEPT_PHRASES.get(phrase);
      if (keys) {
        for (const k of keys) { found.push(k); record?.(k,phrase); }
        matchedMulti = true;
      }
    }
    const w = toks[i];
    const direct = CONCEPT_PHRASES.get(w);
    if (direct) {
      for (const k of direct) { found.push(k); record?.(k,w); }
    } else if (!matchedMulti) {
      const st = stemToken(w);
      const stemmed = CONCEPT_PHRASES.get(st);
      if (stemmed) {
        for (const k of stemmed) { found.push(k); record?.(k,st); }
      }
    }
  }
  return found;
}

/**
 * Returns unique semantic concept, subject, and person/teacher keys (not raw words)
 * for offline similarity. Nonempty description overrides original node fields and metadata.
 */
export function features(n: Node, description: string): string[] {
  const desc = (description ?? "").trim();
  const activeText = desc
    ? desc
    : `${n.title ?? ""} ${n.text ?? ""} ${n.meta?.course ?? ""}`.trim();

  const out = new Set<string>();

  // 1. Teacher / sender identity
  const tk = teacherKey(n, desc);
  if (tk) out.add(tk);
  for (const t of extractTeachersFromText(activeText)) out.add(t);

  // 2. Explicit non-negated subjects as semantic keys
  for (const courseTag of explicitCourses(activeText)) {
    const slug = courseTag.startsWith("course/") ? courseTag.slice(7) : courseTag;
    if (slug) out.add("subject:" + slug);
  }

  // 3. Semantic concepts from non-negated clauses (polarity tracked in order)
  const clauses = splitClauses(activeText);
  const conceptPolarity = new Map<string, boolean>();
  for (const cl of clauses) {
    for (const k of matchConceptsInClause(cl.text)) {
      conceptPolarity.set(k, !cl.negated);
    }
  }
  for (const [k, active] of conceptPolarity) {
    if (active) out.add(k);
  }

  return [...out].sort();
}

// Keep evidence, not just the similarity key. A repeated word is still one clue.
export function lessonTerms(text:string) {
  const terms = new Map<string,Set<string>>();
  for (const clause of splitClauses(text)) {
    if (clause.negated) continue;
    matchConceptsInClause(clause.text,(key,word)=>{
      const topic=key.slice('concept:'.length);
      if (!terms.has(topic)) terms.set(topic,new Set());
      terms.get(topic)!.add(word);
    });
  }
  return terms;
}
