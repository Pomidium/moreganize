import { useEffect, useRef } from 'react';
import { exportToCanvas } from '@excalidraw/excalidraw';
import type { State } from '../kernel/log.ts';
import { titleOf } from '../kernel/find.ts';
import { nextSheet, pagesOf, paperOf } from './agent.ts';
import { commit } from './store.ts';

// This sits on the grouped card. Its spine and title let the board handle drag,
// resize and selection; the little paper and the page controls belong to the book.
export function NotebookCover({state,id,open}:{state:State;id:string;open:(id:string)=>void}) {
  const pages = pagesOf(state,id);
  const index = Math.max(0,pages.indexOf(state.fields.get(id)?.get('at') ?? ''));
  const page = pages[index];
  const title = titleOf(state,state.nodes.get(id)!);
  const thumb = useRef<HTMLSpanElement>(null);
  const turn = (i:number) => {
    if (i<0) return;
    const made = pages[i] ? undefined : nextSheet(state,id);
    commit('user',[
      ...(made ? [{op:'add' as const,node:made}] : []),
      {op:'set',node:id,field:'at',value:pages[i] ?? made!.id},
    ]);
  };
  // Depend on the ink itself, not every board edit. A late preview must never
  // replace the page the reader subsequently turned to.
  const ink = [...state.fields.get(page) ?? []].filter(([k,v])=>k.startsWith('ink:') && v).map(([,v])=>v).join(',');
  useEffect(()=>{
    const host = thumb.current!;
    host.replaceChildren();
    if (!ink) return;
    let live = true;
    void (async()=>{
      const elements = JSON.parse('['+ink+']').filter((e:{type:string})=>e.type!=='image');
      if (!elements.length) return;
      const canvas = await exportToCanvas({elements, files:{}, maxWidthOrHeight:180, exportPadding:8, appState:{exportBackground:false}});
      if (live) host.replaceChildren(canvas);
    })().catch(()=>{}); // opening the full page still works if a preview cannot be rendered
    return ()=>{live=false;};
  },[ink]);
  return <div className="notebook-cover" data-cover={'c:'+id}>
    <button className="cover-page" aria-label={'Open notebook '+title} onClick={()=>open(id)}>
      <span className={'dots paper-'+paperOf(state,id)} ref={thumb}/>
    </button>
    <div className="cover-title"><small>NOTEBOOK</small>{title}</div>
    <div className="cover-turns">
      <button disabled={!index} onClick={()=>turn(index-1)} aria-label={'Previous page of '+title}>‹</button>
      <button onClick={()=>open(id)} aria-label={'Write in '+title}>{index+1} / {pages.length || 1}</button>
      <button title={index+1>=pages.length?"Turn to a fresh page":"Next page"} onClick={()=>turn(index+1)} aria-label={'Next page of '+title}>›</button>
    </div>
  </div>;
}
