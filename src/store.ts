// The one place the event set lives while the app runs, and where it is kept on the device.
import { createStore, get, set, setMany, values, del, keys } from "idb-keyval";
import { useSyncExternalStore } from "react";
import { materialize, type Actor, type Event, type Log, type Op, type State } from "../kernel/log.ts";
import { buildIndex, type Index } from "../kernel/find.ts";
import type { Settings } from "./providers.ts";
import { request as gated } from "./gate.ts";
import { address } from "./sources/reader.ts";
import { keySig, type KeyCheck } from "./setup.ts";

const eventsDb = createStore("moreganize-events", "events");
const blobsDb = createStore("moreganize-blobs", "blobs");

export const device: string = (() => {
  let d = localStorage.getItem("mg.device");
  if (!d) { d = Math.random().toString(36).slice(2, 10); localStorage.setItem("mg.device", d); }
  return d;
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

// A change is first written, at once, to a small list that survives a sudden close (localStorage is immediate),
// then to the device's database (which is not). The list is emptied as the database confirms.
const WAL = "mg.wal";
let unconfirmed: Event[] = [];
function keep(events: Event[]) {
  unconfirmed = unconfirmed.concat(events);
  try { localStorage.setItem(WAL, JSON.stringify(unconfirmed)); } catch { /* too big for the list: the database write below still happens */ }
  void setMany(events.map((e) => [e.id, e] as [string, Event]), eventsDb).then(() => {
    const done = new Set(events.map((e) => e.id));
    unconfirmed = unconfirmed.filter((e) => !done.has(e.id));
    try { if (unconfirmed.length) localStorage.setItem(WAL, JSON.stringify(unconfirmed)); else localStorage.removeItem(WAL); } catch { /* as above */ }
  });
}

export async function load(): Promise<void> {
  const all = await values<Event>(eventsDb);
  log = new Map(all.map((e) => [e.id, e]));
  let saved: Event[] = [];
  try { saved = JSON.parse(localStorage.getItem(WAL) ?? "[]"); } catch { /* an unreadable list is dropped */ }
  const lost = saved.filter((e) => e && e.id && !log.has(e.id)); // written to the list but not yet to the database when the app closed
  for (const e of lost) log.set(e.id, e);
  for (const e of log.values()) if (e.stamp[1] === device && e.stamp[0] > counter) counter = e.stamp[0];
  for (const e of log.values()) if (e.stamp[0] > counter) counter = e.stamp[0];
  if (lost.length) keep(lost); else localStorage.removeItem(WAL);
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
  void setMany(add.map((e) => [e.id, e] as [string, Event]), eventsDb);
  changed();
  return add.length;
}

export const now = () => snapshot;
export function useStore() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => snapshot);
}

// Files (scans, uploads, board ink) are kept beside the events, by id.
export const putBlob = (id: string, data: Blob | string) => set(id, data, blobsDb);
export const getBlob = (id: string) => get<Blob | string>(id, blobsDb);
export const blobKeys = () => keys<string>(blobsDb);
export const dropBlob = (id: string) => del(id, blobsDb);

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
