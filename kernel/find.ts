import * as core from "./policy.generated.ts";
// Finding: an index built from the state, so that a small model needs one call and few words.
import type { State, Node } from "./log.ts";

/** Words as they are compared: lowercase, and a plural counts as its singular ("stages" is "stage"). */
// Reuse the scratch columns for short queries. A word needs at least two
// code units and a separator, so ceil(length/3) slots cover every result.
let starts = new Uint32Array(256), ends = new Uint32Array(256);
export function words(s:string):string[] {
  const text = s.toLowerCase(), capacity = Math.ceil(text.length/3);
  if (capacity > starts.length) { starts = new Uint32Array(capacity); ends = new Uint32Array(capacity); }
  const count = core.tokenize(text,starts,ends);
  const words = new Array<string>(count);
  for (let i=0;i<count;i++) words[i] = text.slice(starts[i],ends[i]);
  return words;
}

export type Index = { byWord: Map<string, Set<string>>; count: number };

/** What a thing is called and what was said about it: the user's own words (fields) come before what it arrived with. */
export const titleOf = (s: State, n: Node): string => s.fields.get(n.id)?.get("title") || n.title;
export const aboutOf = (s: State, n: Node): string => s.fields.get(n.id)?.get("about") ?? n.meta.about ?? "";
/** Everything a thing can be found or filed by. */
export const wordsOf = (s: State, n: Node): string[] => words(titleOf(s, n) + " " + n.title + " " + aboutOf(s, n) + " " + n.text);

export function paperNotes(s:State,id:string){
  const notes:string[]=[];
  for(const [k,v] of s.fields.get(id)??[])if(k.startsWith('paperNote:')&&v)notes.push(v);
  return notes.join(' ');
}

export function buildIndex(s: State): Index {
  const byWord = new Map<string, Set<string>>();
  for (const n of s.nodes.values()) {
    for (const w of new Set([...wordsOf(s, n), ...words(paperNotes(s,n.id)), ...words(Object.values(n.meta).join(" "))])) {
      if (!byWord.has(w)) byWord.set(w, new Set());
      byWord.get(w)!.add(n.id);
    }
  }
  return { byWord, count: s.nodes.size };
}

export type Query = { all?: string[]; any?: string[]; not?: string[]; words?: string; kind?: string; limit?: number };
export type Card = { id: string; kind: string; title: string; tags: string[]; date?: string };

/** A tag matches itself and everything under it: "math" matches "math/algebra". */
function tagged(s: State, tag: string): Set<string> {
  const out = new Set<string>();
  for (const [t, nodes] of s.byTag) if (t === tag || t.startsWith(tag + "/")) for (const n of nodes) out.add(n);
  return out;
}

/** Law 9: every card returned is a node of the state. Law 3: nothing is written. */
export function find(s: State, ix: Index, q: Query): Card[] {
  const ids = [...s.nodes.keys()], n = ids.length;
  const rows = new Map(ids.map((id,i)=>[id,i]));
  const required = new Uint32Array(n), optional = new Uint8Array(n), banned = new Uint8Array(n);
  const scores = new Float64Array(n); // exact integers in billionths of an IDF unit
  const add = (set:Set<string>, mode:number, weight=0) => {
    const posting = Uint32Array.from(set,id=>rows.get(id) ?? n);
    core.posting(posting,mode,weight,required,optional,banned,scores);
  };
  for (const tag of q.all ?? []) add(tagged(s,tag),core.REQUIRED);
  for (const tag of q.any ?? []) add(tagged(s,tag),core.ANY);
  for (const tag of q.not ?? []) add(tagged(s,tag),core.EXCLUDE);
  if (q.kind) for (const [i,id] of ids.entries()) banned[i] = Number(!core.includeHit(true,!!banned[i],true,s.nodes.get(id)?.kind===q.kind));
  const terms = new Set(words(q.words ?? ''));
  for (const term of terms) {
    const hits = ix.byWord.get(term);
    if (hits?.size) add(hits,core.TERM,Math.round(Math.log(1+ix.count/hits.size)*1e9));
  }
  const selected = new Uint32Array(n);
  const count = core.candidates(required,optional,banned,scores,q.all?.length ?? 0,!!q.any?.length,!!terms.size,selected);
  return Array.from(selected.subarray(0,count))
    .sort((a,b)=>scores[b]-scores[a] || (ids[a]<ids[b] ? -1 : 1))
    .slice(0,q.limit ?? 10).map(row=>card(s,s.nodes.get(ids[row])!));
}

export function card(s: State, n: Node): Card {
  const d = dateOf(s, n);
  return { id: n.id, kind: n.kind, title: titleOf(s, n), tags: [...(s.tags.get(n.id) ?? [])].sort(), ...(d === null ? {} : { date: day(d) }) };
}

/** What the model is shown before it searches: every tag with its count, one per line. */
export function catalog(s: State): string {
  return [...s.byTag.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([t, nodes]) => `${t} ${nodes.size}`)
    .join("\n");
}

// Only an explicit header counts. Never turn a date in a history lesson, an
// ambiguous 03/04, or a due date into the date of the document.
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
function printedDate(n:Node):number|null {
  if (n.kind!=='file' && n.kind!=='scan') return null;
  const dates=new Set<number>();
  const lines=n.text.slice(0,480).split(/\r?\n/).slice(0,8);
  for(const line of lines) {
    const match=line.match(/^\s*(?:date|dated|lesson date|issued|printed)\s*[:\-]?\s*(.+)$/i);
    if(!match) continue;
    const text=match[1].trim();
    const iso=text.match(/^(20\d\d)[-/](\d\d?)[-/](\d\d?)$/);
    const named=text.match(/^([a-z]+)\.?\s+(\d\d?),?\s+(20\d\d)$/i);
    const reverse=text.match(/^(\d\d?)\s+([a-z]+)\.?,?\s+(20\d\d)$/i);
    if(!iso&&!named&&!reverse) continue;
    const word=(named?.[1]??reverse?.[2]??'').toLowerCase();
    const y=Number(iso?.[1]??named?.[3]??reverse?.[3]);
    const m=iso?Number(iso[2])-1:months.indexOf(word.slice(0,3));
    const d=Number(iso?.[3]??named?.[2]??reverse?.[1]);
    const at=new Date(y,m,d,12);
    if (!iso && word!==months[m] && word!==at.toLocaleString('en-US',{month:'long'}).toLowerCase()) continue;
    if(at.getFullYear()===y && at.getMonth()===m && at.getDate()===d) dates.add(at.getTime());
  }
  return dates.size===1?[...dates][0]:null;
}
export function itemDate(s:State,n:Node) {
  const f=s.fields.get(n.id);
  const dates=[['Dated',f?.get('date')],['Dated',n.meta.date],['Printed',undefined],['Due',f?.get('due')??n.meta.due],['Scanned',n.meta.scanned],['Added',f?.get('added')]] as const;
  for(const [source,v] of dates) {
    if(source==='Printed') {
      const date=printedDate(n);
      if(date!==null)return {date,source};
    } else if(v) {
      const date=/^\d{9,}$/.test(v)?Number(v):Date.parse(v.length===10?v+'T12:00:00':v);
      if(Number.isFinite(new Date(date).getTime()))return {date,source};
    }
  }
  return {date:null,source:'Undated'};
}
export function dateOf(s:State,n:Node):number|null { return itemDate(s,n).date; }
const two = (n: number) => String(n).padStart(2, "0");
export const day = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
/** The tag a date gives at a grain: when/2026-12-07, when/2026-w50, when/2026-12. */
export function whenTag(ms: number, grain: "day" | "week" | "month"): string {
  const d = new Date(ms);
  if (grain === "day") return "when/" + day(ms);
  if (grain === "month") return `when/${d.getFullYear()}-${two(d.getMonth() + 1)}`;
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); // ISO week: the week of that Thursday
  const week = Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
  return `when/${t.getUTCFullYear()}-w${two(week)}`;
}
