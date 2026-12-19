import {aboutOf,itemDate,titleOf} from './find.ts';
import type {Connection,Entry} from './library.ts';
import {pair,type Edge,type Node,type Op,type State} from './log.ts';
import {assignmentSeriesIndex,deadlineContext,STALE_MS,type AssignmentSeriesIndex} from './context.ts';
import {bucket} from './rules.ts';
import {study} from './study.ts';

export const lists=['All items','Inbox','Today','Next','Waiting','Reference','Done'] as const;
export const stages=['Inbox','Next','Waiting','Reference'] as const;
export type Stage=typeof stages[number];
export type OrganizedItem=Entry&{names:string[];stage:Stage;done:boolean;today:boolean};
export type Organized={groups:Map<string,OrganizedItem[]>;projects:Map<string,string>};

const NON_ASCII=/[^\x00-\x7f]/;
const nfc=(s:string)=>(NON_ASCII.test(s)?s.normalize('NFC'):s);
export const clean=(s:string)=>nfc(s.trim().replace(/\s+/g,' '));
const norm=(s:string)=>clean(s).toLowerCase();
const prefix='project:';
const set=(node:string,field:string,value:string):Op=>({op:'set',node,field,value});

const hidden=new Set(['board','extension','view','preference','widget','template','sticker']);
const statusNames={overdue:'Overdue',today:'Today',week:'This week',later:'Later',none:'Closed'} as const;
const nameCollator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
const titleCollator=new Intl.Collator();
const byName=(a:string,b:string)=>nameCollator.compare(a,b);
const neat=(s:string)=>s.replace(/[-_]+/g,' ').replace(/\//g,' › ').replace(/^./,c=>c.toUpperCase());
const valid=(d:number)=>Number.isFinite(d)&&Math.abs(d)<=8.64e15?d:null;
const numberDate=(s?:string)=>s?.trim()?valid(Number(s)):null;
const unique=(xs:string[])=>xs.length<=1?xs:[...new Set(xs)].sort(byName);
const BASE64_DATA_URI=/data:[^;\s]+;base64,[A-Za-z0-9+/=]+/g;

// Each membership has its own event slot: adding a second project offline
// never replaces the first project or changes an existing subject or board.
export function membership(ids:string[],name:string,remove=false):Op[]{
  const title=clean(name);
  return title ? ids.map(id=>set(id,prefix+norm(title),remove?'':title)) : [];
}
export function capture(id:string,value:string,at:number):Op[]{
  const title=clean(value);
  if(!title)return [];
  return [{op:'add',node:{id,title,kind:'note',text:'',meta:{}}},set(id,'added',String(at)),set(id,'workflow','Inbox')];
}

function toFieldPairs(fields:Map<string,string>|undefined):string[]{
  if(!fields||!fields.size)return [];
  const out:string[]=new Array(fields.size*2);
  let i=0;
  for(const [k,v] of fields){out[i++]=k;out[i++]=v;}
  return out;
}
function sameFields(pairs:string[],b:Map<string,string>|undefined):boolean{
  const n=pairs.length;
  if((b?.size??0)*2!==n)return false;
  for(let i=0;i<n;i+=2)if(b!.get(pairs[i])!==pairs[i+1])return false;
  return true;
}
function sameTags(arr:string[],b:Set<string>|undefined):boolean{
  const n=arr.length;
  if((b?.size??0)!==n)return false;
  for(let i=0;i<n;i++)if(!b!.has(arr[i]))return false;
  return true;
}
function sameEdges(a:Edge[],b:Edge[]):boolean{
  if(a===b)return true;
  if(a.length!==b.length)return false;
  for(let i=0;i<a.length;i++)if(a[i].from!==b[i].from||a[i].to!==b[i].to||a[i].label!==b[i].label)return false;
  return true;
}
function sameLinks(a:Connection[],b:Connection[]):boolean{
  if(a.length!==b.length)return false;
  for(let i=0;i<a.length;i++)if(a[i].id!==b[i].id||a[i].label!==b[i].label||a[i].suggested!==b[i].suggested)return false;
  return true;
}
function tagMask(setObj:Set<string>,keys:string[]):string{
  if(!keys.length||!setObj.size)return '';
  let out='';
  let any=false;
  for(let i=0;i<keys.length;i++){
    const has=setObj.has(keys[i]);
    if(has)any=true;
    out+=has?'1':'0';
  }
  return any?out:'';
}
function sameTagMask(setObj:Set<string>,keys:string[],prevSig:string):boolean{
  const n=keys.length;
  if(!n)return true;
  if(!setObj.size)return prevSig==='';
  if(prevSig===''){
    for(let i=0;i<n;i++)if(setObj.has(keys[i]))return false;
    return true;
  }
  for(let i=0;i<n;i++){
    const has=setObj.has(keys[i]);
    if((prevSig.charCodeAt(i)===49)!==has)return false;
  }
  return true;
}
function extractSheetText(fields:Map<string,string>|undefined):string[]{
  const out:string[]=[];
  if(!fields)return out;
  const pageTitle=fields.get('pageTitle')??'';
  const section=fields.get('section')??'';
  if(pageTitle)out.push(pageTitle);
  if(section)out.push(section);
  for(const [k,v] of fields){
    if(!k.startsWith('ink:')||!v||!v.includes('"text"'))continue;
    try{
      const el=JSON.parse(v) as {type?:string;isDeleted?:boolean;text?:string;customData?:{node?:string}};
      if(el?.type==='text'&&!el.isDeleted&&!el.customData?.node&&typeof el.text==='string'){
        const stripped=el.text.includes(';base64,')?el.text.replace(BASE64_DATA_URI,''):el.text;
        const cleaned=stripped.replace(/\s+/g,' ').trim();
        if(cleaned)out.push(cleaned);
      }
    }catch{
      // ignore malformed ink JSON
    }
  }
  return out;
}

const compareItems=(a:OrganizedItem,b:OrganizedItem)=>
  Number(b.today)-Number(a.today)||
  (a.today&&b.today?a.due!-b.due!:0)||
  (b.added??0)-(a.added??0)||
  titleCollator.compare(a.title,b.title);

type SheetRec={node:Node;notebook:string;fieldPairs:string[];text:string[]};
type ItemRec={
  node:Node;
  fieldPairs:string[];
  tagsArr:string[];
  courseKeys:string[];
  studyTopicKeys:string[];
  askCourseKeys:string[];
  userTaggedSig:string;
  userUntaggedTopicsSig:string;
  userUntaggedAskSig:string;
  dismissed:boolean;
  projectKeys:string[];
  rawProjects:string[];
  searchPre:string;
  searchPost:string;
  item:OrganizedItem;
};
type Snapshot={
  sheets:Map<string,SheetRec>;
  pagesByBook:Map<string,string[]>;
  byId:Map<string,ItemRec>;
  sortedIds:string[];
  edges:Edge[];
  lowerInclusive:number;
  upperExclusive:number;
  prevDue:number;
  nextDue:number;
};
type ClockCache={
  lowerInclusive:number;
  upperExclusive:number;
  prevDue:number;
  nextDue:number;
  result:Organized;
};

const stateCache=new WeakMap<State,ClockCache>();
let lastSnapshot:Snapshot|null=null;

function buildSearch(searchPre:string,names:string[],stageLabel:string,today:boolean,status:string,searchPost:string):string{
  const mid=names.length?names.join(' ')+' '+stageLabel:stageLabel;
  const full=searchPre+' '+mid+(today?' today':'')+(status?' '+status:'')+(searchPost?' '+searchPost:'');
  return nfc(full.toLowerCase());
}

function buildGroups(items:OrganizedItem[],projects:Map<string,string>):Organized{
  const groups=new Map<string,OrganizedItem[]>(lists.map(l=>[l,[]]));
  groups.set('All items',items);
  for(const name of [...projects.values()].sort(titleCollator.compare))groups.set('Project '+name,[]);
  for(const item of items){
    groups.get(item.done?'Done':item.stage)!.push(item);
    if(item.today)groups.get('Today')!.push(item);
    for(const name of item.names)groups.get('Project '+name)!.push(item);
  }
  return {groups,projects};
}

function computeItem(
  state:State,
  id:string,
  n:Node,
  fields:Map<string,string>|undefined,
  tagsSet:Set<string>|undefined,
  projects:Map<string,string>,
  pages:string[]|undefined,
  clock:number,
  midnight:number,
  links:Connection[],
  series:AssignmentSeriesIndex,
):ItemRec{
  const title=titleOf(state,n)||'(untitled)';
  const about=aboutOf(state,n);
  const tags=tagsSet?.size?[...tagsSet]:[];
  const courses:string[]=[];
  const topicTags:string[]=[];
  let unit='',chapter='';
  for(let i=0;i<tags.length;i++){
    const t=tags[i];
    if(t.startsWith('course/'))courses.push(t.slice(7));
    else if(t.startsWith('unit/')){if(!unit)unit=t.slice(5);}
    else if(t.startsWith('chapter/')){if(!chapter)chapter=t.slice(8);}
    else if(!/^(kind|when|order|timeline)\//.test(t)){
      topicTags.push(t.startsWith('topic/')?t.slice(6):t);
    }
  }
  const subjects=courses.length?unique(courses.map(neat)):[];
  const info=study(n,about);
  const studyTopics=info.topics;
  const rawTopics:string[]=[];
  for(let i=0;i<topicTags.length;i++)rawTopics.push(neat(topicTags[i]));
  for(let i=0;i<studyTopics.length;i++){
    const t=studyTopics[i];
    if(!state.userUntagged.has(pair(id,'topic/'+t)))rawTopics.push(neat(t));
  }
  const topics=unique(rawTopics);
  if(!unit&&info.unit)unit=info.unit;
  if(!chapter&&info.chapter)chapter=info.chapter;

  const added=numberDate(fields?.get('added'));
  const {date,source}=itemDate(state,n);
  const due=numberDate(fields?.get('due')??n.meta.due);
  const done=fields?.get('done')==='1';
  const dismissed=fields?.get('dismissed')==='1';
  const status=due===null?'':done?'Completed':dismissed?'Dismissed':deadlineContext(state,id,clock,series).uncertain?'Needs context':statusNames[bucket(due,clock,midnight,false)];

  let reason='';
  if(courses.length){
    const parts:string[]=[];
    for(let i=0;i<courses.length;i++){
      if(state.userTagged.has(pair(id,'course/'+courses[i])))parts.push('Filed by you');
    }
    reason=parts.join(' · ');
  }
  const askRaw=!subjects.length?fields?.get('ask'):undefined;
  const askCourses:string[]=[];
  let suggestion:string|undefined;
  if(askRaw){
    const parts=askRaw.split(' ');
    for(let i=0;i<parts.length;i++){
      const t=parts[i];
      if(t.startsWith('course/')){
        askCourses.push(t);
        if(suggestion===undefined&&!state.userUntagged.has(pair(id,t)))suggestion=t;
      }
    }
  }

  const projectKeys:string[]=[];
  const rawProjects:string[]=[];
  const names:string[]=[];
  if(fields){
    for(const [key,v] of fields){
      if(v&&key.startsWith(prefix)){
        const k=norm(v);
        if(!projects.has(k))projects.set(k,v);
        projectKeys.push(k);
        rawProjects.push(v);
        names.push(projects.get(k)!);
      }
    }
  }

  const wf=fields?.get('workflow');
  const explicitStage=wf==='Inbox'||wf==='Next'||wf==='Waiting'||wf==='Reference'?wf:undefined;
  // Adding a project must not silently hide pending undated or dated work from Inbox/Next.
  const stage:Stage=explicitStage??(subjects.length||dismissed?'Reference':due!==null?'Next':'Inbox');
  const today=!done&&!dismissed&&(status==='Overdue'||status==='Today');

  const preParts:string[]=[title];
  if(n.meta.location)preParts.push(n.meta.location);
  if(n.meta.name)preParts.push(n.meta.name);
  if(n.meta.sender)preParts.push(n.meta.sender);
  if(about)preParts.push(about);
  for(let i=0;i<tags.length;i++)preParts.push(tags[i]);
  for(let i=0;i<subjects.length;i++)preParts.push(subjects[i]);
  for(let i=0;i<topics.length;i++)preParts.push(topics[i]);
  if(unit)preParts.push('unit '+unit);
  if(chapter)preParts.push('chapter '+chapter);
  const searchPre=preParts.join(' ');

  const postParts:string[]=[];
  if(pages&&pages.length)for(let i=0;i<pages.length;i++)if(pages[i])postParts.push(pages[i]);
  if(n.text)postParts.push(n.text);
  const searchPost=postParts.join(' ');

  const search=buildSearch(searchPre,names,done?'Done':stage,today,status,searchPost);
  const item:OrganizedItem={
    id,title,kind:n.kind,subjects,topics,unit,chapter,date,added,source,due,status,links,reason,suggestion,search,
    names,stage,done,today,
  };
  const courseKeys=courses.length?courses.map(c=>pair(id,'course/'+c)):[];
  const studyTopicKeys=studyTopics.length?studyTopics.map(t=>pair(id,'topic/'+t)):[];
  const askCourseKeys=askCourses.length?askCourses.map(t=>pair(id,t)):[];
  return {
    node:n,
    fieldPairs:toFieldPairs(fields),
    tagsArr:tags,
    courseKeys,
    studyTopicKeys,
    askCourseKeys,
    userTaggedSig:tagMask(state.userTagged,courseKeys),
    userUntaggedTopicsSig:tagMask(state.userUntagged,studyTopicKeys),
    userUntaggedAskSig:tagMask(state.userUntagged,askCourseKeys),
    dismissed,
    projectKeys,
    rawProjects,
    searchPre,
    searchPost,
    item,
  };
}

function buildLinks(edges:Edge[],visible:Map<string,ItemRec>):Map<string,Connection[]>{
  const linksById=new Map<string,Connection[]>();
  const seen=new Set<string>();
  for(let i=0;i<edges.length;i++){
    const e=edges[i];
    if(e.from===e.to||!visible.has(e.from)||!visible.has(e.to))continue;
    const key=e.from<e.to?pair(e.from,e.to):pair(e.to,e.from);
    if(seen.has(key))continue;
    seen.add(key);
    let a=linksById.get(e.from);
    if(!a){a=[];linksById.set(e.from,a);}
    a.push({id:e.to,label:e.label,suggested:false});
    const reverse=e.label==='attached-to'?'attachment':e.label==='page-of'?'page':e.label;
    let b=linksById.get(e.to);
    if(!b){b=[];linksById.set(e.to,b);}
    b.push({id:e.from,label:reverse,suggested:false});
  }
  return linksById;
}

export function organize(state:State,clock:number):Organized{
  const validClock=Number.isFinite(clock);
  if(validClock){
    const hit=stateCache.get(state);
    if(hit&&clock>=hit.lowerInclusive&&clock<hit.upperExclusive&&clock>hit.prevDue&&clock<=hit.nextDue){
      return hit.result;
    }
  }

  const now=new Date(clock);
  const dayStart=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
  const midnight=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime()-1;
  const series=assignmentSeriesIndex(state);

  const prev=lastSnapshot;

  // Pass 1: Update notebook sheet caches and detect dirty parent notebooks
  const sheets=new Map<string,SheetRec>();
  const dirtyNotebooks=new Set<string>();
  const sheetsByBook=new Map<string,SheetRec[]>();

  for(const [id,node] of state.nodes){
    if(node.kind!=='board')continue;
    const book=node.meta.notebook;
    if(!book)continue;
    const fields=state.fields.get(id);
    const prevSheet=prev?.sheets.get(id);
    let rec:SheetRec;
    if(prevSheet&&prevSheet.node===node&&prevSheet.notebook===book&&sameFields(prevSheet.fieldPairs,fields)){
      rec=prevSheet;
    }else{
      const text=extractSheetText(fields);
      rec={node,notebook:book,fieldPairs:toFieldPairs(fields),text};
      dirtyNotebooks.add(book);
      if(prevSheet&&prevSheet.notebook!==book)dirtyNotebooks.add(prevSheet.notebook);
    }
    sheets.set(id,rec);
    let list=sheetsByBook.get(book);
    if(!list){list=[];sheetsByBook.set(book,list);}
    list.push(rec);
  }
  if(prev){
    for(const [id,oldSheet] of prev.sheets){
      if(!sheets.has(id))dirtyNotebooks.add(oldSheet.notebook);
    }
  }

  const pagesByBook=new Map<string,string[]>();
  for(const [book,list] of sheetsByBook){
    if(prev&&!dirtyNotebooks.has(book)&&prev.pagesByBook.has(book)){
      pagesByBook.set(book,prev.pagesByBook.get(book)!);
    }else{
      const combined:string[]=[];
      for(let i=0;i<list.length;i++){
        const t=list[i].text;
        for(let j=0;j<t.length;j++)combined.push(t[j]);
      }
      pagesByBook.set(book,combined);
    }
  }

  // Pass 2: Incremental item computation & project canonicalization
  const projects=new Map<string,string>();
  const byId=new Map<string,ItemRec>();
  const addedIds:string[]=[];
  let anySortKeyChanged=!prev;
  let prevDue=-Infinity,nextDue=Infinity;
  let lowerInclusive=validClock?dayStart:NaN;
  let upperExclusive=validClock?midnight+1:NaN;
  const sameClockWindow=
    validClock&&prev!==null&&
    clock>=prev.lowerInclusive&&clock<prev.upperExclusive&&
    clock>prev.prevDue&&clock<=prev.nextDue;

  for(const [id,n] of state.nodes){
    if(hidden.has(n.kind))continue;
    const fields=state.fields.get(id);
    const tagsSet=state.tags.get(id);
    const prevRec=prev?.byId.get(id);

    const canReuse=
      prevRec!==undefined&&
      prevRec.node===n&&
      sameFields(prevRec.fieldPairs,fields)&&
      sameTags(prevRec.tagsArr,tagsSet)&&
      (n.kind!=='notebook'||!dirtyNotebooks.has(id))&&
      sameTagMask(state.userTagged,prevRec.courseKeys,prevRec.userTaggedSig)&&
      sameTagMask(state.userUntagged,prevRec.studyTopicKeys,prevRec.userUntaggedTopicsSig)&&
      sameTagMask(state.userUntagged,prevRec.askCourseKeys,prevRec.userUntaggedAskSig);

    let activeRec:ItemRec;
    if(canReuse){
      // Register project canonical casing in state.nodes iteration order
      let namesChanged=false;
      const pKeys=prevRec.projectKeys;
      for(let i=0;i<pKeys.length;i++){
        const k=pKeys[i];
        if(!projects.has(k))projects.set(k,prevRec.rawProjects[i]);
        if(projects.get(k)!==prevRec.item.names[i])namesChanged=true;
      }

      // Check clock-dependent or cross-assignment status / today
      const oldItem=prevRec.item;
      let status=oldItem.status;
      let today=oldItem.today;
      let clockChanged=false;
      if((!sameClockWindow||n.kind==='assignment')&&oldItem.due!==null&&!oldItem.done&&!prevRec.dismissed){
        status=deadlineContext(state,id,clock,series).uncertain?'Needs context':statusNames[bucket(oldItem.due,clock,midnight,false)];
        today=status==='Overdue'||status==='Today';
        if(status!==oldItem.status||today!==oldItem.today)clockChanged=true;
      }

      if(!namesChanged&&!clockChanged){
        activeRec=prevRec;
      }else{
        const names=namesChanged?pKeys.map(k=>projects.get(k)!):oldItem.names;
        const search=buildSearch(prevRec.searchPre,names,oldItem.done?'Done':oldItem.stage,today,status,prevRec.searchPost);
        const item:OrganizedItem={...oldItem,names,status,today,search};
        if(today!==oldItem.today)anySortKeyChanged=true;
        activeRec={...prevRec,item};
      }
      byId.set(id,activeRec);
    }else{
      activeRec=computeItem(
        state,id,n,fields,tagsSet,projects,
        n.kind==='notebook'?pagesByBook.get(id):undefined,
        clock,midnight,
        prevRec?prevRec.item.links:[],
        series,
      );
      byId.set(id,activeRec);
      if(!prevRec){
        addedIds.push(id);
        anySortKeyChanged=true;
      }else{
        const a=prevRec.item,b=activeRec.item;
        if(a.today!==b.today||(b.today&&a.due!==b.due)||a.added!==b.added||a.title!==b.title){
          anySortKeyChanged=true;
        }
      }
    }
    const cur=activeRec.item;
    if(cur.due!==null&&!cur.done&&!activeRec.dismissed){
      if(cur.due<clock){if(cur.due>prevDue)prevDue=cur.due;}
      else if(cur.due<nextDue){nextDue=cur.due;}
      if(validClock&&n.kind==='assignment'&&fields?.get('due')===undefined&&fields?.get('deadlineConfirmed')!==String(cur.due)){
        const staleAt=cur.due+STALE_MS;
        if(staleAt<=clock){if(staleAt>lowerInclusive)lowerInclusive=staleAt;}
        else if(staleAt<upperExclusive){upperExclusive=staleAt;}
      }
    }
  }

  // Pass 3: Links (only rebuild when edges changed or a linked visible node was added/removed)
  let linksDirty=!prev||!sameEdges(prev.edges,state.edges);
  if(!linksDirty&&prev){
    if(byId.size-addedIds.length<prev.byId.size){
      for(const [id,oldRec] of prev.byId){
        if(!byId.has(id)&&oldRec.item.links.length){linksDirty=true;break;}
      }
    }
    if(!linksDirty&&addedIds.length&&state.edges.length){
      const addedSet=new Set(addedIds);
      for(let i=0;i<state.edges.length;i++){
        if(addedSet.has(state.edges[i].from)||addedSet.has(state.edges[i].to)){linksDirty=true;break;}
      }
    }
  }
  if(linksDirty&&state.edges.length){
    const linksById=buildLinks(state.edges,byId);
    for(const [id,rec] of byId){
      const nextLinks=linksById.get(id)??[];
      if(!sameLinks(rec.item.links,nextLinks)){
        byId.set(id,{...rec,item:{...rec.item,links:nextLinks}});
      }
    }
  }else if(linksDirty&&prev){
    for(const [id,rec] of byId){
      if(rec.item.links.length){
        byId.set(id,{...rec,item:{...rec.item,links:[]}});
      }
    }
  }

  // Pass 4: Order items (reuse previous sorted order when possible)
  const items:OrganizedItem[]=[];
  if(prev){
    const prevSorted=prev.sortedIds;
    for(let i=0;i<prevSorted.length;i++){
      const rec=byId.get(prevSorted[i]);
      if(rec)items.push(rec.item);
    }
    for(let i=0;i<addedIds.length;i++){
      items.push(byId.get(addedIds[i])!.item);
    }
    if(anySortKeyChanged)items.sort(compareItems);
  }else{
    for(const rec of byId.values())items.push(rec.item);
    items.sort(compareItems);
  }

  const result=buildGroups(items,projects);
  const sortedIds=prev&&!anySortKeyChanged&&byId.size===prev.byId.size&&addedIds.length===0
    ? prev.sortedIds
    : items.map(i=>i.id);
  lastSnapshot={
    sheets,pagesByBook,byId,sortedIds,edges:state.edges,
    lowerInclusive,
    upperExclusive,
    prevDue,nextDue,
  };

  if(validClock){
    stateCache.set(state,{lowerInclusive,upperExclusive,prevDue,nextDue,result});
  }
  return result;
}
