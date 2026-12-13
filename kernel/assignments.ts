import {aboutOf,titleOf,words} from './find.ts';
import {pair,type State,type Node,type Op} from './log.ts';

// Never create a stored relationship until the student accepts one.
export type Material={id:string;why:string;suggested:boolean};
const stop=new Set(words('homework worksheet class course lab report work pdf docx chapter unit assignment notes review project draft final group page file copy due deadline submit submitted activity question exercise test quiz study guide sheet practice document student teacher school classroom google www http https com org edu lesson reading material name date period grade please this that from have with your will about into bring need complete tomorrow today next week part number attached'));
const tokens=(text:string)=>new Set(words(text).filter(w=>w.length>=4&&!stop.has(w)&&/^[a-z]+$/.test(w)));
const clean=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const number=(s:string)=>s.match(/\b(?:lab|unit|assignment|chapter|worksheet|part)\s*#?\s*(\d+)\b/i)?.[0].toLowerCase().replace(/[^a-z0-9]/g,'');
const kinds=new Set(['file','scan','note','handwriting','notebook','announcement','email']);
export function assignmentSets(s:State){
  const out=new Map<string,Material[]>();
  const urls=new Map<string,string[]>();
  const classroom=(text:string)=>[...text.matchAll(/https:\/\/classroom\.google\.com\/(?:u\/\d+\/)?c\/([\w-]+)\/a\/([\w-]+)(?=[/?#\s.,)>]|$)/g)].map(m=>m[1]+'/'+m[2]);
  const byWord=new Map<string,string[]>();
  const courses=(n:Node)=>{
    const tags=[...s.tags.get(n.id)??[]].filter(t=>t.startsWith('course/')&&s.userTagged.has(pair(n.id,t))).map(t=>clean(t.slice(7)));
    return tags.length?tags:n.meta.course?[clean(n.meta.course)]:[];
  };
  const tasks=new Map<string,{title:Set<string>;body:Set<string>;courses:string[];num?:string}>();
  for(const [id,n] of s.nodes)if(n.kind==='assignment'){
    out.set(id,[]);
    for(const path of classroom(n.meta.link||''))urls.set(path,[...urls.get(path)??[],id]);
    const name=titleOf(s,n),cs=courses(n),title=tokens(name),body=tokens(n.text.slice(0,1200));
    for(const c of cs) for(const word of tokens(c)){title.delete(word);body.delete(word);}
    tasks.set(id,{title,body,courses:cs,num:number(name)});
    for(const w of new Set([...title,...body])){
      if(!byWord.has(w))byWord.set(w,[]);
      byWord.get(w)!.push(id);
    }
  }
  if(!tasks.size)return out;
  const linked=new Set<string>();
  for(const {from,to,label} of s.edges){
    const root=tasks.has(to)?to:from,other=root===to?from:to;
    if(!tasks.has(root)||!s.nodes.has(other)||root===other||out.get(root)!.some(m=>m.id===other))continue;
    out.get(root)!.push({id:other,why:label==='attached-to'?'Attachment':label==='for-assignment'?'Confirmed':label,suggested:false});
    if(label==='for-assignment'||label==='attached-to')linked.add(other);
  }
  for(const [id,n] of s.nodes){
    if(!kinds.has(n.kind)||linked.has(id))continue;
    const text=aboutOf(s,n)||[titleOf(s,n),n.meta.name,n.text.slice(0,2000)].join(' ');
    const terms=tokens(text),cs=courses(n),num=number(text.slice(0,120));
    const matches=new Map<string,string[]>();
    for(const w of terms){
      const ids=byWord.get(w);
      if(!ids||ids.length>60)continue;
      for(const root of ids){if(!matches.has(root))matches.set(root,[]);matches.get(root)!.push(w);}
    }
    const exact=new Set(classroom(text).flatMap(path=>urls.get(path)??[]));
    if(exact.size>1)continue;
    for(const root of exact)if(!matches.has(root))matches.set(root,[]);
    const candidates=[];
    for(const [root,hits] of matches){
      const task=tasks.get(root)!;
      if(s.fields.get(id)?.get('dismiss:'+root)==='1'||s.fields.get(root)?.get('dismiss:'+id)==='1')continue;
      if(cs.length&&task.courses.length&&!cs.some(c=>task.courses.includes(c)))continue;
      if(exact.size){
        if(exact.has(root))candidates.push({root,score:100,why:'Same Classroom assignment link'});
        continue;
      }
      if(num&&task.num&&num.replace(/\d/g,'')===task.num.replace(/\d/g,'')&&num!==task.num)continue;
      const title=hits.filter(w=>task.title.has(w));
      if(title.length<2 && !(title.length===1&&hits.length>=3))continue;
      candidates.push({root,score:title.length*3+Math.min(hits.length,5),why:'Shared terms: '+[...new Set([...title,...hits])].slice(0,4).join(', ')});
    }
    candidates.sort((a,b)=>b.score-a.score);
    const [best,next]=candidates;
    if(!best||next&&best.score-next.score<2)continue;
    const list=out.get(best.root)!;
    if(!list.some(m=>m.id===id))list.push({id,why:best.why,suggested:true});
  }
  return out;
}

// Record the transition with the replacement, not a second reminder. A local
// snooze remains separate from the deadline published by Classroom.
export function sourceUpdate(old:Node,node:Node):Op[]{
  if(node.kind==='assignment'&&Number(old.meta.updated)>Number(node.meta.updated))return [];
  const ops:Op[]=[{op:'add',node}];
  if(node.kind==='assignment'&&old.meta.due!==node.meta.due){
    ops.push({op:'set',node:node.id,field:'deadlineChange',value:JSON.stringify([old.meta.due??'',node.meta.due??''])});
  }
  return ops;
}
export function deadlineChanges(s:State){
  const changes=[];
  for(const [id,f] of s.fields){
    const raw=f.get('deadlineChange'),n=s.nodes.get(id);
    if(!raw||n?.kind!=='assignment')continue;
    try{
      const dates=JSON.parse(raw);
      if(!Array.isArray(dates)||dates.length!==2||!dates.every(v=>v===''||typeof v==='string'&&/^\d+$/.test(v)&&Number.isFinite(new Date(Number(v)).getTime())))continue;
      const [before,after]=dates;
      if(after!==(n.meta.due??'')||before===after)continue;
      changes.push({id,before,after,local:f.get('due'),title:titleOf(s,n)});
    }catch{/* Ignore malformed imported fields. */}
  }
  return changes;
}

// A message can prompt review but is never an authoritative date. Keep the
// source quote so the student can distinguish a moved deadline from a guess.
export type DeadlineHint={task:string;source:string;quote:string;suggested:boolean};
export function deadlineHints(s:State,sets:Map<string,Material[]>):DeadlineHint[]{
  const hints:DeadlineHint[]=[];
  const changed=/\b(?:(?:due date|deadline) (?:has been |is |was )?(?:now |been )?(?:moved|changed|extended|postponed|pushed back|brought forward)|new (?:due date|deadline)|(?:is |are )?now due|due (?:instead|now)|extension (?:to|until)|extended (?:the )?(?:due date|deadline|until|to))\b/i;
  for(const [task,materials] of sets)for(const m of materials){
    const n=s.nodes.get(m.id);
    if(!n||!['email','announcement'].includes(n.kind))continue;
    const line=(n.title+'\n'+n.text.slice(0,1800)).split(/[\n.!?]+/).find(line=>changed.test(line)&&!/^\s*>|\b(?:not|never|no|isn't|hasn't|wasn't)\b/i.test(line));
    if(!line)continue;
    const at=Math.max(0,line.search(changed)-60);
    hints.push({task,source:n.id,quote:line.slice(at,at+180).trim(),suggested:m.suggested});
  }
  return hints;
}
export function pendingHints(s:State,hints:DeadlineHint[]=[],now=Date.now()){
  return hints.filter(h=>{
    const f=s.fields.get(h.task),task=s.nodes.get(h.task),source=s.nodes.get(h.source);
    if(!task||!source||f?.get('done')==='1'||f?.get('dismissed')==='1'||f?.get('seenUpdate:'+h.source)===h.quote)return false;
    const sent=Number(source.meta.date);
    if(sent>0&&(sent<now-14*86400000||sent<Number(task.meta.updated)))return false;
    return true;
  });
}

// Local calendar days, not 24-hour windows. A snoozed reminder isn't a new
// school deadline, and a closed assignment should never prompt another check.
export function tomorrowAssignments(s:State,clock=Date.now()):string[]{
  const now=new Date(clock);
  const start=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime();
  const end=new Date(now.getFullYear(),now.getMonth(),now.getDate()+2).getTime();
  const ids:string[]=[];
  for(const [id,node] of s.nodes){
    if(node.kind!=='assignment')continue;
    const f=s.fields.get(id),due=Number(node.meta.due);
    if(f?.get('done')==='1'||f?.get('dismissed')==='1'||(f?.has('due')&&f.get('due')!==node.meta.due))continue;
    if(due>=start&&due<end)ids.push(id);
  }
  return ids.sort((a,b)=>Number(s.nodes.get(a)!.meta.due)-Number(s.nodes.get(b)!.meta.due));
}
