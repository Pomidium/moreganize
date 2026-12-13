import { Slots } from './rows.ts';
import { lockCourse, courseWave } from "./policy.generated.ts";
import { aboutOf, titleOf } from './find.ts';
import { pair, type State } from './log.ts';
import { explicitCourses } from './meaning.ts';
import type { Proposal } from './sort.ts';

// Recompute from original evidence every time: no automatic tag can seed another
// guess. A scan is one document. An attachment belongs to its parent, not vice versa.
export function linkedCourses(s: State): Map<string, Proposal> {
  const next = new Map<string, Set<string>>();
  function link(a:string,b:string) {
    if (!s.nodes.has(a) || !s.nodes.has(b)) return;
    if (!next.has(a)) next.set(a,new Set());
    next.get(a)!.add(b);
  }
  for (const {from,to,label} of s.edges) {
    if (label === 'page-of') { link(from,to); link(to,from); }
    if (label === 'attached-to') link(to,from);
  }
  if (!next.size) return new Map();
  const ids = [...s.nodes.keys()], byId = new Map(ids.map((id,i)=>[id,i]));
  const locked = new Uint8Array(ids.length), votes = new Uint32Array(ids.length);
  const tags = new Slots();
  const queue: {id:string; tag:string; root:string; depth:number}[] = [];
  for (const [id,n] of s.nodes) {
    const pinned = [...s.tags.get(id) ?? []].filter(t=>t.startsWith('course/') && s.userTagged.has(pair(id,t)));
    const about = aboutOf(s,n);
    if (lockCourse(!!pinned.length, !!about, !!n.meta.course)) locked[byId.get(id)!] = 1;
    if (!next.has(id)) continue;
    const courses = pinned.length ? pinned : explicitCourses(about).filter(t=>!s.userUntagged.has(pair(id,t)));
    if (courses.length === 1) queue.push({id,tag:courses[0],root:id,depth:0});
  }
  // At each distance merge all votes before expanding. Conflicting evidence
  // stops a branch rather than letting insertion order decide its course.
  const out = new Map<string,Proposal>();
  let wave = queue.sort((a,b)=>a.id.localeCompare(b.id));
  while (wave.length) {
    const targets:number[]=[], courses:number[]=[], rejected:number[]=[], origins:typeof queue=[];
    for (const source of wave) for (const target of next.get(source.id) ?? []) {
      targets.push(byId.get(target)!);
      courses.push(tags.id(source.tag));
      rejected.push(Number(s.userUntagged.has(pair(target,source.tag))));
      origins.push(source);
    }
    const touched = new Uint32Array(targets.length);
    const count = courseWave(targets,courses,rejected,locked,votes,touched);
    wave = [];
    for (const row of touched.subarray(0,count)) {
      if (!votes[row]) continue;
      const source = origins[votes[row]-1];
      const {root,tag} = source, depth=source.depth+1, id=ids[row];
      out.set(id,{node:id,tag,sure:100,why:`Linked to ${titleOf(s,s.nodes.get(root)!)} · ${depth} step${depth===1?'':'s'}`});
      wave.push({id,root,tag,depth});
    }
  }
  return out;
}
