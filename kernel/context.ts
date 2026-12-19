import * as policy from "./policy.generated.ts";
import { aboutOf, day, titleOf } from "./find.ts";
import type { Node, State } from "./log.ts";

export type DeadlineContext = {
  uncertain: boolean;
  known: string;
  unknown: string;
};

const DAY = policy.DAY;
export const STALE_DAYS = 30;
export const STALE_MS = STALE_DAYS * DAY;

const RECURRING_TITLE_RE =
  /\b(?:project\s+week|week(?:ly)?\s+(?:report|reflection|journal|log|check[- ]?in|update|progress|summary|review)|(?:project|progress|status|sprint|cycle)\s+(?:report|reflection|check[- ]?in|update|log|review)|check[- ]?in)\b/i;

const RECURRING_BODY_RE =
  /\b(?:project\s+week|weekly\s+(?:report|reflection|journal|log|check[- ]?in|update|progress)|(?:project|sprint|cycle)\s+week)\b/i;

const normText = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function parseDue(raw: string | undefined): number {
  if (!raw || !raw.trim()) return NaN;
  const n = Number(raw);
  return Number.isFinite(n) ? n : NaN;
}

function courseKeys(s: State, n: Node): string[] {
  const keys: string[] = [];
  const cm = n.id.match(/^classroom:([^:]+):/);
  if (cm) keys.push("cid:" + cm[1]);
  const metaCourse = normText(n.meta.course ?? "");
  if (metaCourse) {
    keys.push("name:" + metaCourse);
    return keys;
  }
  const tags = s.tags.get(n.id);
  if (tags) {
    for (const t of tags) {
      if (t.startsWith("course/")) {
        const c = normText(t.slice(7));
        if (c) keys.push("name:" + c);
      }
    }
  }
  return keys;
}

export type AssignmentSeriesIndex = Map<string, number>;

/**
 * Precomputes the latest due date per (course, normalized assignment title)
 * across non-dismissed assignment nodes so batch callers stay O(N).
 */
export function assignmentSeriesIndex(s: State): AssignmentSeriesIndex {
  const latest = new Map<string, number>();
  for (const n of s.nodes.values()) {
    if (n.kind !== "assignment") continue;
    const f = s.fields.get(n.id);
    if (f?.get("dismissed") === "1") continue;
    const due = parseDue(f?.get("due") ?? n.meta.due);
    if (!Number.isFinite(due)) continue;
    const normTitle = normText(titleOf(s, n));
    if (!normTitle || normTitle === "untitled") continue;
    for (const ck of courseKeys(s, n)) {
      const key = ck + "\0" + normTitle;
      const prev = latest.get(key);
      if (prev === undefined || due > prev) latest.set(key, due);
    }
  }
  return latest;
}

function findNewerSameAssignment(
  s: State,
  n: Node,
  due: number,
  normTitle: string,
  index?: AssignmentSeriesIndex,
): number | null {
  if (!normTitle || normTitle === "untitled") return null;
  const keys = courseKeys(s, n);
  if (!keys.length) return null;

  if (index) {
    let best = -Infinity;
    for (const ck of keys) {
      const maxDue = index.get(ck + "\0" + normTitle);
      if (maxDue !== undefined && maxDue > due && maxDue > best) best = maxDue;
    }
    return Number.isFinite(best) ? best : null;
  }

  const keySet = new Set(keys);
  let best = -Infinity;
  for (const other of s.nodes.values()) {
    if (other.id === n.id || other.kind !== "assignment") continue;
    const of = s.fields.get(other.id);
    if (of?.get("dismissed") === "1") continue;
    const otherDue = parseDue(of?.get("due") ?? other.meta.due);
    if (!Number.isFinite(otherDue) || otherDue <= due) continue;
    if (normText(titleOf(s, other)) !== normTitle) continue;
    if (!courseKeys(s, other).some((ck) => keySet.has(ck))) continue;
    if (otherDue > best) best = otherDue;
  }
  return Number.isFinite(best) ? best : null;
}

/**
 * Evaluates whether a node's deadline has uncertain context and should be kept
 * visible as 'Needs context' instead of Overdue/Today.
 * Returns { uncertain, known, unknown } with `unknown` empty when clear.
 */
export function deadlineContext(
  s: State,
  id: string,
  now: number,
  index?: AssignmentSeriesIndex,
): DeadlineContext {
  const n = s.nodes.get(id);
  if (!n || !Number.isFinite(now)) return { uncertain: false, known: "", unknown: "" };

  const f = s.fields.get(id);
  const userDueRaw = f?.get("due");
  const hasUserDue = userDueRaw !== undefined;
  const due = parseDue(hasUserDue ? userDueRaw : n.meta.due);
  if (!Number.isFinite(due)) return { uncertain: false, known: "", unknown: "" };

  if (f?.get("done") === "1") return { uncertain: false, known: "Marked done.", unknown: "" };
  if (f?.get("dismissed") === "1") return { uncertain: false, known: "Dismissed.", unknown: "" };
  if (f?.get("deadlineConfirmed") === String(due)) {
    return { uncertain: false, known: "Confirmed still due.", unknown: "" };
  }
  if (hasUserDue) return { uncertain: false, known: "Deadline set by you.", unknown: "" };
  if (n.kind !== "assignment") return { uncertain: false, known: "", unknown: "" };
  if (due >= now) return { uncertain: false, known: "", unknown: "" };

  const title = titleOf(s, n) || "(untitled)";
  const normTitle = normText(title);
  const course = n.meta.course?.trim() || "";
  const label = course ? `Imported ${course} assignment` : "Imported school assignment";
  const dueLabel = day(due);
  const ageMs = now - due;
  const daysAgo = Math.floor(ageMs / DAY);
  const stale = ageMs >= STALE_MS;

  const newerDue = findNewerSameAssignment(s, n, due, normTitle, index);
  if (newerDue !== null) {
    return {
      uncertain: true,
      known: `${label} due ${dueLabel}; a newer "${title}" is in the same course (due ${day(newerDue)}).`,
      unknown: "Does the earlier deadline still apply, or was it for a previous cycle?",
    };
  }

  const about = aboutOf(s, n);
  const recurring =
    RECURRING_TITLE_RE.test(title) ||
    RECURRING_BODY_RE.test(about + "\n" + n.text.slice(0, 600));
  if (recurring) {
    return {
      uncertain: true,
      known: `${label} due ${dueLabel}${stale ? ` (${daysAgo} days ago)` : ""}.`,
      unknown: "Does this belong to the current cycle or a previous one?",
    };
  }

  if (stale) {
    return {
      uncertain: true,
      known: `${label} due ${dueLabel} (${daysAgo} days ago) with no confirmation that it is still due.`,
      unknown: "Is this older assignment still required?",
    };
  }

  return {
    uncertain: false,
    known: `${label} due ${dueLabel}.`,
    unknown: "",
  };
}
