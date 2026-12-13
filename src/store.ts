import { reserveCall } from "./limits.ts";
import { strokeSlot } from "../kernel/journal.ts";
import { unseen } from '../kernel/rows.ts';
import { observedClock } from '../kernel/policy.generated.ts';
import { migrate, pairing, selectedWay } from "./sources/composio.ts";
import type { Sample } from "../kernel/semantic.ts";
import type { Associations, Review } from "../kernel/learn.ts";
// The one place the event set lives while the app runs, and where it is kept on the device.
import { appendEvents, recover, mergeDatabase, exportDatabase as readDatabase } from "./alabaster.ts";
export { putBlob, getBlob, blobKeys, dropBlob } from "./alabaster.ts";
import { useSyncExternalStore } from "react";
import { materialize, type Actor, type Event, type Log, type Op, type State } from "../kernel/log.ts";
import { buildIndex, type Index } from "../kernel/find.ts";
import { modelFor, type Settings, type Tier } from "./providers.ts";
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
let associations: Associations | undefined;
let neural: 'pending' | 'ready' | 'off' | 'unavailable' | 'idle' = 'idle';
let snapshot = fresh(0);
const listeners = new Set<() => void>();

function fresh(version: number) {
  const state = materialize(log);
  return { log, state, index: buildIndex(state), version, associations, neural };
}
// Debounce bursts of mail, do not rescan the library for ink or board moves.
let timer = 0, generation = 0, running = false;
let worker: Worker | undefined;
let semantic: Worker | undefined;
export const semanticEnabled = () => localStorage.getItem('mg.semantic') !== 'off';
export function enableSemantic(on:boolean) {
  localStorage.setItem('mg.semantic',on?'on':'off');
  if (!on) {
    semantic?.terminate();
    semantic=undefined;
    indexedDB.deleteDatabase('moreganize-minilm-v1');
  }
  schedule();
  snapshot={...snapshot,associations,neural};
  for (const l of listeners) l();
}
// A separate, optional pass: never delay saving, syncing or the normal sorter.
function suggestByMeaning(start:number,items:Sample[]) {
  if (!semanticEnabled() || generation!==start || !associations) return;
  if (items.length<2 && !semantic) return;
  const publish = (status:typeof neural,matches?:Associations['matches']) => {
    if (generation!==start || !associations) return;
    neural=status;
    if (matches) associations={...associations,matches};
    snapshot={...snapshot,associations,neural};
    for (const l of listeners) l();
  };
  try {
    semantic ??= new Worker(new URL('./semantic.worker.ts',import.meta.url),{type:'module'});
    semantic.onerror = () => { semantic?.terminate(); semantic=undefined; publish('unavailable'); };
    semantic.onmessage = ({data}) => {
      if (data.generation===start) publish(data.failed?'unavailable':'ready',data.matches);
    };
    semantic.postMessage({generation:start,items,matches:associations.matches});
    publish('pending');
  } catch { publish('unavailable'); }
}
function schedule() {
  neural=semanticEnabled()?'idle':'off';
  associations = undefined;
  generation++;
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (running || !snapshot.state.nodes.size) return;
    const start = generation;
    running = true;
    worker ??= new Worker(new URL('./learn.worker.ts', import.meta.url), {type:'module'});
    worker.onerror = () => { running = false; worker?.terminate(); worker = undefined; };
    worker.onmessage = ({data}: MessageEvent<Review & {items:Sample[]}>) => {
      running = false;
      if (generation !== start) { schedule(); return; }
      const {ops,items,...result} = data;
      associations = result;
      if (ops.length) commit('agent',ops,'learn:'+crypto.randomUUID());
      else {
        snapshot = {...snapshot,associations};
        for (const l of listeners) l();
      }
      suggestByMeaning(start,items);
    };
    const s = snapshot.state;
    const fields = new Map([...s.fields].map(([id,f]) => [id,new Map([...f].filter(([k]) => k.startsWith('dismiss:') || ['about','aboutOverride','title','modelAsk','ask'].includes(k)))]));
    worker.postMessage({state:{...s,fields,edges:s.edges.filter(e=>e.label==='page-of' || e.label==='attached-to' || e.label==='for-assignment' || s.nodes.get(e.from)?.kind==='assignment' || s.nodes.get(e.to)?.kind==='assignment')},semantic:semanticEnabled()});
  }, 350);
}
// Do not announce sync completion or mirror the log halfway through a filing pass.
export function whenFiled(): Promise<void> {
  if (associations || !snapshot.state.nodes.size) return Promise.resolve();
  return new Promise((resolve,reject) => {
    const done = () => {
      if (!associations && snapshot.state.nodes.size) return;
      clearTimeout(timeout);
      listeners.delete(done);
      resolve();
    };
    const timeout = window.setTimeout(() => {
      listeners.delete(done);
      reject(new Error("Items saved; filing has not finished yet."));
    }, 15000);
    listeners.add(done);
  });
}
function changed(events?: Event[]) {
  if (!events || events.some(e => {
    if (e.batch?.startsWith('learn:')) return false;
    if (e.op === 'set') return e.field.startsWith('dismiss:') || ['title','about','modelAsk'].includes(e.field);
    return ['add','tag','untag','link','unlink','revert'].includes(e.op);
  })) schedule();
  snapshot = fresh(snapshot.version + 1);
  for (const l of listeners) l();
}

// One immutable recovery entry per write. A second tab may replay it safely;
// neither tab can accidentally clear another batch when its own write finishes.
const WAL = "mg.wal";
// If both storage paths are full, the live log is the only copy. Hold the
// failed batches until SQLite commits, including across subsequent edits.
const failedWrites = new Map<string,Event[]>();
const writing = new Set<Promise<void>>();
const unsaved=new Set<string>();
let retryTimer=0, warned=false, retryDelay=3000;
function persist(batches:Map<string,Event[]>) {
  const task=appendEvents([...batches.values()].flat()).then(()=>{
    for(const key of batches.keys()) {
      unsaved.delete(key);
      try {localStorage.removeItem(key);} catch { /* replay by event ID is idempotent */ }
    }
  }, error=>{
    for(const [key,events] of batches)failedWrites.set(key,events);
    if(!retryTimer){
      retryTimer=window.setTimeout(retryWrites,retryDelay);
      retryDelay=Math.min(60000,retryDelay*2);
    }
    if(!warned){
      warned=true;console.error(error);
      window.alert('Changes are not saved yet. Keep this tab open and free up device storage. Moreganize will retry. Save a JSON copy in Settings before reloading.');
    }
  }).finally(()=>{
    writing.delete(task);
    if(!writing.size&&!failedWrites.size){warned=false;retryDelay=3000;}
  });
  writing.add(task);
  return task;
}
function retryWrites(){
  clearTimeout(retryTimer);retryTimer=0;
  if(!failedWrites.size)return;
  const batches=new Map(failedWrites);failedWrites.clear();
  return persist(batches);
}
function keep(events: Event[]) {
  if (!events.length) return;
  const key = WAL + "." + crypto.randomUUID();
  unsaved.add(key);
  try { localStorage.setItem(key, JSON.stringify(events)); } catch { /* still attempt the database write */ }
  const batches=new Map(failedWrites);failedWrites.clear();
  clearTimeout(retryTimer);retryTimer=0;
  batches.set(key,events);
  void persist(batches);
}

// Account snapshots and .db downloads must not quietly omit a failed edit.
export async function exportDatabase(){
  const required=[...unsaved];
  await Promise.all([...writing]);
  retryWrites();
  await Promise.all([...writing]);
  if(required.some(key=>unsaved.has(key)))throw Error('Backup paused: unsaved changes. Keep this tab open, free up storage and try again.');
  return readDatabase();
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
  counter = observedClock(counter,all.map(e=>e.stamp[0]));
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
  // Only local commits have stamps strictly above the entire known log.
  // Ink does not change searchable text, tags or graph nodes. Remote merges
  // and batch reverts always take the full deterministic replay path.
  if(events.length&&events.every(e=>strokeSlot(e))){
    const fields=new Map(snapshot.state.fields),touched=new Set<string>();
    for(const e of events)if(e.op==='set'){
      if(!touched.has(e.node)){fields.set(e.node,new Map(fields.get(e.node)));touched.add(e.node);}
      fields.get(e.node)!.set(e.field,e.value);
    }
    snapshot={...snapshot,log,state:{...snapshot.state,fields},version:snapshot.version+1};
    for(const l of listeners)l();
  }else changed(events);
  return events;
}

/** Take in events from another device or account (law 1: union). Returns how many were new. */
export function mergeIn(events: Event[]): number { return accept(events, true); }
export async function restoreAccount(bytes: Uint8Array) { return accept(await mergeDatabase(bytes), false); }
function accept(events: Event[], persist: boolean): number {
  const add = unseen(events,e=>e.id,log);
  if (!add.length) return 0;
  log = new Map(log);
  for (const e of add) log.set(e.id,e);
  counter = observedClock(counter,add.map(e=>e.stamp[0]));
  if (persist) keep(add);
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
  try { return migrate({ ...DEFAULTS, ...JSON.parse(localStorage.getItem("mg.settings") ?? "{}") }); } catch { return DEFAULTS; }
}
export function saveSettings(s: Settings) { localStorage.setItem("mg.settings", JSON.stringify(s)); }
/** The app's way out: every module asks through this. */
export const request = async (url: string, init?: RequestInit) => {
  const s=settings(), mode=selectedWay(s);
  const target=mode==="composio" ? pairing(s.composioCode)?.url : mode==="reader" ? address(s.googleReader??"") : s.googleScript;
  const host=modelHost();
  if(init?.method==='POST'&&new URL(url).host===host){
    await reserveCall(s);
    if(settings().baseUrl!==s.baseUrl||settings().key!==s.key)throw Error('Provider changed. Try again.');
    init={...init,redirect:'error',credentials:'omit',signal:init.signal??AbortSignal.timeout(90000)};
  }
  return gated(host,url,init,target??"");
};
export const modelHost = () => { try { return new URL(settings().baseUrl).host; } catch { return ""; } };

// What the AI provider last said to the key, for the setup checklist. An answer ticks it; a refusal (the provider's own
// 4xx, not a busy or broken provider, and not a lost network) marks it. Kept with the settings asked with, never the key.
const checkName = (tier: Tier) => tier === "fast" ? "mg.fast.check" : "mg.key.check";
export const keyCheck = (tier: Tier = "strong"): KeyCheck | null => { try { return JSON.parse(localStorage.getItem(checkName(tier)) ?? "null"); } catch { return null; } };
export async function tried<T>(s: Settings, asking: Promise<T>, requested: Tier = "strong"): Promise<T> {
  const tier = requested === "fast" && s.fastModel ? "fast" : "strong";
  const keep = (ok: boolean, note: string) => { const was = keyCheck(tier), sig = keySig(modelFor(s,tier)); if (!was || was.sig !== sig || was.ok !== ok || was.note !== note) localStorage.setItem(checkName(tier), JSON.stringify({ sig, ok, note })); };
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

/** A sync cursor must never move ahead of the actual persisted board. */
export async function receiveEvents(events: Event[]) {
  const fresh = unseen(events,e=>e.id,log);
  if (!fresh.length) return 0;
  await appendEvents(fresh);
  return accept(fresh, false);
}
