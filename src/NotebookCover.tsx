import { useEffect, useRef } from 'react';
import { exportToCanvas } from '@excalidraw/excalidraw';
import type { State } from '../kernel/log.ts';
import { titleOf } from '../kernel/find.ts';
import { nextSheet, pagesOf, paperOf } from './agent.ts';
import { commit } from './store.ts';
import './folio.css';

const TONES = 8;
function coverTone(title: string): number {
  let h = 2166136261;
  const s = title.trim().toLowerCase();
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) % TONES;
}

// This sits on the grouped card. Its spine and title let the board handle drag,
// resize and selection; the little paper, inline open and page controls belong to the book.
export function NotebookCover({state,id,open,inline,pages:givenPages}:{
  state: State;
  id: string;
  open: (id:string) => void;
  inline: (id:string) => void;
  pages?: string[];
}) {
  const pages = givenPages ?? pagesOf(state,id);
  const index = Math.max(0,pages.indexOf(state.fields.get(id)?.get('at') ?? ''));
  const page = pages[index];
  const pageFields = page ? state.fields.get(page) : undefined;
  const node = state.nodes.get(id);
  const title = node ? titleOf(state,node) : '';
  const pageTitle = pageFields?.get('pageTitle')?.trim() ?? '';
  const bookmarked = pageFields?.get('bookmark') === '1';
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
  let ink = '';
  if (pageFields) {
    const parts: string[] = [];
    for (const [k, v] of pageFields) if (k.startsWith('ink:') && v) parts.push(v);
    ink = parts.join(',');
  }
  useEffect(()=>{
    const host = thumb.current;
    if (!host) return;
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

  return <div
    className="notebook-cover folio-cover"
    data-cover={'c:'+id}
    data-tone={String(coverTone(title))}
    data-bookmarked={bookmarked ? '1' : undefined}
  >
    {bookmarked && <span className="cover-ribbon" aria-hidden="true" title="Bookmarked page"/>}
    <button type="button" className="cover-page" aria-label={'Open notebook '+title} onClick={()=>open(id)}>
      <span className={'dots paper-'+paperOf(state,id)} ref={thumb}/>
    </button>
    <div className="cover-title" title={pageTitle ? `${title} — ${pageTitle}` : title}>
      <small className={pageTitle ? 'has-page-title' : undefined}>{pageTitle || 'NOTEBOOK'}</small>
      {title}
    </div>
    <button
      type="button"
      className="cover-inline"
      aria-label={'Open here: '+title}
      onClick={()=>inline(id)}
    >
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9.5 2.5h4v4M13.5 2.5 8 8M6.5 13.5h-4v-4M2.5 13.5 8 8"/>
      </svg>
      <span>Open here</span>
    </button>
    <div className="cover-turns">
      <button type="button" disabled={!index} onClick={()=>turn(index-1)} aria-label={'Previous page of '+title}>‹</button>
      <button type="button" onClick={()=>open(id)} aria-label={'Write in '+title}>{index+1} / {pages.length || 1}</button>
      <button type="button" title={index+1>=pages.length?"Turn to a fresh page":"Next page"} onClick={()=>turn(index+1)} aria-label={'Next page of '+title}>›</button>
    </div>
  </div>;
}
