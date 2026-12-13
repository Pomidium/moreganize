import {assignmentSets} from "../kernel/assignments.ts";
import { useEffect, useMemo, useRef, useState } from 'react';
import { grouped, initial, library, noSubject, views, type Entry, type Grain, type Lens } from '../kernel/library.ts';
import { slug } from '../kernel/sort.ts';
import { untagOp, type Op } from '../kernel/log.ts';
import { isBook, isTextBook, isImageFile } from './pages.ts';
import { commit, now, useStore } from './store.ts';

const date = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'});
const month = new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric'});
const time = new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
const compare=(a:string,b:string)=>a.localeCompare(b,undefined,{numeric:true});
const label=(key:string)=>/^\d{4}-\d\d$/.test(key)?month.format(new Date(key+'-01T12:00')):
  /^\d{4}-w\d\d$/.test(key)?`Week ${Number(key.slice(6))} · ${key.slice(0,4)}`:
  /^\d{4}-\d\d-\d\d$/.test(key)?date.format(new Date(key+'T12:00')):key;
const caption={Assignments:'All assignments',Subjects:'All subjects',Topics:'All topics',Timeline:'All dates',Deadlines:'All deadlines',Relationships:'All connections'};
const empty={Assignments:'No assignments yet. Connect Classroom in Settings to bring them in.',Subjects:'No subjects here yet.',Topics:'No matching topics.',Timeline:'No matching dates.',Deadlines:'No dated tasks here. Use Due to add a reminder.',Relationships:'No links yet. Attachments and suggested matches will appear here.'};

export function Library({close,detail,read,notebook,add}:{close:()=>void;detail:(id:string)=>void;read:(item:Entry)=>void;notebook:(id:string)=>void;add:()=>void}) {
  const {state,associations}=useStore();
  const [clock,setClock]=useState(Date.now);
  const [lens,setLens]=useState<Lens>(initial);
  const [selected,select]=useState('');
  const [unit,setUnit]=useState(''),[chapter,setChapter]=useState('');
  const [limit,setLimit]=useState(60);
  const [filters,setFilters]=useState(false);
  const [edit,setEdit]=useState('');
  const [notice,setNotice]=useState<{message:string;batch:string}>();
  const results=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const tick=()=>setClock(Date.now());
    const timer=setInterval(tick,60000);
    document.addEventListener('visibilitychange',tick);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
  },[]);
  const entries=useMemo(()=>library(state,associations,clock),[state,associations,clock]);
  const {view,subject,kind,query,grain,byAdded,oldest}=lens;
  const assignments=view==='Assignments';
  const sets=useMemo(()=>assignments?associations?.materials??assignmentSets(state):null,[state,assignments,associations]);
  const subjects=view==='Subjects', timeline=view==='Timeline', due=view==='Deadlines', links=view==='Relationships';
  const index=useMemo(()=>grouped(entries,subjects?{...lens,subject:''}:lens),[entries,lens]);
  const group=subjects?subject:selected;
  const base=index.rows(group);
  const units=[...new Set(base.map(e=>e.unit).filter(Boolean))].sort(compare);
  const chapters=[...new Set(base.filter(e=>!unit||unit===e.unit).map(e=>e.chapter).filter(Boolean))].sort(compare);
  const rows=base.filter(e=>(!unit||unit===e.unit)&&(!chapter||chapter===e.chapter));
  const resetList=()=>{setLimit(60);setEdit('');results.current?.scrollTo(0,0);};
  const change=(patch:Partial<Lens>)=>{
    setLens({...lens,...patch,...(patch.view==='Assignments'?{kind:''}:{})});
    if ('view' in patch) setFilters(false);
    if ('view' in patch || 'grain' in patch || 'byAdded' in patch || 'subject' in patch) select('');
    if(!('oldest' in patch)){setUnit('');setChapter('');}resetList();
  };
  const pick=(key:string)=>{if(subjects)change({subject:key});else {select(key);resetList();}};
  const save=(ops:Op[],message:string)=>{
    if (!ops.length) return;
    const batch='library:'+crypto.randomUUID();
    commit('user',ops,batch);setEdit('');setNotice({message,batch});
  };
  const file=(item:Entry,data:FormData)=>{
    const tag=slug(String(data.get('course')??''));
    if(!tag)return;
    const key='course/'+tag;
    const ops:Op[]=[];
    const {state,log}=now();
    for(const t of state.tags.get(item.id)??[]) if(t.startsWith('course/') && t!==key) ops.push(untagOp(log,item.id,t));
    ops.push({op:'tag',node:item.id,tag:key});
    save(ops,`Filed “${item.title}” under ${tag.replaceAll('-',' ')}.`);
  };
  const groupButton=(name:string,count:number)=><button key={name} aria-pressed={group===name} onClick={()=>pick(name)}>
    <span>{name?(timeline?label(name):name):caption[view]}</span><small>{count}</small></button>;
  const filter=(name:string,value:string,values:string[],onChange:(value:string)=>void)=><select aria-label={name} className="field" value={value} onChange={e=>onChange(e.target.value)}>
    <option value="">All {name.toLowerCase()}s</option>
    {value&&!values.includes(value)&&<option value={value}>{value} (0)</option>}
    {values.map(v=><option key={v} value={v}>{name==='Unit'||name==='Chapter'?name+' ':''}{v}</option>)}
  </select>;
  return <div className="sheet library-sheet" onClick={close} onKeyDown={e=>{if(e.key==='Escape'){if(edit)setEdit('');else close();}e.stopPropagation();}}>
    <section className="library" role="dialog" aria-label="Library" aria-modal="true" onClick={e=>e.stopPropagation()}>
      <header><h2>Library</h2><span className="label">{entries.size} items</span>
        <button className="btn plain" onClick={add}>+ Add</button><button className="btn" autoFocus onClick={close}>Close</button></header>
      <nav aria-label="Organize by">{views.map(v=><button key={v} aria-pressed={v===view} onClick={()=>change({view:v})}>{v}</button>)}</nav>
      <div className={"library-filters"+(filters?" expanded":"")}>
        <input type="search" className="field" aria-label="Search library" placeholder="Search titles, tags, senders…" value={query} onChange={e=>change({query:e.target.value})}/>
        <button className="btn filter-trigger" aria-expanded={filters} onClick={()=>setFilters(!filters)}>{filters?'Done':`Filters${(!subjects&&subject)||kind||oldest||(timeline&&(byAdded||grain!=='month'))?' •':''}`}</button>
        {!subjects && filter('Subject',subject,index.subjects,v=>change({subject:v}))}
        {!assignments&&filter('Type',kind,index.kinds,v=>change({kind:v}))}
        {timeline && <><select className="field" aria-label="Date source" value={byAdded?'added':'date'} onChange={e=>change({byAdded:e.target.value==='added'})}><option value="date">Item date</option><option value="added">Date added</option></select>
          <select aria-label="Group dates by" className="field" value={grain} onChange={e=>change({grain:e.target.value as Grain})}>
            <option value="month">Month</option><option value="week">Week</option><option value="day">Day</option></select></>}
        {!due&&!assignments&&<button className="btn plain" onClick={()=>change({oldest:!oldest})}>{oldest?'Oldest ↑':'Newest ↓'}</button>}
      </div>
      {notice && <div className="library-notice" role="status"><span>{notice.message}</span><button className="btn plain" onClick={()=>{commit('user',[{op:'revert',batch:notice.batch}]);setNotice(undefined);}}>Undo</button></div>}
      <div className="library-body">
        <aside aria-label={caption[view]}>{groupButton('',index.items.length)}{index.labels.map(k=>groupButton(k,index.groups.get(k)!.length))}</aside>
        <div className="library-results" ref={results}>
          <div className="library-summary"><strong>{group?(timeline?label(group):group):caption[view]}</strong><span>{rows.length}</span>
            {subjects && (units.length>0||unit) && filter('Unit',unit,units,v=>{setUnit(v);setChapter('');resetList();})}
            {subjects && (chapters.length>0||chapter) && filter('Chapter',chapter,chapters,v=>{setChapter(v);resetList();})}
          </div>
          {timeline&&!byAdded&&<p className="hint">Item date uses the recorded or printed date, then due, scanned or added date.</p>}
          {!rows.length && <div className="library-empty">
            <p>{!entries.size?'Add your first file to start your library.':(group||query||subject||kind||unit||chapter)?'No items match these filters.':empty[view]}</p>
            {!entries.size?<button className="btn" onClick={add}>Add files</button>:<button className="btn" onClick={()=>change({...initial,view})}>Reset filters</button>}
          </div>}
          {rows.slice(0,limit).map(item=>{
            const n=state.nodes.get(item.id)!;
            const readable=isBook(n)||isImageFile(n)||isTextBook(n);
            const at=due||assignments?item.due:timeline&&byAdded?item.added:item.date;
            const dateLabel=due||assignments?'Due':timeline&&byAdded?'Added':item.source;
            const extras=[item.unit&&'Unit '+item.unit,item.chapter&&'Ch. '+item.chapter,...item.topics.slice(0,3)].filter(Boolean);
            return <article key={item.id} data-item={item.id}>
              <div className="library-row"><button className="library-title" title="View details and tags" onClick={()=>detail(item.id)}>
                <span className="label">{item.kind} · {item.subjects.join(' / ')||noSubject}</span>
                <b>{item.title}</b>{extras.length>0&&<small>{extras.join(' · ')}</small>}
              </button>
              <div className="library-date">{(due||assignments) && <b className={item.status==='Overdue'?'count':''}>{item.status}</b>}
                {at===null?(assignments?'No deadline':'Undated'):`${dateLabel} ${date.format(at)}${due||assignments?' · '+time.format(at):''}`}</div></div>
              {assignments&&<div className="connections assignment-materials">
                {!sets?.get(item.id)?.length&&<small>No matching materials yet</small>}
                {sets?.get(item.id)?.map(m=>{
                  const source=state.nodes.get(m.id)!;
                  const entry=entries.get(m.id);
                  return <div key={m.id}>
                    <button onClick={()=>entry&&(isBook(source)||isImageFile(source)||isTextBook(source))?read(entry):detail(m.id)}>
                      <small>{m.suggested?'Suggested · ':''}{source.kind} · {m.why}</small><br/>{entry?.title||source.title} ↗
                    </button>
                    {m.why==='Confirmed'&&<button className="btn" onClick={()=>{
                      const removes=[...now().log.values()].filter(e=>e.op==='link'&&e.from===m.id&&e.to===item.id&&e.label==='for-assignment').map(e=>e.id);
                      save([{op:'unlink',removes},{op:'set',node:item.id,field:'dismiss:'+m.id,value:'1'}],'Unlinked from '+item.title);
                    }}>Unlink</button>}
                    {m.suggested&&<><button className="btn" onClick={()=>save([{op:'link',from:m.id,to:item.id,label:'for-assignment'}],'Linked to '+item.title)}>Link</button>
                      <button aria-label="Not this assignment" onClick={()=>save([{op:'set',node:item.id,field:'dismiss:'+m.id,value:'1'}],'Match dismissed.')}>×</button></>}
                  </div>;
                })}
              </div>}
              {links && <div className="connections">{item.links.filter(c=>!group||(group==='Suggested')===c.suggested).map(c=><div key={c.id}>
                <button onClick={()=>detail(c.id)}><small>{c.suggested?'Suggested · '+c.label:c.label.replaceAll('-',' ')}</small> ↗ {entries.get(c.id)?.title}</button>
                {c.suggested&&<button aria-label="Not related" onClick={()=>save([{op:'set',node:item.id,field:'dismiss:'+c.id,value:'1'}],'Suggestion dismissed.')}>×</button>}
              </div>)}</div>}
              {edit===item.id?<form className="file-under" onSubmit={e=>{e.preventDefault(); file(item,new FormData(e.currentTarget));}}>
                <input className="field" aria-label="File under subject" autoFocus required pattern=".*[a-zA-Z0-9].*" maxLength={70} list="library-courses" name="course" defaultValue={item.suggestion?.slice(7).replaceAll('-',' ')??item.subjects[0]??''} placeholder="Subject name"/>
                <button className="btn go">{item.subjects.length?'Replace subject':'File'}</button><button type="button" className="btn plain" onClick={()=>setEdit('')}>Cancel</button>
              </form>:<footer>
                {readable&&<button className="btn" onClick={()=>read(item)}>Open</button>}
                {n.kind==='notebook'&&<button className="btn" onClick={()=>notebook(item.id)}>Open notebook</button>}
                <button className="btn plain" onClick={()=>setEdit(item.id)}>{item.suggestion?'Review: '+item.suggestion.slice(7).replaceAll('-',' '):item.subjects.length?'Change subject':'File under…'}</button>
                {subjects&&item.reason&&<small title={item.reason}>{item.reason}</small>}
              </footer>}
            </article>;
          })}
          {rows.length>limit&&<button className="btn" onClick={()=>setLimit(limit+60)}>Show more · {rows.length-limit} left</button>}
        </div>
      </div>
      <datalist id="library-courses">{index.subjects.filter(c=>c!==noSubject).map(c=><option key={c}>{c}</option>)}</datalist>
    </section>
  </div>;
}
