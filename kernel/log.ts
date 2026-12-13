import { Slots, unseen } from './rows.ts';
import * as core from "./policy.generated.ts";
// The kernel's only stored thing: a set of events. Everything else is computed from it.
// Nothing here touches the screen or the network.

export type Actor = "user" | "agent" | "source";
export type Stamp = [counter: number, device: string];

export type Node = {
  id: string; // hash of the content: the same content is the same node
  kind: string; // scan, email, assignment, note, board, view, extension, ... (open)
  title: string;
  text: string; // what search and sorting read (OCR text, mail body, ...)
  meta: Record<string, string>; // sender, course, due (ms since 1970, as text), ...
};

export type Op =
  | { op: "add"; node: Node }
  | { op: "tag"; node: string; tag: string; context?: string; inferred?: boolean; model?: boolean }
  | { op: "untag"; node: string; tag: string; removes: string[] } // ids of the tag events it saw
  | { op: "link"; from: string; label: string; to: string }
  | { op: "unlink"; removes: string[] }
  | { op: "set"; node: string; field: string; value: string } // last writer wins
  | { op: "revert"; batch: string }; // as if that batch never happened

export type Event = { id: string; stamp: Stamp; actor: Actor; batch?: string } & Op;
export type Log = Map<string, Event>;

export type Edge = { from: string; label: string; to: string };
export type State = {
  nodes: Map<string, Node>;
  tags: Map<string, Set<string>>; // node -> tags
  byTag: Map<string, Set<string>>; // tag -> nodes
  edges: Edge[];
  fields: Map<string, Map<string, string>>; // node -> field -> value
  modelTags: Set<string>;
  automatic: Map<string, string[]>; // active filing event ids by node+tag, never handwritten tags
  userTagged: Set<string>; // "node\0tag" the user put
  userUntagged: Set<string>; // "node\0tag" the user took off: never proposed again
};

export const pair = (node: string, tag: string) => node + "\0" + tag;

export function newer(a: Stamp, b: Stamp): boolean {
  return core.wins(a[0], b[0], a[1] > b[1]);
}

/** Merge is set union: commutative, associative, idempotent (law 1). */
export function merge(a: Log, b: Log): Log {
  const out = new Map(a);
  for (const [id,e] of unseen([...b],row=>row[0],a)) out.set(id,e);
  return out;
}

const kind = {add:core.ADD,set:core.SET,tag:core.TAG,untag:core.UNTAG,link:core.LINK,unlink:core.UNLINK,revert:core.REVERT};

// Encode only the keys and stamps. Text, images, and payloads stay in their
// original objects. Rebuild columns for each snapshot, never persist row IDs.
function reduceEvents(log:Log) {
  const events = [...log.values()], n = events.length;
  const batches = new Slots(), keys = new Slots();
  const kinds = new Uint8Array(n), batch = new Uint32Array(n), active = new Uint8Array(n);
  const slots = new Uint32Array(n), clocks = new Float64Array(n), devices = new Uint32Array(n);
  const ranks = new Map([...new Set(events.map(e=>e.stamp[1]))].sort().map((id,i)=>[id,i]));
  const positions = new Map(events.map((e,i)=>[e.id,i]));
  const owners:number[] = [], targets:number[] = [];
  for (const [i,e] of events.entries()) {
    kinds[i] = kind[e.op];
    if (e.batch) batch[i] = batches.id(e.batch);
    if (e.op === 'untag' || e.op === 'unlink') for (const id of e.removes) {
      owners.push(i); targets.push(positions.get(id) ?? n);
    }
  }
  core.activeRows(kinds,batch,new Uint8Array(batches.size),active);
  const removed = new Uint8Array(n);
  core.tombstones(owners,targets,active,removed);
  const live:Event[] = [];
  for (const [i,e] of events.entries()) {
    if (!active[i]) continue;
    if (e.op === 'add' || e.op === 'set') {
      slots[i] = keys.id(e.op === 'add' ? 'n'+e.node.id : 'f'+pair(e.node,e.field));
      clocks[i] = e.stamp[0]; devices[i] = ranks.get(e.stamp[1])!;
    } else if (!removed[i] || (e.op !== 'tag' && e.op !== 'link')) live.push(e);
  }
  const winners = new Uint32Array(keys.size);
  core.registers(slots,clocks,devices,active,winners);
  return {live, values:Array.from(winners.subarray(1),row=>events[row-1])};
}

/** The state is a function of the SET of events: no step depends on their order. */
export function materialize(log: Log): State {
  const {live,values} = reduceEvents(log);
  const s: State = {
    nodes: new Map(), tags: new Map(), byTag: new Map(), edges: [],
    fields: new Map(), modelTags: new Set(), automatic: new Map(), userTagged: new Set(), userUntagged: new Set(),
  };
  for (const e of values) {
    if (e.op === 'add') s.nodes.set(e.node.id,e.node);
    if (e.op === 'set') {
      if (!s.fields.has(e.node)) s.fields.set(e.node,new Map());
      s.fields.get(e.node)!.set(e.field,e.value);
    }
  }
  for (const e of live) if (e.op === 'untag' && e.actor === 'user') s.userUntagged.add(pair(e.node,e.tag));
  const edgeKeys = new Set<string>();
  for (const e of live) {
    if (e.op === "tag" && s.nodes.has(e.node)) {
      if (e.actor === "agent" && !/^(kind|when)\//.test(e.tag)) {
        const key = pair(e.node, e.tag);
        const about = s.fields.get(e.node)?.get("about") ?? s.nodes.get(e.node)?.meta.about ?? "";
        if (!core.keepTag(s.userUntagged.has(key), (e.context ?? "") === about)) continue;
        if (e.model) s.modelTags.add(key);
        if (e.model || (e.inferred || /^(sort|learn|reorg):/.test(e.batch ?? ""))) {
          const ids = s.automatic.get(key) ?? [];
          ids.push(e.id);
          s.automatic.set(key, ids);
        }
      }
      if (!s.tags.has(e.node)) s.tags.set(e.node, new Set());
      s.tags.get(e.node)!.add(e.tag);
      if (!s.byTag.has(e.tag)) s.byTag.set(e.tag, new Set());
      s.byTag.get(e.tag)!.add(e.node);
      if (e.actor === "user") s.userTagged.add(pair(e.node, e.tag));
    } else if (e.op === "link") {
      const k = e.from + "\0" + e.label + "\0" + e.to;
      if (!edgeKeys.has(k)) { edgeKeys.add(k); s.edges.push({ from: e.from, label: e.label, to: e.to }); }
    }
  }
  s.edges.sort((a, b) => (a.from + a.label + a.to < b.from + b.label + b.to ? -1 : 1));
  return s;
}

/** A printable form of a state that is the same for equal states (used to compare them). */
export function fingerprint(s: State): string {
  const sorted = <T>(xs: Iterable<T>) => [...xs].sort();
  return JSON.stringify({
    nodes: sorted(s.nodes.keys()).map((id) => [id, s.nodes.get(id)!.title, s.nodes.get(id)!.text.length]),
    tags: sorted(s.tags.keys()).map((n) => [n, sorted(s.tags.get(n)!)]),
    edges: s.edges,
    fields: sorted(s.fields.keys()).map((n) => [n, sorted(s.fields.get(n)!.entries()).map(String)]),
    userUntagged: sorted(s.userUntagged),
  });
}

/** Content id: the same title, text and kind give the same node (law 2). */
export async function contentId(kind: string, title: string, text: string): Promise<string> {
  const bytes = new TextEncoder().encode(kind + "\0" + title + "\0" + text);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A device's pen: makes events with fresh ids and rising stamps. */
export function pen(device: string, start = 0) {
  let counter = start;
  return (actor: Actor, op: Op, batch?: string): Event => {
    counter += 1;
    return { id: device + ":" + counter, stamp: [counter, device], actor, batch, ...op };
  };
}

export function append(log: Log, ...events: Event[]): Log {
  const out = new Map(log);
  for (const e of events) out.set(e.id, e);
  return out;
}

/** The event that takes a tag off a node, naming every tag event it has seen (so a later add survives). */
export function untagOp(log: Log, node: string, tag: string): Op {
  const removes: string[] = [];
  for (const e of log.values()) if (e.op === "tag" && e.node === node && e.tag === tag) removes.push(e.id);
  return { op: "untag", node, tag, removes };
}
