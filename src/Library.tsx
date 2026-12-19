import {packetFor} from '../kernel/packets.ts';
import {assignmentSets} from "../kernel/assignments.ts";
import { useEffect, useMemo, useRef, useState } from 'react';
import { grouped, initial, library, noSubject, views, type Entry, type Grain, type Lens, type PaperKind } from '../kernel/library.ts';
import { slug } from '../kernel/sort.ts';
import { untagOp, type Op } from '../kernel/log.ts';
import { isBook, isTextBook, isImageFile } from './pages.ts';
import { commit, getBlob, now, useStore } from './store.ts';
import { describe } from './world.ts';
import './shelf.css';

const date = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'});
const month = new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric'});
const time = new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
const compare=(a:string,b:string)=>a.localeCompare(b,undefined,{numeric:true});
const label=(key:string)=>/^\d{4}-\d\d$/.test(key)?month.format(new Date(key+'-01T12:00')):
  /^\d{4}-w\d\d$/.test(key)?`Week ${Number(key.slice(6))} · ${key.slice(0,4)}`:
  /^\d{4}-\d\d-\d\d$/.test(key)?date.format(new Date(key+'T12:00')):key;
const caption={Assignments:'All assignments',Subjects:'All subjects',Topics:'All topics',Timeline:'All dates',Deadlines:'All deadlines',Relationships:'All connections'};
const empty={Assignments:'No assignments yet. Connect Classroom in Settings to bring them in.',Subjects:'No subjects here yet.',Topics:'No matching topics.',Timeline:'No matching dates.',Deadlines:'No dated tasks here. Use Due to add a reminder.',Relationships:'No links yet. Attachments and suggested matches will appear here.'};
const paperLabel:Record<Exclude<PaperKind,''>,string>={scan:'Scan',pdf:'PDF',image:'Image'};

// Only decode visible photos. Keep a small canvas instead of retaining the full image.
function PaperPreview({id}:{id:string}) {
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const canvas=ref.current!;
    let active=true;
    const observer=new IntersectionObserver(([entry])=>{
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void getBlob(id).then(async blob=>{
        if (!active || !(blob instanceof Blob)) return;
        const image=await createImageBitmap(blob,{resizeWidth:144});
        try {
          if (!active) return;
          const scale=Math.min(canvas.width/image.width,canvas.height/image.height);
          const w=image.width*scale,h=image.height*scale;
          canvas.getContext('2d')!.drawImage(image,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
          canvas.dataset.ready='true';
        } finally { image.close(); }
      }).catch(()=>{ if(active) canvas.hidden=true; });
    });
    observer.observe(canvas);
    return ()=>{active=false;observer.disconnect();};
  },[id]);
  return <canvas className="paper-preview" aria-hidden="true" width={144} height={184} ref={ref}/>;
}

export function Library({close,detail,read,notebook,add,scan,backup,desk}:{desk?:(id:string)=>void;backup?:()=>void;close:()=>void;detail:(id:string)=>void;read:(item:Entry)=>void;notebook:(id:string)=>void;add:()=>void;scan?:()=>void}) {
  const {state,associations}=useStore();
  const [clock,setClock]=useState(Date.now);
  const [lens,setLens]=useState<Lens>(initial);
  const [selected,select]=useState('');
  const [unit,setUnit]=useState(''),[chapter,setChapter]=useState('');
  const [limit,setLimit]=useState(60);
  const [filters,setFilters]=useState(false);
  const [edit,setEdit]=useState('');
  const [describeId,setDescribeId]=useState('');
  const [notice,setNotice]=useState<{message:string;batch:string}>();
  const results=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const tick=()=>setClock(Date.now());
    const timer=setInterval(tick,60000);
    document.addEventListener('visibilitychange',tick);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
  },[]);
  const entries=useMemo(()=>library(state,associations,clock),[state,associations,clock]);
  const {view,subject,kind,query,grain,byAdded,oldest,papers=false,review=false}=lens;
  const assignments=view==='Assignments';
  const sets=useMemo(()=>assignments?associations?.materials??assignmentSets(state):null,[state,assignments,associations]);
  const subjects=view==='Subjects', timeline=view==='Timeline', due=view==='Deadlines', links=view==='Relationships';
  const index=useMemo(()=>grouped(entries,subjects?{...lens,subject:''}:lens),[entries,lens]);
  const group=subjects?subject:selected;
  const base=index.rows(group);
  const units=[...new Set(base.map(e=>e.unit).filter(Boolean))].sort(compare);
  const chapters=[...new Set(base.filter(e=>!unit||unit===e.unit).map(e=>e.chapter).filter(Boolean))].sort(compare);
  const rows=base.filter(e=>(!unit||unit===e.unit)&&(!chapter||chapter===e.chapter));
  const reviewCount=papers?index.counts.paperReview:index.counts.review;
  const quickClasses=index.classes.filter(c=>!papers||c.papers>0||subject===c.name);
  const resetList=()=>{setLimit(60);setEdit('');setDescribeId('');results.current?.scrollTo(0,0);};
  const change=(patch:Partial<Lens>)=>{
    setLens({...lens,...patch,...(patch.view==='Assignments'?{kind:''}:{})});
    if ('view' in patch) setFilters(false);
    if ('view' in patch || 'grain' in patch || 'byAdded' in patch || 'subject' in patch || 'papers' in patch || 'review' in patch) select('');
    if(!('oldest' in patch)){setUnit('');setChapter('');}resetList();
  };
  const pick=(key:string)=>{if(subjects)change({subject:key});else {select(key);resetList();}};
  const save=(ops:Op[],message:string)=>{
    if (!ops.length) return;
    const batch='library:'+crypto.randomUUID();
    commit('user',ops,batch);setEdit('');setDescribeId('');setNotice({message,batch});
  };
  const fileTo=(item:Entry,raw:string)=>{
    const tag=slug(raw);
    if(!tag)return;
    const key='course/'+tag;
    const ops:Op[]=[];
    const {state,log}=now();
    for(const t of state.tags.get(item.id)??[]) if(t.startsWith('course/') && t!==key) ops.push(untagOp(log,item.id,t));
    ops.push({op:'tag',node:item.id,tag:key});
    save(ops,`Filed “${item.title}” under ${tag.replaceAll('-',' ')}.`);
  };
  const file=(item:Entry,data:FormData)=>fileTo(item,String(data.get('course')??''));
  const saveAbout=(item:Entry,data:FormData)=>{
    const text=String(data.get('about')??'').trim();
    if(!text) return;
    const batch=describe(item.id,text);
    setDescribeId('');
    if(batch) setNotice({message:`Updated “${item.title}” and refreshed filing.`,batch});
  };
  const groupButton=(name:string,count:number)=><button key={name} aria-pressed={group===name} onClick={()=>pick(name)}>
    <span>{name?(timeline?label(name):name):caption[view]}</span><small>{count}</small></button>;
  const filter=(name:string,value:string,values:string[],onChange:(value:string)=>void)=><select aria-label={name} className="field" value={value} onChange={e=>onChange(e.target.value)}>
    <option value="">All {name.toLowerCase()}s</option>
    {value&&!values.includes(value)&&<option value={value}>{value} (0)</option>}
    {values.map(v=><option key={v} value={v}>{name==='Unit'||name==='Chapter'?name+' ':''}{v}</option>)}
  </select>;
  const hasActiveFilters=Boolean((!subjects&&subject)||kind||oldest||(timeline&&(byAdded||grain!=='month')));
  return <div className="sheet library-sheet" onClick={close} onKeyDown={e=>{if(e.key==='Escape'){if(describeId)setDescribeId('');else if(edit)setEdit('');else close();}e.stopPropagation();}}>
    <section className="library library-shelf" role="dialog" aria-label="Library" aria-modal="true" onClick={e=>e.stopPropagation()}>
      <header><h2>Library</h2><span className="label">{entries.size} items</span>
        {scan && <button className="btn shelf-scan" onClick={scan}>Scan</button>}
        <button className="btn plain" onClick={add}>+ Add</button><button className="btn" autoFocus onClick={close}>Close</button></header>
      <nav aria-label="Organize by">{views.map(v=><button key={v} aria-pressed={v===view} onClick={()=>change({view:v})}>{v}</button>)}</nav>
      <div className="shelf-bar">
        <div className="shelf-controls">
          <div className="shelf-segment" role="group" aria-label="Filter items">
            <button className="shelf-pill" aria-pressed={!papers&&!review} onClick={()=>change({papers:false,review:false})}>All <small>{index.counts.total}</small></button>
            <button className="shelf-pill" aria-pressed={papers} title="Scans, PDFs, and images" onClick={()=>change({papers:!papers,...(!papers?{view:'Subjects',kind:'',subject:''}:{})})}>Papers <small>{index.counts.papers}</small></button>
          </div>
          {(reviewCount>0||review)&&<button className="shelf-pill shelf-review-pill" aria-pressed={review} onClick={()=>change({review:!review,...(!review?{view:'Subjects',kind:'',subject:'',query:''}:{})})}>Needs review <small>{reviewCount}</small></button>}
          {papers&&<span className="shelf-scope-hint">Scans, PDFs &amp; images</span>}
        </div>
        {quickClasses.length>0&&<div className="shelf-classes" role="group" aria-label="Quick class navigation">
          <button className="shelf-chip" aria-pressed={!subject} onClick={()=>change({subject:''})}>All classes</button>
          {quickClasses.map(c=><button key={c.name} className="shelf-chip" aria-pressed={subject===c.name} onClick={()=>change({subject:subject===c.name?'':c.name})}>
            <span>{c.name}</span><small>{papers?c.papers:c.count}</small>
          </button>)}
        </div>}
      </div>
      <div className={"library-filters"+(filters?" expanded":"")}>
        <input type="search" className="field" aria-label="Search library" placeholder="Search titles, printed words, tags…" value={query} onChange={e=>change({query:e.target.value})}/>
        <button className="btn filter-trigger" aria-expanded={filters} onClick={()=>setFilters(!filters)}>{filters?'Done':`Filters${hasActiveFilters?' •':''}`}</button>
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
            {papers&&backup&&<button className="btn plain" onClick={backup}>Account & backup</button>}
            {subjects && (units.length>0||unit) && filter('Unit',unit,units,v=>{setUnit(v);setChapter('');resetList();})}
            {subjects && (chapters.length>0||chapter) && filter('Chapter',chapter,chapters,v=>{setChapter(v);resetList();})}
          </div>
          {timeline&&!byAdded&&<p className="hint">Item date uses the recorded or printed date, then due, scanned or added date.</p>}
          {!rows.length && <div className="library-empty">
            <p>{!entries.size?'Add your first file to start your library.':review?'Nothing needs review right now.':papers&&!index.counts.papers?'No scanned papers, PDFs, or images yet.':(group||query||subject||kind||unit||chapter||papers)?'No items match these filters.':empty[view]}</p>
            <div className="library-empty-actions">
              {!entries.size||(!index.counts.papers&&papers)?<>{scan&&<button className="btn go" onClick={scan}>Scan paper</button>}<button className="btn" onClick={add}>Add files</button></>:<button className="btn" onClick={()=>change({...initial,view})}>Reset filters</button>}
            </div>
          </div>}
          {rows.slice(0,limit).map(item=>{
            const n=state.nodes.get(item.id)!;
            const packet=packetFor(state,item.id);
            const readable=isBook(n)||isImageFile(n)||isTextBook(n);
            const at=due||assignments?item.due:timeline&&byAdded?item.added:item.date;
            const dateLabel=due||assignments?'Due':timeline&&byAdded?'Added':item.source;
            const extras=[item.unit&&'Unit '+item.unit,item.chapter&&'Ch. '+item.chapter,...item.topics.slice(0,3)].filter(Boolean);
            const suggestedCourse=item.suggestion?.slice(7).replaceAll('-',' ');
            return <article key={item.id} data-item={item.id} data-needs-review={item.needsReview?'true':undefined}>
              <div className="library-row">
              {isImageFile(n)&&<button className="paper-open" aria-label={'Open '+item.title} onClick={()=>read(item)}><PaperPreview id={item.id}/></button>}
              <button className="library-title" title="View details and tags" onClick={()=>detail(item.id)}>
                <span className="label shelf-meta-line">
                  {item.paperKind?<span className="shelf-badge shelf-badge-paper">{paperLabel[item.paperKind]}{(item.pages??0)>1?` · ${item.pages} pp`:''}</span>:<span>{item.kind}</span>}
                  {packet.length>1&&<span>Packet · {packet.indexOf(item.id)+1}/{packet.length}</span>}
                  <span>· {item.subjects.join(' / ')||noSubject}</span>
                  {item.unreadable&&<span className="shelf-badge shelf-badge-warn" title={item.indexError||'Check the text on this sheet'}>Check text</span>}
                  {!item.unreadable&&!item.subjects.length&&item.paper&&<span className="shelf-badge shelf-badge-unfiled">Unfiled</span>}
                </span>
                <b>{item.unreadable&&item.paperKind==='scan'&&!state.fields.get(item.id)?.get('title')&&!/\p{L}{3}/u.test(item.title)?'Untitled scan':item.title}</b>{extras.length>0&&<small>{extras.join(' · ')}</small>}
              </button>
              <div className="library-date">{(due||assignments) && <b className={item.status==='Overdue'?'count':''}>{item.status}</b>}
                {at===null?(assignments?'No deadline':'Undated'):`${dateLabel} ${date.format(at)}${due||assignments?' · '+time.format(at):''}`}</div></div>
              {item.unreadable&&<p className="shelf-review-hint">{item.indexError||'The text could not be read reliably. Open it to inspect, describe it, or file under a class.'}</p>}
              {item.paper&&!item.subjects.length&&<p className="shelf-review-hint">{suggestedCourse?'Possible class: '+suggestedCourse+'. Not confirmed.':'Class unknown. '+(item.unreadable?'The text may be incomplete.':'No clear subject match yet.')}</p>}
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
                <input className="field" aria-label="File under subject" autoFocus required pattern=".*[a-zA-Z0-9].*" maxLength={70} list="library-courses" name="course" defaultValue={suggestedCourse??item.subjects[0]??''} placeholder="Subject name"/>
                <button className="btn go">{item.subjects.length?'Replace subject':'File'}</button><button type="button" className="btn plain" onClick={()=>setEdit('')}>Cancel</button>
                {index.classes.length>0&&<div className="shelf-quick-classes" aria-label="Quick file under class">
                  {index.classes.slice(0,8).map(c=><button key={c.name} type="button" onClick={()=>fileTo(item,c.name)}>{c.name}</button>)}
                </div>}
              </form>:describeId===item.id?<form className="shelf-describe" onSubmit={e=>{e.preventDefault(); saveAbout(item,new FormData(e.currentTarget));}}>
                <input className="field" aria-label="Describe sheet" autoFocus required maxLength={300} name="about" defaultValue={item.about} placeholder="What is this sheet? e.g. Biology mitosis lab"/>
                <button className="btn go">Save &amp; file</button><button type="button" className="btn plain" onClick={()=>setDescribeId('')}>Cancel</button>
              </form>:<footer>
                {readable&&<button className="btn" onClick={()=>read(item)}>Open</button>}
                {item.paper&&desk&&readable&&<button className="btn" onClick={()=>desk(item.id)}>{packet.length>1?'Packet on board':'On board'}</button>}
                {n.kind==='notebook'&&<button className="btn" onClick={()=>notebook(item.id)}>Open notebook</button>}
                <button className="btn plain" onClick={()=>{setDescribeId('');setEdit(item.id);}}>{suggestedCourse?'Review: '+suggestedCourse:item.subjects.length?'Change subject':'File under…'}</button>
                {suggestedCourse&&<button className="btn" onClick={()=>fileTo(item,item.suggestion!.slice(7))}>Accept {suggestedCourse}</button>}
                {item.paper&&item.needsReview&&<button className="btn plain" onClick={()=>{setEdit('');setDescribeId(item.id);}}>Describe sheet</button>}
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
