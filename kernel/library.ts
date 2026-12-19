// Library views are projections of the same items. Nothing here writes tags,
// moves cards, or keeps a second copy of an attachment.
import { paperNotes, aboutOf, itemDate, titleOf, whenTag } from './find.ts';
import { pair, type Node, type State } from './log.ts';
import { study } from './study.ts';
import { assignmentSeriesIndex, deadlineContext } from './context.ts';
import { bucket } from './rules.ts';
import type { Associations } from './learn.ts';

export const views = ['Subjects','Timeline','Topics','Deadlines','Assignments','Relationships'] as const;
export type View = typeof views[number];
export type Grain = 'month'|'week'|'day';
export type PaperKind = 'scan'|'pdf'|'image'|'';
export type Connection = {id:string; label:string; suggested:boolean};
export type Entry = {
  id:string; title:string; kind:string; subjects:string[]; topics:string[]; unit:string; chapter:string;
  date:number|null; added:number|null; source:string; due:number|null; status:string; links:Connection[];
  reason:string; suggestion?:string; search:string;
  paper?:boolean; paperKind?:PaperKind; unreadable?:boolean; needsReview?:boolean;
  about?:string; pages?:number; indexError?:string;
};
export type ClassSummary = {name:string; count:number; papers:number; review:number};
export type ShelfCounts = {total:number; papers:number; review:number; paperReview:number; unreadable:number; unfiled:number};
const hidden = new Set(['board','extension','view','preference','widget','template','sticker']);
const statusNames = {overdue:'Overdue',today:'Today',week:'This week',later:'Later',none:'Closed'};
export const noSubject='Needs a subject';
const pdfRe = /\.pdf$/i;
const imageRe = /\.(?:png|jpe?g|webp|gif|heic|heif|bmp|tiff?)$/i;
export function paperType(n:Pick<Node,'kind'|'meta'>):PaperKind {
  if (n.kind==='scan') return 'scan';
  if (n.kind!=='file') return '';
  const type = n.meta.type ?? '', name = n.meta.name ?? '';
  if (type==='application/pdf' || pdfRe.test(name)) return 'pdf';
  if (/^image\//i.test(type) || imageRe.test(name)) return 'image';
  return '';
}
export const isPaper = (n:Pick<Node,'kind'|'meta'>):boolean => paperType(n)!=='';
export function isUnreadable(n:Pick<Node,'kind'|'meta'|'text'>, about=''):boolean {
  if (!isPaper(n)) return false;
  if (about.trim()) return false;
  if (n.meta.index?.trim()) return true;
  // Smudges sometimes decode as a line of repeated two-letter fragments.
  const text=n.text.trim();
  const fragments=text.slice(0,500).toLowerCase().match(/\p{L}+/gu)??[];
  return text.replace(/[^\p{L}\p{N}]/gu,'').length < 4 ||
    (fragments.length>=6 && fragments.every(t=>t.length<=2) && new Set(fragments).size<=fragments.length/2);
}
const neat=(s:string)=>s.replace(/[-_]+/g,' ').replace(/\//g,' › ').replace(/^./,c=>c.toUpperCase());
const byName=(a:string,b:string)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'});
const valid=(d:number)=>Number.isFinite(new Date(d).getTime()) ? d : null;
const numberDate=(s?:string)=>s?.trim()?valid(Number(s)):null;
const unique=(xs:string[])=>[...new Set(xs)].sort(byName);
export function library(s:State, associations?:Associations, clock=Date.now()) {
  const all=new Map<string,Entry>();
  const now=new Date(clock);
  const midnight=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime()-1;
  const series=assignmentSeriesIndex(s);
  for (const [id,n] of s.nodes) {
    if (hidden.has(n.kind)) continue;
    const fields=s.fields.get(id), title=titleOf(s,n)||'(untitled)', about=aboutOf(s,n);
    const tags=[...s.tags.get(id)??[]];
    const of=(family:string)=>tags.filter(t=>t.startsWith(family+'/')).map(t=>t.slice(family.length+1));
    const courses=of('course');
    const subjects=unique(courses.map(neat));
    const info=study(n,about);
    const topics=unique([...tags.filter(t=>! /^(kind|course|when|unit|chapter|order|timeline)\//.test(t)).map(t=>t.replace(/^topic\//,'')),
      ...info.topics.filter(t=>!s.userUntagged.has(pair(id,'topic/'+t)))].map(neat));
    const unit=of('unit')[0] || info.unit || '', chapter=of('chapter')[0] || info.chapter || '';
    const added=numberDate(fields?.get('added'));
    const {date,source}=itemDate(s,n);
    const due=numberDate(fields?.get('due')??n.meta.due);
    const status=due===null?'':fields?.get('done')==='1'?'Completed':fields?.get('dismissed')==='1'?'Dismissed':deadlineContext(s,id,clock,series).uncertain?'Needs context':statusNames[bucket(due,clock,midnight,false)];
    const reason=courses.map(c=>s.userTagged.has(pair(id,'course/'+c))?'Filed by you':associations?.reasons.get(pair(id,'course/'+c))?.why).filter(Boolean).join(' · ');
    const suggestion=!subjects.length ? fields?.get('ask')?.split(' ').find(t=>t.startsWith('course/')&&!s.userUntagged.has(pair(id,t))) : undefined;
    const pKind=paperType(n);
    const paper=pKind!=='';
    const unreadable=isUnreadable(n,about);
    const needsReview=!subjects.length || unreadable;
    const pages=Math.max(0,Number(n.meta.pages)||0);
    const indexError=n.meta.index?.trim()||'';
    const search=[title,paper?paperNotes(s,id):'',(paper||n.kind==='handwriting')?n.text:'',n.meta.location,n.meta.name,n.meta.sender,about,pKind,...tags,...subjects,...topics,unit&&'unit '+unit,chapter&&'chapter '+chapter].join(' ').toLowerCase();
    all.set(id,{id,title,kind:n.kind,subjects,topics,unit,chapter,date,added,source,due,status,links:[],reason,suggestion,search,paper,paperKind:pKind,unreadable,needsReview,about,pages,indexError});
  }
  const seen=new Set<string>();
  const connect=(from:string,to:string,label:string,suggested:boolean)=>{
    const a=all.get(from),b=all.get(to);
    if(!a||!b||a===b) return;
    const key=from<to?pair(from,to):pair(to,from);
    if(seen.has(key)) return;
    seen.add(key);
    a.links.push({id:to,label,suggested});
    const reverse=label==='attached-to'?'attachment':label==='page-of'?'page':label;
    b.links.push({id:from,label:reverse,suggested});
  };
  for(const e of s.edges) connect(e.from,e.to,e.label,false);
  for(const [id,matches] of associations?.matches??[]) for(const m of matches) {
    if(s.fields.get(id)?.get('dismiss:'+m.id)==='1'||s.fields.get(m.id)?.get('dismiss:'+id)==='1') continue;
    connect(id,m.id,m.why,true);
  }
  return all;
}

export type Lens={view:View;grain:Grain;byAdded:boolean;oldest:boolean;subject:string;kind:string;query:string;papers?:boolean;review?:boolean};
export const initial:Lens={view:'Subjects',grain:'month',byAdded:false,oldest:false,subject:'',kind:'',query:'',papers:false,review:false};
export function grouped(entries:Map<string,Entry>,lens:Lens) {
  const {view,subject,grain,query,kind,byAdded,oldest,papers=false,review=false}=lens;
  const subjects=new Set<string>(), kinds=new Set<string>();
  const classMap=new Map<string,ClassSummary>();
  const counts:ShelfCounts={total:0,papers:0,review:0,paperReview:0,unreadable:0,unfiled:0};
  const groups=new Map<string,Entry[]>();
  const items:Entry[]=[];
  const time=(e:Entry)=>view==='Deadlines'||view==='Assignments'?e.due:view==='Timeline'&&byAdded?e.added:e.date;
  const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  for(const e of entries.values()) {
    counts.total++;
    if (e.paper) counts.papers++;
    if (e.needsReview) counts.review++;
    if (e.paper && e.needsReview) counts.paperReview++;
    if (e.unreadable) counts.unreadable++;
    if (!e.subjects.length) counts.unfiled++;
    const courses=e.subjects.length?e.subjects:[noSubject];
    courses.forEach(c=>{
      subjects.add(c);
      if (c!==noSubject) {
        const prev=classMap.get(c)??{name:c,count:0,papers:0,review:0};
        prev.count++;
        if (e.paper) prev.papers++;
        if (e.needsReview) prev.review++;
        classMap.set(c,prev);
      }
    });
    kinds.add(e.kind);
    if ((papers && !e.paper) || (review && !e.needsReview) || (kind && kind!==e.kind) || (subject && !courses.includes(subject)) || !terms.every(t=>e.search.includes(t))) continue;
    let keys:string[];
    if(view==='Subjects') keys=courses;
    else if(view==='Timeline') {
      const at=time(e);
      keys=[at===null?'Undated':whenTag(at,grain).slice(5)];
    } else if(view==='Topics') keys=e.topics.length?e.topics:['No topic yet'];
    else if(view==='Assignments') {if(e.kind!=='assignment')continue;keys=[e.status==='Completed'||e.status==='Dismissed'?e.status:'Open'];}
    else if(view==='Deadlines') {if(!e.status)continue;keys=[e.status];}
    else {
      keys=[];
      if(e.links.some(l=>!l.suggested)) keys.push('Linked');
      if(e.links.some(l=>l.suggested)) keys.push('Suggested');
      if(!keys.length) continue;
    }
    items.push(e);
    for(const key of keys) {
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key)!.push(e);
    }
  }
  const order=['Overdue','Today','This week','Later','Needs context','Completed','Dismissed'];
  const sort=(a:Entry,b:Entry)=>{
    const x=time(a),y=time(b);
    if(view==='Deadlines'&&a.status!==b.status) return order.indexOf(a.status)-order.indexOf(b.status);
    if(x===null && y!==null) return 1;
    if(y===null && x!==null) return -1;
    return ((x??0)-(y??0))*(oldest||view==='Deadlines'||view==='Assignments'?1:-1)||byName(a.title,b.title)||byName(a.id,b.id);
  };
  const labels=[...groups.keys()].sort((a,b)=>{
    if(view==='Assignments')return ['Open','Completed','Dismissed'].indexOf(a)-['Open','Completed','Dismissed'].indexOf(b);
    if(view==='Deadlines') return order.indexOf(a)-order.indexOf(b);
    if(view==='Timeline') return a==='Undated'?1:b==='Undated'?-1:byName(a,b)*(oldest?1:-1);
    if(view==='Subjects')return a===noSubject?-1:b===noSubject?1:byName(a,b);
    return byName(a,b);
  });
  const classes=[...classMap.values()].sort((a,b)=>byName(a.name,b.name));
  const rows=(key:string)=> (key?groups.get(key)??[]:items).slice().sort(sort);
  return {items,groups,labels,rows,subjects:[...subjects].sort(byName),kinds:[...kinds].sort(byName),classes,counts};
}
