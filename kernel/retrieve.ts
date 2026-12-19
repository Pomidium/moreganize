/**
 * Pure TypeScript ranked search engine for Organizer "All items" rows.
 *
 * Supported query syntax (all positive clauses are ANDed; prefix any clause with `-` to negate):
 * - Unstructured terms: `word` (substring match on folded `row.search`, ranked by title/metadata/word-boundary hits)
 * - Quoted phrases: `"exact phrase"` (whitespace-normalized substring match)
 * - Accent folding: Latin combining diacritics (U+0300–U+036F) are folded (`cafe` <-> `café`) while CJK/Kana are preserved
 * - Project filter (exact, case/accent-insensitive): `project:name` or `project:"name here"`
 * - Workflow/status filter: `is:waiting|next|done|inbox|today|reference|open|overdue`
 *   - `inbox`/`next`/`waiting`/`reference` match open (`!done`) items in that stage (matching Organizer lists)
 *   - `done` matches `item.done`; `open` matches `!item.done`
 *   - `today` matches `item.today`
 *   - `overdue` matches open, non-dismissed, non-'Needs context' items with `status === 'Overdue'` or `due < clock`
 * - Kind filter (exact, case/accent-insensitive): `type:note`, `type:assignment`, etc.
 * - Due-date filters (local time, evaluated against `item.due`; items with `due === null` do not match):
 *   - `before:<date>` / `after:<date>`
 *   - `<date>` accepts `today`, `tomorrow`, `yesterday`, `YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM` (or `"YYYY-MM-DD HH:MM"`).
 *   - Day-granularity semantics (local calendar day via `new Date(y, m - 1, d)`):
 *     - `before:YYYY-MM-DD` matches `due < startOfLocalDay(YYYY-MM-DD)` (strictly before that day)
 *     - `after:YYYY-MM-DD` matches `due >= startOfNextLocalDay(YYYY-MM-DD)` (strictly after that day)
 *   - Datetime-granularity semantics (`YYYY-MM-DDTHH:MM`):
 *     - `before:` matches `due < timestamp`; `after:` matches `due > timestamp`
 *   - Invalid dates (e.g. `before:2026-02-30` or `before:nope`) match nothing (never throw).
 *
 * Ranking:
 * - Exact title matches outrank title prefixes, whole-word title matches, title substrings,
 *   project/subject/topic metadata matches, and incidental body matches.
 * - Ties preserve original input order (stable sort).
 */

export type Retrievable = {
  id: string;
  title: string;
  kind: string;
  names: string[];
  stage: string;
  done: boolean;
  today: boolean;
  due: number | null;
  status: string;
  search: string;
  subjects?: string[];
  topics?: string[];
};

const NON_ASCII = /[^\x00-\x7f]/;
const DIACRITICS = /[\u0300-\u036f]/g;
const SPACE = /\s+/g;
const MULTI_SPACE = /[^\S ]|  /;
const NON_WORD_UNICODE = /[\s\p{P}\p{S}]/u;
const DATE_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[t ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/i;

const IS_VALUES = new Set([
  'waiting',
  'next',
  'done',
  'inbox',
  'today',
  'reference',
  'open',
  'overdue',
]);

type TextTerm = {
  value: string;
  phrase: boolean;
  negated: boolean;
};

type DateBound = {
  kind: 'before' | 'after';
  /** Timestamp threshold in ms, or null if the date literal was invalid. */
  ms: number | null;
  /** True when `after` uses `>=` (day-granularity start of next local day); false for `>` (exact datetime). */
  inclusive: boolean;
  negated: boolean;
};

type Filter =
  | { kind: 'project'; value: string; negated: boolean }
  | { kind: 'is'; value: string; negated: boolean }
  | { kind: 'type'; value: string; negated: boolean }
  | DateBound;

type ParsedQuery = {
  positives: TextTerm[];
  negatives: TextTerm[];
  filters: Filter[];
  fullQuery: string;
};

function fold(s: string): string {
  return NON_ASCII.test(s)
    ? s.normalize('NFD').replace(DIACRITICS, '').normalize('NFC').toLowerCase()
    : s.toLowerCase();
}

function foldClean(s: string): string {
  const f = fold(s).trim();
  return MULTI_SPACE.test(f) ? f.replace(SPACE, ' ') : f;
}

const EMPTY_STRINGS: readonly string[] = [];

// Per-item lazy cache of folded fields. Every entry stores its source snapshot
// so in-place mutations on a Retrievable (including array mutations) never serve stale data.
type ItemCache = {
  searchSrc?: string;
  search?: string;
  searchClean?: string;
  titleSrc?: string;
  title?: string;
  kindSrc?: string;
  kind?: string;
  stageSrc?: string;
  stage?: string;
  namesSrc?: readonly string[];
  names?: readonly string[];
  subjectsSrc?: readonly string[];
  subjects?: readonly string[];
  topicsSrc?: readonly string[];
  topics?: readonly string[];
  meta?: readonly string[];
};

const itemCache = new WeakMap<Retrievable, ItemCache>();

function getCache(item: Retrievable): ItemCache {
  let c = itemCache.get(item);
  if (!c) {
    c = {
      searchSrc: undefined,
      search: undefined,
      searchClean: undefined,
      titleSrc: undefined,
      title: undefined,
      kindSrc: undefined,
      kind: undefined,
      stageSrc: undefined,
      stage: undefined,
      namesSrc: undefined,
      names: undefined,
      subjectsSrc: undefined,
      subjects: undefined,
      topicsSrc: undefined,
      topics: undefined,
      meta: undefined,
    };
    itemCache.set(item, c);
  }
  return c;
}

function sameStrings(
  snap: readonly string[] | undefined,
  curr: readonly string[] | undefined,
): boolean {
  if (!curr || curr.length === 0) return !snap || snap.length === 0;
  if (!snap || snap.length !== curr.length) return false;
  for (let i = 0; i < snap.length; i++) {
    if (snap[i] !== curr[i]) return false;
  }
  return true;
}

function foldList(list: readonly string[] | undefined): readonly string[] {
  if (!list || list.length === 0) return EMPTY_STRINGS;
  const out = new Array<string>(list.length);
  for (let i = 0; i < list.length; i++) out[i] = foldClean(list[i]);
  return out;
}

function getSearch(item: Retrievable, c: ItemCache): string {
  if (c.searchSrc === item.search && c.search !== undefined) return c.search;
  const text = fold(item.search);
  c.searchSrc = item.search;
  c.search = text;
  c.searchClean = undefined;
  return text;
}

function getSearchClean(item: Retrievable, c: ItemCache): string {
  const raw = getSearch(item, c);
  if (c.searchClean !== undefined) return c.searchClean;
  const clean = MULTI_SPACE.test(raw) ? raw.replace(SPACE, ' ') : raw;
  c.searchClean = clean;
  return clean;
}

function getTitle(item: Retrievable, c: ItemCache): string {
  if (c.titleSrc === item.title && c.title !== undefined) return c.title;
  c.titleSrc = item.title;
  return (c.title = foldClean(item.title));
}

function getKind(item: Retrievable, c: ItemCache): string {
  if (c.kindSrc === item.kind && c.kind !== undefined) return c.kind;
  c.kindSrc = item.kind;
  return (c.kind = foldClean(item.kind));
}

function getStage(item: Retrievable, c: ItemCache): string {
  if (c.stageSrc === item.stage && c.stage !== undefined) return c.stage;
  c.stageSrc = item.stage;
  return (c.stage = foldClean(item.stage));
}

function getNames(item: Retrievable, c: ItemCache): readonly string[] {
  if (c.names !== undefined && sameStrings(c.namesSrc, item.names)) {
    return c.names;
  }
  c.namesSrc = item.names.length > 0 ? item.names.slice() : EMPTY_STRINGS;
  c.names = foldList(item.names);
  c.meta = undefined;
  return c.names;
}

function getMeta(item: Retrievable, c: ItemCache): readonly string[] {
  const namesOk = c.names !== undefined && sameStrings(c.namesSrc, item.names);
  const subjOk = c.subjects !== undefined && sameStrings(c.subjectsSrc, item.subjects);
  const topicOk = c.topics !== undefined && sameStrings(c.topicsSrc, item.topics);
  if (c.meta !== undefined && namesOk && subjOk && topicOk) {
    return c.meta;
  }
  const names = namesOk ? c.names! : getNames(item, c);
  if (!subjOk) {
    c.subjectsSrc =
      item.subjects && item.subjects.length > 0 ? item.subjects.slice() : EMPTY_STRINGS;
    c.subjects = foldList(item.subjects);
  }
  if (!topicOk) {
    c.topicsSrc =
      item.topics && item.topics.length > 0 ? item.topics.slice() : EMPTY_STRINGS;
    c.topics = foldList(item.topics);
  }
  const subj = c.subjects!;
  const topics = c.topics!;
  if (subj.length === 0 && topics.length === 0) {
    c.meta = names;
  } else if (names.length === 0 && topics.length === 0) {
    c.meta = subj;
  } else if (names.length === 0 && subj.length === 0) {
    c.meta = topics;
  } else {
    const merged = new Array<string>(names.length + subj.length + topics.length);
    let k = 0;
    for (let i = 0; i < names.length; i++) merged[k++] = names[i];
    for (let i = 0; i < subj.length; i++) merged[k++] = subj[i];
    for (let i = 0; i < topics.length; i++) merged[k++] = topics[i];
    c.meta = merged;
  }
  return c.meta;
}

function isWordChar(s: string, i: number): boolean {
  if (i < 0 || i >= s.length) return false;
  const c = s.charCodeAt(i);
  if (c >= 97 && c <= 122) return true; // a-z
  if (c >= 48 && c <= 57) return true;  // 0-9
  if (c < 128) return false;            // ASCII space/punctuation
  return !NON_WORD_UNICODE.test(s[i]);
}

function hasWholeWordFrom(haystack: string, needle: string, firstPos: number): boolean {
  let pos = firstPos;
  while (pos !== -1) {
    if (!isWordChar(haystack, pos - 1) && !isWordChar(haystack, pos + needle.length)) {
      return true;
    }
    pos = haystack.indexOf(needle, pos + 1);
  }
  return false;
}

function hasWholeWord(haystack: string, needle: string): boolean {
  if (!needle) return false;
  return hasWholeWordFrom(haystack, needle, haystack.indexOf(needle));
}

// 0=none, 1=substring, 2=whole-word, 3=prefix, 4=prefix-word-boundary, 5=exact
function titleMatchKind(title: string, needle: string): number {
  if (title === needle) return 5;
  const pos = title.indexOf(needle);
  if (pos === -1) return 0;
  if (pos === 0) return !isWordChar(title, needle.length) ? 4 : 3;
  return hasWholeWordFrom(title, needle, pos) ? 2 : 1;
}

function parseDateBound(
  kind: 'before' | 'after',
  raw: string,
  clock: number,
  negated: boolean,
): DateBound {
  const v = foldClean(raw);
  const now = new Date(Number.isFinite(clock) ? clock : Date.now());
  const y0 = now.getFullYear();
  const m0 = now.getMonth();
  const d0 = now.getDate();

  let dayOffset: number | null = null;
  if (v === 'today') dayOffset = 0;
  else if (v === 'tomorrow') dayOffset = 1;
  else if (v === 'yesterday') dayOffset = -1;

  if (dayOffset !== null) {
    const ms =
      kind === 'before'
        ? new Date(y0, m0, d0 + dayOffset, 0, 0, 0, 0).getTime()
        : new Date(y0, m0, d0 + dayOffset + 1, 0, 0, 0, 0).getTime();
    return { kind, ms, inclusive: kind === 'after', negated };
  }

  const m = DATE_RE.exec(v);
  if (!m) return { kind, ms: null, inclusive: false, negated };

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hasTime = m[4] !== undefined;
  const hour = hasTime ? Number(m[4]) : 0;
  const minute = hasTime ? Number(m[5]) : 0;
  const second = m[6] !== undefined ? Number(m[6]) : 0;

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return { kind, ms: null, inclusive: false, negated };
  }

  const check = new Date(year, month - 1, day, hour, minute, second, 0);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    return { kind, ms: null, inclusive: false, negated };
  }

  if (hasTime) {
    return { kind, ms: check.getTime(), inclusive: false, negated };
  }

  const ms =
    kind === 'before'
      ? check.getTime()
      : new Date(year, month - 1, day + 1, 0, 0, 0, 0).getTime();
  return { kind, ms, inclusive: kind === 'after', negated };
}

type RawToken = {
  negated: boolean;
  key: string | null;
  value: string;
  quoted: boolean;
};

function tokenize(query: string): RawToken[] {
  const tokens: RawToken[] = [];
  const len = query.length;
  let i = 0;

  const readQuoted = (): string => {
    i++; // skip opening "
    let out = '';
    while (i < len) {
      const ch = query[i];
      if (ch === '\\' && i + 1 < len && (query[i + 1] === '"' || query[i + 1] === '\\')) {
        out += query[i + 1];
        i += 2;
        continue;
      }
      if (ch === '"') {
        i++; // skip closing "
        break;
      }
      out += ch;
      i++;
    }
    return out;
  };

  while (i < len) {
    while (i < len && /\s/.test(query[i])) i++;
    if (i >= len) break;

    let negated = false;
    if (query[i] === '-' && i + 1 < len && !/\s/.test(query[i + 1])) {
      negated = true;
      i++;
    } else if (query[i] === '-' && (i + 1 >= len || /\s/.test(query[i + 1]))) {
      // Bare hyphen surrounded by whitespace: ignore rather than excluding everything.
      i++;
      continue;
    }

    if (query[i] === '"') {
      const value = readQuoted();
      tokens.push({ negated, key: null, value, quoted: true });
      continue;
    }

    const start = i;
    while (i < len && !/\s/.test(query[i]) && query[i] !== '"') i++;

    const head = query.slice(start, i);
    const colon = head.indexOf(':');

    if (colon > 0 && colon === head.length - 1 && i < len && query[i] === '"') {
      // key:"quoted value"
      const key = head.slice(0, colon).toLowerCase();
      const value = readQuoted();
      tokens.push({ negated, key, value, quoted: true });
    } else if (colon > 0 && colon < head.length - 1) {
      // key:unquoted (may be followed immediately by quotes in weird input, keep simple)
      const key = head.slice(0, colon).toLowerCase();
      const value = head.slice(colon + 1);
      tokens.push({ negated, key, value, quoted: false });
    } else {
      tokens.push({ negated, key: null, value: head, quoted: false });
    }
  }

  return tokens;
}

function parseQuery(query: string, clock: number): ParsedQuery {
  const positives: TextTerm[] = [];
  const negatives: TextTerm[] = [];
  const filters: Filter[] = [];

  for (const tok of tokenize(query)) {
    const { negated, key, value, quoted } = tok;

    if (key === 'project') {
      const cleaned = foldClean(value);
      filters.push({ kind: 'project', value: cleaned, negated });
      continue;
    }

    if (key === 'type') {
      const cleaned = foldClean(value);
      filters.push({ kind: 'type', value: cleaned, negated });
      continue;
    }

    if (key === 'is') {
      const cleaned = foldClean(value);
      if (IS_VALUES.has(cleaned)) {
        filters.push({ kind: 'is', value: cleaned, negated });
        continue;
      }
      // Unknown `is:` value falls back to unstructured search term.
    }

    if (key === 'before' || key === 'after') {
      filters.push(parseDateBound(key, value, clock, negated));
      continue;
    }

    const rawText = key !== null ? `${key}:${value}` : value;
    const cleaned = foldClean(rawText);
    if (!cleaned) continue;

    const term: TextTerm = { value: cleaned, phrase: quoted, negated };
    if (negated) negatives.push(term);
    else positives.push(term);
  }

  const fullQuery = positives.map(t => t.value).join(' ');
  return { positives, negatives, filters, fullQuery };
}

function filterCost(f: Filter): number {
  if (f.kind === 'project') return 3;
  if (f.kind === 'type') return 2;
  if (
    f.kind === 'is' &&
    f.value !== 'done' &&
    f.value !== 'open' &&
    f.value !== 'today' &&
    f.value !== 'overdue'
  ) {
    return 2;
  }
  return 1;
}

function matchesFilter(
  item: Retrievable,
  f: Filter,
  clock: number,
  finiteClock: boolean,
): boolean {
  let ok = false;

  switch (f.kind) {
    case 'project':
      if (f.value.length > 0 && item.names.length > 0) {
        const names = getNames(item, getCache(item));
        for (let i = 0; i < names.length; i++) {
          if (names[i] === f.value) {
            ok = true;
            break;
          }
        }
      }
      break;
    case 'type':
      ok = f.value.length > 0 && getKind(item, getCache(item)) === f.value;
      break;
    case 'is':
      switch (f.value) {
        case 'done':
          ok = item.done;
          break;
        case 'open':
          ok = !item.done;
          break;
        case 'today':
          ok = item.today;
          break;
        case 'overdue':
          ok =
            !item.done &&
            item.status !== 'Dismissed' &&
            item.status !== 'Needs context' &&
            (item.status === 'Overdue' || (item.due !== null && finiteClock && item.due < clock));
          break;
        default:
          // inbox, next, waiting, reference
          ok = !item.done && getStage(item, getCache(item)) === f.value;
          break;
      }
      break;
    case 'before':
      ok = f.ms !== null && item.due !== null && item.due < f.ms;
      break;
    case 'after':
      ok =
        f.ms !== null &&
        item.due !== null &&
        (f.inclusive ? item.due >= f.ms : item.due > f.ms);
      break;
  }

  return f.negated ? !ok : ok;
}

const SINGLE_TITLE_SCORE = [0, 225, 400, 430, 620, 1200] as const;
const FULL_TITLE_SCORE = [0, 180, 300, 350, 500, 1000] as const;
const TERM_TITLE_SCORE = [0, 45, 100, 80, 120, 200] as const;

function scoreMeta(meta: readonly string[], t: string): number {
  let bestMeta = 0;
  for (let j = 0; j < meta.length; j++) {
    const entry = meta[j];
    if (entry === t) return 40;
    if (bestMeta < 25) {
      const pos = entry.indexOf(t);
      if (pos !== -1) {
        if (hasWholeWordFrom(entry, t, pos)) {
          bestMeta = 25;
        } else if (bestMeta < 12) {
          bestMeta = 12;
        }
      }
    }
  }
  return bestMeta;
}

function scoreItem(
  item: Retrievable,
  cache: ItemCache,
  foldedSearch: string,
  positives: TextTerm[],
  fullQuery: string,
  firstPos: number,
): number {
  const title = getTitle(item, cache);
  const meta = getMeta(item, cache);

  // Fast path for the common single-term query: fullQuery === positives[0].value
  if (positives.length === 1) {
    const t = positives[0].value;
    let score = SINGLE_TITLE_SCORE[titleMatchKind(title, t)];
    if (meta.length > 0) score += scoreMeta(meta, t);
    score += (firstPos >= 0 ? hasWholeWordFrom(foldedSearch, t, firstPos) : hasWholeWord(foldedSearch, t))
      ? 15
      : 5;
    return score;
  }

  let score = fullQuery ? FULL_TITLE_SCORE[titleMatchKind(title, fullQuery)] : 0;
  let titleHits = 0;

  for (let i = 0; i < positives.length; i++) {
    const t = positives[i].value;
    const kind = titleMatchKind(title, t);
    if (kind > 0) {
      score += TERM_TITLE_SCORE[kind];
      titleHits++;
    }
    if (meta.length > 0) score += scoreMeta(meta, t);
    score += hasWholeWord(foldedSearch, t) ? 15 : 5;
  }

  if (titleHits === positives.length) {
    score += 120;
  }

  return score;
}

/**
 * Filter and rank Organizer items against `query` at local timestamp `clock`.
 * Returns a new array; never mutates `items`.
 */
export function retrieve<T extends Retrievable>(
  items: readonly T[],
  query: string,
  clock: number,
): T[] {
  const parsed = parseQuery(query, clock);
  const { positives, negatives, filters, fullQuery } = parsed;

  if (positives.length === 0 && negatives.length === 0 && filters.length === 0) {
    return items.slice();
  }

  if (filters.length > 1) {
    filters.sort((a, b) => filterCost(a) - filterCost(b));
  }

  const finiteClock = Number.isFinite(clock);
  const hasPositives = positives.length > 0;
  // Quoted phrases may span lines. Normalize once, so every match and
  // scoring offset refers to the same text, even with negative phrases.
  const hasPhrase = positives.some(t => t.phrase) || negatives.some(t => t.phrase);
  const needSearch = hasPositives || negatives.length > 0;

  const out: T[] | null = hasPositives ? null : [];
  const scored: { item: T; score: number }[] | null = hasPositives ? [] : null;
  let prevScore = Infinity;
  let needSort = false;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];

    // 1. Cheap structured filters first
    let pass = true;
    for (let f = 0; f < filters.length; f++) {
      if (!matchesFilter(item, filters[f], clock, finiteClock)) {
        pass = false;
        break;
      }
    }
    if (!pass) continue;

    // 2. Text matching on folded row.search
    let cache: ItemCache | undefined;
    let foldedSearch = '';
    let firstPos = -1;
    if (needSearch) {
      cache = getCache(item);
      foldedSearch = hasPhrase ? getSearchClean(item, cache) : getSearch(item, cache);
      for (const term of positives) {
        firstPos = foldedSearch.indexOf(term.value);
        if (firstPos < 0) { pass = false; break; }
      }
      if (!pass) continue;
      for (const term of negatives) {
        if (foldedSearch.includes(term.value)) { pass = false; break; }
      }
      if (!pass) continue;
    }

    // 3. Collect or score matched item
    if (hasPositives) {
      const score = scoreItem(item, cache!, foldedSearch, positives, fullQuery, firstPos);
      if (score > prevScore) needSort = true;
      prevScore = score;
      scored!.push({ item, score });
    } else {
      out!.push(item);
    }
  }

  if (!hasPositives) {
    return out!;
  }

  if (needSort) {
    scored!.sort((a, b) => b.score - a.score);
  }

  const ranked = new Array<T>(scored!.length);
  for (let i = 0; i < scored!.length; i++) ranked[i] = scored![i].item;
  return ranked;
}
