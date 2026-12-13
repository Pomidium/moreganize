import {assignmentSets,deadlineHints,type DeadlineHint,type Material} from './assignments.ts';
import { removeGuess, preserveModelTag, groupQuestion } from "./policy.generated.ts";
import { linkedCourses } from "./chain.ts";
import { aboutOf } from './find.ts';
import { pair, type State, type Op, type Node } from './log.ts';
import { createSorter, related, sortNode, type Related, type Proposal } from './sort.ts';

export function filing(s: State, n: Node, tag: string): Op {
  return { op: 'tag', node: n.id, tag, inferred: true, context: aboutOf(s, n) || undefined };
}

// Setting a description invalidates older guesses during replay, even across devices.
// Explicit user tags, original text, source attachments and date groups are independent.
export function correction(s: State, id: string, about: string): Op[] {
  const n = s.nodes.get(id);
  const text = about.replace(/\s+/g, ' ').trim().slice(0, 500);
  if (!n || aboutOf(s, n) === text) return [];
  const ops: Op[] = [{ op: 'set', node: id, field: 'about', value: text },
    { op: 'set', node: id, field: 'ask', value: '' }];
  if (aboutOf(s,n) || n.meta.course || [...s.tags.get(id) ?? []].some(t => !/^(kind|when)\//.test(t))) {
    ops.push({ op: 'set', node: id, field: 'aboutOverride', value: '1' });
  }
  if (['file','scan'].includes(n.kind)) ops.push({ op: 'set', node: id, field: 'title', value: text.length > 60 ? text.slice(0,59) + '…' : text });
  return ops;
}

export function fileOne(s: State, id: string): Op[] {
  const n = s.nodes.get(id);
  return n ? sortNode(s,n).apply.map(p => filing(s,n,p.tag)) : [];
}

export type Associations = {
  hints:DeadlineHint[];
  materials:Map<string,Material[]>;
  matches: Map<string, Related[]>;
  reasons: Map<string, Proposal>;
  questions: Map<string, {tag:string; ids:string[]}[]>;
};
export type Review = Associations & { ops: Op[] };
const excluded = new Set(['board','notebook','widget','extension','template','sticker','view']);

/** Rebuild from anchors, not yesterday's guesses. All items in an import see the same evidence. */
export function review(s: State): Review {
  const ops: Op[] = [];
  const nodes = new Map([...s.nodes].filter(([,n]) => !excluded.has(n.kind)));
  const tags = new Map<string,Set<string>>();
  for (const [id, ts] of s.tags) tags.set(id, new Set([...ts].filter(t => !s.automatic.has(pair(id,t)) || s.userTagged.has(pair(id,t)))));
  const base = { ...s, nodes, tags };
  const sort = createSorter(base);
  const linked = linkedCourses(base);
  const reasons = new Map<string,Proposal>();
  const questions: Associations['questions'] = new Map();
  const groups = new Map<string, {tag:string; ids:string[]}>();
  for (const [id,n] of nodes) {
    const {apply: proposals,ask} = sort(n);
    const course = linked.get(id);
    const apply = course ? [...proposals.filter(p=>!p.tag.startsWith('course/')), course] : proposals;
    for (const p of apply) {
      reasons.set(pair(id,p.tag),p);
      if (!s.tags.get(id)?.has(p.tag)) ops.push(filing(s,n,p.tag));
    }
    const hasCourse = [...apply.map(p=>p.tag), ...tags.get(id) ?? []].some(a=>a.startsWith('course/'));
    for (const t of s.tags.get(id) ?? []) {
      // Keep a model-only choice until a stronger course or user correction replaces it.
      if (preserveModelTag(s.modelTags.has(pair(id,t)),reasons.has(pair(id,t)),t.startsWith('course/'),hasCourse)) {
        reasons.set(pair(id,t),{node:id,tag:t,why:'AI suggestion',sure:0});
      }
      const key = pair(id,t), removes = s.automatic.get(key);
      if (removes && removeGuess(!!removes, s.userTagged.has(key), reasons.has(key))) ops.push({op:'untag',node:id,tag:t,removes});
    }
    const candidates = ask.filter(p => !reasons.has(pair(id,p.tag)) && !apply.some(a => a.tag.startsWith('course/') && p.tag.startsWith('course/')));
    for (const p of candidates) reasons.set(pair(id,p.tag),p);
    const stored = aboutOf(s,n) ? [] : (s.fields.get(id)?.get('modelAsk') ?? '').split(' ').filter(t=>!course || !t.startsWith('course/'));
    for (const tag of [...new Set([...candidates.map(p=>p.tag), ...stored])].filter(t => t && !s.userUntagged.has(pair(id,t)) && !tags.get(id)?.has(t) && !apply.some(p=>p.tag===t)).slice(0,2)) {
      const sender = n.meta.sender?.trim().toLowerCase();
      const key = pair(groupQuestion(!!sender,!!aboutOf(s,n),tag.startsWith('course/'),candidates.length) ? 'from:'+sender : 'id:'+id,tag);
      const group = groups.get(key) ?? {tag, ids:[]};
      group.ids.push(id); groups.set(key,group);
    }
  }
  // Ask once for a group. A single-item yes/no never accepts a whole batch implicitly.
  for (const g of groups.values()) {
    g.ids.sort();
    const id = g.ids[0];
    questions.set(id, [...questions.get(id) ?? [], g]);
  }
  for (const id of nodes.keys()) {
    const ask = (questions.get(id) ?? []).map(g => g.tag).join(' ');
    if (ask !== (s.fields.get(id)?.get('ask') ?? '')) ops.push({op:'set',node:id,field:'ask',value:ask});
  }
  const materials=assignmentSets(s);
  return {ops, matches: related(base), reasons, questions, materials, hints:deadlineHints(s,materials)};
}
