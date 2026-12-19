import * as policy from "./policy.generated.ts";
import { assignmentSeriesIndex, deadlineContext } from "./context.ts";
import type { State } from "./log.ts";

// ---- React: which bucket a due thing falls in (law 8) ----
export type Bucket = "none" | "overdue" | "today" | "week" | "later";
export const DAY = policy.DAY;
const buckets = { Closed:'none', Overdue:'overdue', Today:'today', Week:'week', Later:'later' } as const;

/** due and now in ms; dayEnd is the end of the user's current day. closed = done or dismissed. */
export function bucket(due: number, now: number, dayEnd: number, closed: boolean): Bucket {
  return buckets[policy.bucket(due, now, dayEnd, closed)];
}

/** Putting a due thing off: `days` days after today, at the time of day it was due. Always later than now for days >= 1. */
export function snooze(due: number, now: number, days: number): number {
  const d = new Date(due), t = new Date(now);
  return new Date(t.getFullYear(), t.getMonth(), t.getDate() + days, d.getHours(), d.getMinutes()).getTime();
}

export function reminders(s: State, now: number, dayEnd: number): Record<Bucket, string[]> & { context: string[] } {
  const out: Record<Bucket, string[]> & { context: string[] } = {
    none: [], overdue: [], today: [], week: [], later: [], context: [],
  };
  const series = assignmentSeriesIndex(s);
  for (const n of s.nodes.values()) {
    const f = s.fields.get(n.id);
    const raw = f?.get("due") ?? n.meta.due;
    const due = raw?.trim() ? Number(raw) : NaN;
    if (!Number.isFinite(due)) continue; // no due date: not a reminder
    const closed = f?.get("done") === "1" || f?.get("dismissed") === "1";
    if (!closed && deadlineContext(s, n.id, now, series).uncertain) {
      out.context.push(n.id);
      continue;
    }
    out[bucket(due, now, dayEnd, closed)].push(n.id);
  }
  return out;
}

// ---- The gate: the one place anything leaves the app (laws 6 and 7) ----
// The agent may do anything inside the app. What reaches outside is classed here, and the
// class decides. Unknown things are classed "reach" and refused: the list of what is refused
// does not have to be complete for the gate to hold.
export type Effect =
  | "inside" // events in the log: tags, links, layout, views, extensions
  | "read" // GET from a service the user connected
  | "own" // write into the app's own Drive folder or the user's own calendar
  | "model" // a call to the user's AI provider
  | "handoff" // open the place where the user submits
  | "reach" // anything another person would receive: send, share, post, comment, invite
  | "work"; // producing the content of the user's schoolwork
export type Verdict = "allow" | "tap" | "deny";

const effects: Effect[] = ["inside", "read", "own", "model", "handoff", "reach", "work"];
const verdicts = { Allow:"allow", Tap:"tap", Deny:"deny" } as const;
export function gate(effect: Effect, tapped: boolean): Verdict {
  const code = effects.indexOf(effect);
  return verdicts[policy.gate(code < 0 ? 255 : code, tapped)];
}

/** Class of a web request. Anything not recognised as a read, an own-folder write or the model is "reach". */
export function classify(method: string, url: string, modelHost: string, script = ""): Effect {
  let u: URL;
  try { u = new URL(url); } catch { return "reach"; }
  if (u.protocol !== "https:") return "reach";
  if (u.host === modelHost) return "model";
  const m = method.toUpperCase();
  // The paired school connector: a single, read-only page of changes.
  if (m === "GET" && /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev\/sync$/.test(script) &&
      u.href === script + u.search && /^\?after=\d+$/.test(u.search)) return "read";
  // the user's own Apps Script (the one address they set, and only asked, never told): a read
  if (script && m === "GET" && u.host === "script.google.com" && /^\/macros\/s\/[\w-]+\/exec$/.test(u.pathname) && u.origin + u.pathname === script.split("?")[0]) return "read";
  // what the reader on the user's own Mac left for the app (sealed; one address, only asked): a read
  if (script && m === "GET" && u.host === "api.github.com" && /^\/gists\/[0-9a-f]{20,40}$/.test(u.pathname) && !u.search && u.href === script) return "read";
  const google = u.host === "www.googleapis.com" || u.host.endsWith(".googleapis.com");
  if (!google) return "reach";
  const p = u.pathname;
  if (/\/(send|drafts|permissions|comments|replies|turnIn|reclaim|invitations|acl|watch)\b/i.test(p)) return "reach";
  if (m === "GET") return "read";
  if (u.host === "www.googleapis.com" && /^\/(upload\/)?drive\/v3\/files/.test(p)) return "own"; // scope drive.file: only its own files
  if (u.host === "www.googleapis.com" && /^\/calendar\/v3\/calendars\/primary\/events/.test(p) && !u.searchParams.has("sendUpdates")) return "own";
  return "reach";
}
