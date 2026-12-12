// The one place the event set lives while the app runs, and where it is kept on the device.
import { appendEvents, recover } from "./alabaster.ts";
export { putBlob, getBlob, blobKeys, dropBlob, exportDatabase } from "./alabaster.ts";
import { useSyncExternalStore } from "react";
import { materialize, type Actor, type Event, type Log, type Op, type State } from "../kernel/log.ts";
import { buildIndex, type Index } from "../kernel/find.ts";
import type { Settings } from "./providers.ts";
import { request as gated } from "./gate.ts";
import { address } from "./sources/reader.ts";
import { keySig, type KeyCheck } from "./setup.ts";

export const device: string = (() => {
  let d = localStorage.getItem("mg.device");
  if (!d) { d = Math.random().toString(36).slice(2, 10); localStorage.setItem("mg.device", d); }
  // Two tabs can see the same counter. Give each pen its own identity.
  return d + "-" + crypto.randomUUID();
})();

let log: Log = new Map();
let counter = 0;
let snapshot: { log: Log; state: State; index: Index; version: number } = fresh(0);
const listeners = new Set<() => void>();

function fresh(version: number) {
  const state = materialize(log);
  return { log, state, index: buildIndex(state), version };
}
function changed() {
  snapshot = fresh(snapshot.version + 1);
  for (const l of listeners) l();
}

// One immutable recovery entry per write. A second tab may replay it safely;
// neither tab can accidentally clear another batch when its own write finishes.
const WAL = "mg.wal";
function keep(events: Event[]) {
  if (!events.length) return;
  const key = WAL + "." + crypto.randomUUID();
  try { localStorage.setItem(key, JSON.stringify(events)); } catch { /* large batch: still attempt the database write */ }
  void appendEvents(events).then(() => localStorage.removeItem(key)).catch((error) => {
    console.error(error);
    window.alert("Could not save your changes. Keep this tab open and save a JSON copy in Settings before reloading.");
  });
}

export async function load(): Promise<void> {
  const pending: Event[] = [], journal = new Map<string, string>();
  for (const key of Object.keys(localStorage)) if (key === WAL || key.startsWith(WAL + ".")) {
    const text = localStorage.getItem(key);
    if (text === null) continue;
    const entries = JSON.parse(text);
    if (!Array.isArray(entries) || entries.some((e) => !e?.id || !Array.isArray(e.stamp))) throw Error("Unreadable change list");
    for (const e of entries) pending.push(e);
    journal.set(key, text);
  }
  const all = await recover(pending);
  for (const [key, text] of journal) if (localStorage.getItem(key) === text) localStorage.removeItem(key);
  log = new Map(all.map((e) => [e.id, e]));
  for (const e of log.values()) if (e.stamp[0] > counter) counter = e.stamp[0];
  changed();
}

/** Write events. The counter is above every counter seen, so a later write wins on every device. */
export function commit(actor: Actor, ops: Op[], batch?: string): Event[] {
  const events = ops.map((op): Event => {
    counter += 1;
    return { id: device + ":" + counter, stamp: [counter, device], actor, batch, ...op };
  });
  log = new Map(log);
  for (const e of events) log.set(e.id, e);
  keep(events);
  changed();
  return events;
}

/** Take in events from another device or account (law 1: union). Returns how many were new. */
export function mergeIn(events: Event[]): number {
  const add = events.filter((e) => !log.has(e.id));
  if (!add.length) return 0;
  log = new Map(log);
  for (const e of add) { log.set(e.id, e); if (e.stamp[0] > counter) counter = e.stamp[0]; }
  keep(add);
  changed();
  return add.length;
}

export const now = () => snapshot;
export function useStore() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => snapshot);
}

// Settings stay on this device and are never synced: they hold the key.
const DEFAULTS: Settings = { provider: "radius", baseUrl: "https://radius.pi.dev/v1", key: "", model: "claude-haiku-5-5", googleClientId: "" };
export function settings(): Settings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("mg.settings") ?? "{}") }; } catch { return DEFAULTS; }
}
export function saveSettings(s: Settings) { localStorage.setItem("mg.settings", JSON.stringify(s)); }
/** The app's way out: every module asks through this. */
export const request = (url: string, init?: RequestInit) => gated(modelHost(), url, init, settings().googleWay === "reader" ? address(settings().googleReader ?? "") : settings().googleScript ?? "");
export const modelHost = () => { try { return new URL(settings().baseUrl).host; } catch { return ""; } };

// What the AI provider last said to the key, for the setup checklist. An answer ticks it; a refusal (the provider's own
// 4xx, not a busy or broken provider, and not a lost network) marks it. Kept with the settings asked with, never the key.
export const keyCheck = (): KeyCheck | null => { try { return JSON.parse(localStorage.getItem("mg.key.check") ?? "null"); } catch { return null; } };
export async function tried<T>(s: Settings, asking: Promise<T>): Promise<T> {
  const keep = (ok: boolean, note: string) => { const was = keyCheck(), sig = keySig(s); if (!was || was.sig !== sig || was.ok !== ok || was.note !== note) localStorage.setItem("mg.key.check", JSON.stringify({ sig, ok, note })); };
  try { const r = await asking; keep(true, ""); return r; }
  catch (e) {
    const m = /^The AI provider answered (4\d\d): ([\s\S]*)/.exec(e instanceof Error ? e.message : "");
    if (m && m[1] !== "429" && m[1] !== "408") {
      let why = m[2];
      try { const j = JSON.parse(why); why = j.error?.message ?? j.message ?? (typeof j.error === "string" ? j.error : why); } catch { /* not JSON: said as it came */ }
      keep(false, `It answered ${m[1]}: ${String(why).replace(/\s+/g, " ").slice(0, 140)}`);
    }
    throw e;
  }
}

export const field = (s: State, node: string, name: string) => s.fields.get(node)?.get(name);
