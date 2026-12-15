import {useState} from 'react';
import {membership,stages,type OrganizedItem} from '../kernel/organizer.ts';
import type {Op} from '../kernel/log.ts';

// Preview the scope before applying. Each operation is one reversible batch.
export function OrganizerActions({items,apply}:{items:OrganizedItem[];apply:(ops:Op[],message:string)=>void}){
  const [action,choose]=useState('');
  const shared=items[0]?.names.filter(name=>items.every(i=>i.names.includes(name)))??[];
  const targets=items.filter(i=>action==='done'?!i.done:action==='reopen'?i.done:true);
  return <form className="org-line org-actions" onSubmit={e=>{
    e.preventDefault();
    if(!action||!targets.length)return;
    const ids=targets.map(i=>i.id);
    const ops:Op[]=[];
    const write=(field:string,value:string)=>{for(const node of ids)ops.push({op:'set',node,field,value});};
    let description='';
    if(action==='date'){
      const due=Date.parse(String(new FormData(e.currentTarget).get('due')));
      if(!Number.isFinite(due))return;
      write('due',String(due));write('dismissed','');description='Due '+new Date(due).toLocaleString();
    }else if(action==='done'||action==='reopen'){
      write('done',action==='done'?'1':'');description=action==='done'?'Completed':'Reopened';
    }else if(action.startsWith('remove:')){
      const name=action.slice(7);if(!shared.includes(name))return;
      ops.push(...membership(ids,name,true));description='Removed from '+name;
    }else if(stages.some(stage=>stage===action)){
      write('workflow',action);description='Workflow: '+action;
    }
    if(ops.length)apply(ops,`${description} · ${ids.length} selected`);
  }}>
    <select className="field" aria-label="Bulk action" value={action} onChange={e=>choose(e.target.value)}>
      <option value="">More actions…</option>
      {stages.map(s=><option value={s} key={s}>Workflow → {s}</option>)}
      <option value="done">Mark done</option><option value="reopen">Reopen</option>
      <option value="date">Set due date</option>
      {shared.map(n=><option key={n} value={'remove:'+n}>Remove from {n}</option>)}
    </select>
    {action==='date'&&<input required type="datetime-local" className="field" name="due" aria-label="Bulk due date"/>}
    <button className="btn" aria-label="Apply bulk action" disabled={!action||!targets.length}>Apply · {targets.length}</button>
  </form>;
}
