import {useEffect,useMemo,useRef,useState} from 'react';
import {capture,clean,membership,organize,stages} from '../kernel/organizer.ts';
import type {Op} from '../kernel/log.ts';
import {commit,useStore} from './store.ts';
import {retrieve} from '../kernel/retrieve.ts';
import {OrganizerActions} from './OrganizerActions.tsx';
import './organizer.css';

const local=(ts:number|null)=>{
  if(ts===null)return '';
  const d=new Date(ts);return new Date(ts-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
};
const when=new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const hints:Record<string,string>={Inbox:'Capture something above, or move an item here for review.',Today:'Nothing due today or overdue.',Next:'Choose Next for work you can start, even without a deadline.',Waiting:'Choose Waiting for things that depend on someone else.',Reference:'Keep useful material here without making it a task.',Done:'Completed items will appear here.'};
export function Organizer({close,open,board,school,setupSchool}:{school:boolean;setupSchool():void;close:()=>void;open:(id:string)=>void;board:(id:string)=>void}){
  const {state}=useStore();
  const [clock,tick]=useState(Date.now);
  useEffect(()=>{
    const refresh=()=>tick(Date.now());const timer=setInterval(refresh,30000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[]);
  const {groups,projects}=useMemo(()=>organize(state,clock),[state,clock]);
  const [view,choose]=useState(school?'School':'All items'),[query,search]=useState('');
  const input=useRef<HTMLInputElement>(null);
  const [selecting,selectMode]=useState(false);
  const [selected,select]=useState<string[]>([]),[editing,edit]=useState('');
  const [limit,more]=useState(60);
  const [history,remember]=useState<{message:string;batch:string}[]>([]);
  const notice=history.at(-1);
  const [help,toggleHelp]=useState(false);
  const all=groups.get('All items')!;
  const item=editing?all.find(i=>i.id===editing):undefined;
  const schoolItems=useMemo(()=>all.filter(i=>/^(gmail|classroom):/.test(i.id)),[all]);
  const current=view==='School'||groups.has(view)?view:'All items';
  const searching=!!query.trim();
  const project=current.startsWith('Project ')?current.slice(8):'';
  const destination=project||'Inbox';
  const saved=[...state.fields.get('app')??[]].filter(([k,v])=>k.startsWith('savedSearch:')&&v);
  const queryKey='savedSearch:'+clean(query).toLowerCase();
  const pinned=!!state.fields.get('app')?.get(queryKey);
  const rows=useMemo(()=>searching?retrieve(all,query,clock):current==='School'?schoolItems:groups.get(current)!,[all,query,clock,groups,current,searching,schoolItems]);
  const picked=useMemo(()=>{if(!selected.length)return [];const set=new Set(selected);return rows.filter(i=>set.has(i.id));},[selected,rows]);
  const reset=()=>{edit('');select([]);selectMode(false);toggleHelp(false);more(60);};
  const visit=(name:string)=>{
    reset();choose(name);search('');
    if(name.startsWith('Project '))input.current?.focus({preventScroll:true});
  };
  const save=(ops:Op[],message:string)=>{
    if(!ops.length)return;
    const batch='organize:'+crypto.randomUUID();commit('user',ops,batch);remember(h=>[...h.slice(-19),{message,batch}]);tick(Date.now());
  };
  const set=(node:string,field:string,value:string,message:string)=>save([{op:'set',node,field,value}],message);
  const add=()=>{
    const id='note:'+crypto.randomUUID();
    const ops=capture(id,query,Date.now());
    if(!ops.length)return;
    if(project)ops.push(...membership([id],project));
    save(ops,project?`Added to ${project} and Inbox.`:'Saved in Inbox.');
    visit(project?current:'Inbox');input.current?.focus();
  };
  const addProject=(ids:string[])=><form className="org-line" onSubmit={e=>{
    e.preventDefault();const form=e.currentTarget;
    const name=clean(String(new FormData(form).get('project')??''));if(!name)return;
    save(membership(ids,projects.get(name.toLowerCase())??name),`Added ${ids.length} to ${name}.`);form.reset();select([]);selectMode(false);
  }}><input className="field" name="project" list="project-names" aria-label="Project name" placeholder="New or existing project" required maxLength={80}/><button className="btn">Add to project</button></form>;
  return <div className="sheet org-sheet" onClick={close} onKeyDown={e=>{
    e.stopPropagation();if(e.key==='Escape'){if(item||selecting||help)reset();else if(query)search('');else close();}
  }}><section className="organizer" role="dialog" aria-modal="true" aria-label="Organizer" onClick={e=>e.stopPropagation()}>
    <header><h2>Organize</h2><span className="label">{all.length} items</span><button className="btn" onClick={close}>Close</button></header>
    <nav aria-label="Work lists">
      {[...groups].filter(([name,items])=>items.length||['All items','Inbox','Today',current].includes(name)).map(([name,items])=><button key={name} className={name.startsWith('Project ')?'org-context':''} aria-label={name} aria-pressed={!searching&&current===name} onClick={()=>visit(name)}>
        <span>{name.startsWith('Project ')?'◇ '+name.slice(8):name}</span><small>{items.length}</small></button>)}
      <button aria-label="School" aria-pressed={!searching&&current==='School'} onClick={()=>visit('School')}><span>School</span><small>{schoolItems.length}</small></button>
      {saved.map(([key,q])=><button key={key} aria-label={'Saved search '+q} aria-pressed={key===queryKey} onClick={()=>{reset();search(q);}}><span>★ {q}</span></button>)}

    </nav>
    <main>
      {!item&&<>
        <div className="org-line org-search">
          <input ref={input} autoFocus={!school} className="field" maxLength={1000} type="search" aria-label="Search everything"
            placeholder="Find anything or type a new note…" value={query}
            onKeyDown={e=>{
              if(e.key!=='Enter'||e.nativeEvent.isComposing)return;
              e.preventDefault();
              if(e.metaKey||e.ctrlKey)add();
              else if(rows.length&&!selecting)document.querySelector<HTMLButtonElement>('.org-list .org-title')?.focus();
            }} onChange={e=>{reset();search(e.target.value);}}/>
          {searching&&<button className="btn go org-add" title={'Add to '+destination+' · ⌘/Ctrl Enter'} aria-label={'Add to '+destination} onClick={add}>+ {destination}</button>}
          <button className="btn plain" aria-label="Search tips" aria-expanded={help} onClick={()=>toggleHelp(!help)}>?</button>
        </div>
        {help&&<div className="org-tips">Typing searches all items. Choose + or press ⌘/Ctrl Enter to add a note. Use quotes for phrases and - to exclude a word.
          {['is:open before:tomorrow','is:waiting -is:overdue','type:file',...(projects.size?['project:'+JSON.stringify([...projects.values()][0])]:[])].map(q=><button key={q} onClick={()=>{reset();search(q);}}>{q}</button>)}
          <small>Dates use local time. Try after:today or before:2027-01-01.</small></div>}
      </>}
      {notice&&<div className="org-line org-notice" role="status"><span>{notice.message}</span><button className="btn plain" aria-label="Undo organization" onClick={()=>{commit('user',[{op:'revert',batch:notice.batch}]);remember(h=>h.slice(0,-1));reset();}}>Undo{history.length>1?' · '+history.length:''}</button></div>}
      {selecting&&<div className="org-bulk"><div className="org-line"><b>{picked.length} selected</b>
        {picked.length<rows.length&&<button className="btn plain" onClick={()=>select(rows.map(i=>i.id))}>Select all {rows.length}</button>}
        <button className="btn plain" onClick={reset}>Cancel</button></div>
        {picked.length>0&&<>{addProject(picked.map(i=>i.id))}
        <OrganizerActions items={picked} apply={(ops,message)=>{save(ops,message);reset();}}/></>}
      </div>}
      {item?<div className="org-edit" key={item.id}>
        <div className="org-line"><h3>{item.title}</h3><button className="btn" aria-label="Close editor" onClick={()=>edit('')}>Back</button></div>
        {item.kind==='note'&&<form className="org-line" onSubmit={e=>{
          e.preventDefault();const value=clean(String(new FormData(e.currentTarget).get('title')??''));
          if(value)set(item.id,'title',value,'Note updated.');
        }}><input className="field" aria-label="Note title" maxLength={1000} required name="title" key={item.title} defaultValue={item.title}/><button className="btn">Rename</button></form>}
        <label>List<select aria-label="Workflow" className="field" value={item.stage} onChange={e=>set(item.id,'workflow',e.target.value,'Workflow updated.')}>
          {stages.map(s=><option key={s}>{s}</option>)}</select></label>
        <h4>Projects</h4>
        {item.names.map(n=><button key={n} className="btn org-project" aria-label={'Remove from '+n} onClick={()=>save(membership([item.id],n,true),'Removed from '+n+'.')}>{n} ×</button>)}
        {addProject([item.id])}
        <h4>Due date</h4>
        <form className="org-line" onSubmit={e=>{e.preventDefault();const d=Date.parse(String(new FormData(e.currentTarget).get('due')));if(Number.isFinite(d))save([{op:'set',node:item.id,field:'due',value:String(d)},{op:'set',node:item.id,field:'dismissed',value:''}],'Date saved.');}}>
          <input className="field" key={item.due} aria-label="Due date" type="datetime-local" required name="due" defaultValue={local(item.due)}/><button className="btn" aria-label="Save date">Save date</button>
        </form>
        {item.due!==null&&!state.nodes.get(item.id)?.meta.due&&<button className="btn plain" onClick={()=>set(item.id,'due','none','Date cleared.')}>Clear date</button>}
        <div className="org-line"><button className="btn" onClick={()=>open(item.id)}>Open original</button><button className="btn" onClick={()=>board(item.id)}>Show on board</button></div>
      </div>:<div className="org-list" key={current+query}>
        <div className="org-line org-heading">
          <h3>{searching?'Results':project||current} <small>{rows.length}</small></h3>
          {searching&&!selecting&&<button className="btn plain" aria-label={pinned?"Unsave search":"Save search"} onClick={()=>set('app',queryKey,pinned?'':clean(query),pinned?'Search removed.':'Live search saved.')}>{pinned?'Unsave':'Save search'}</button>}
          {!selecting&&rows.length>0&&<button className="btn plain" onClick={()=>selectMode(true)} aria-label="Select items">Select</button>}
        </div>
        {current==='School'&&!searching&&<div className="org-tips">
          <p>{rows.length?'Choose a title to set its list to Next or give it a due date. Open reads the original.':'No Gmail or Classroom items here yet. Check your connection or wait for the next delivery.'}</p>
          <button onClick={setupSchool}>Check school connection</button>
        </div>}
        {!rows.length&&(current!=='School'||searching)&&<p className="org-empty">{searching?'No matches. Use + to add this as a note.':hints[current]??'Type a thought above, then choose + Inbox. You can give it a project or date later.'}</p>}
        {rows.slice(0,limit).map(i=>{
          const checked=selected.includes(i.id);
          const toggle=()=>select(checked?selected.filter(k=>k!==i.id):[...selected,i.id]);
          return <article className="org-item" key={i.id} data-id={i.id}>
            {selecting?<input type="checkbox" aria-label={'Select '+i.title} checked={checked} onChange={toggle}/>:
              <button className="org-check" aria-label={(i.done?'Reopen ':'Complete ')+i.title} title={i.done?'Reopen':'Mark done'}
                onClick={()=>set(i.id,'done',i.done?'':'1',i.done?'Reopened.':'Completed.')}><span>{i.done?'✓':''}</span></button>}
            <button className="org-title" aria-label={(selecting?'Toggle ':'Organize ')+i.title} onClick={()=>selecting?toggle():edit(i.id)}>
              <b>{i.title}</b>
              <small>{[i.kind!=='note'&&i.kind,i.done?'Done':i.stage!==current&&i.stage,...i.names.filter(n=>n!==project)].filter(Boolean).join(' · ')}</small>
              {i.due!==null&&<span className={i.today?'urgent':''}>{i.status} · {when.format(i.due)}</span>}
            </button>
            {!selecting&&i.kind!=='note'&&<button className="btn plain" aria-label={'Open '+i.title} onClick={()=>open(i.id)}>Open</button>}
          </article>;
        })}
        {rows.length>limit&&<button className="btn" onClick={()=>more(limit+60)}>Show more</button>}
      </div>}
    </main>
    <datalist id="project-names">{[...projects.values()].map(n=><option key={n}>{n}</option>)}</datalist>
  </section></div>;
}
