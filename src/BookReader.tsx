import { useEffect, useMemo, useRef, useState } from 'react';
import { useFlip } from './useFlip.ts';
import { indexBook, pdfBytes, saveBook } from './books.ts';
import { openPdf, scanPage, type Pdf } from './text.ts';
import { textPages, searchPages, type Book, type Hit } from './pages.ts';

export type Location = {id:string; title:string; page?:number; query?:string; text?:boolean};
export function PageHits({hits,open,text}:{hits:Hit[];text?:boolean;open:(h:Hit)=>void}) {
  return <div className="page-hits">{hits.map(h => <button type="button" key={h.id+':'+h.page} onClick={()=>open(h)}>
    <strong>{h.title} · {text?'':'PDF '}p. {h.page}</strong><span>{h.snippet}</span>
  </button>)}</div>;
}

export function BookReader({at,close}:{at:Location;close:()=>void}) {
  const {id,title} = at;
  const [doc,setDoc] = useState<Pdf | {textPages:string[];numPages:number}>();
  const [book,setBook] = useState<Book>();
  const [page,setPage] = useState(1);
  const [query,setQuery] = useState(at.query ?? '');
  const [zoom,setZoom] = useState(1);
  const [error,setError] = useState('');
  const [progress,setProgress] = useState('');
  const [scanning,setScanning] = useState(false);
  const stop = useRef(false);
  const paper = useRef<HTMLDivElement>(null);
  const [{width,height},setSize] = useState({width:0,height:0});
  const [facing,setFacing] = useState(true);
  const spread = facing && width >= 820 && zoom === 1 && (doc?.numPages ?? 0) > 2;
  const first = spread && page > 1 ? page - page % 2 : page;
  const end = spread && first > 1 && first < (doc?.numPages ?? 0) ? first+1 : first;
  const previous = useRef(1);
  const turn = (direction: -1 | 1) => {
    if (!doc || (direction===1 && end===doc.numPages) || (direction===-1 && first===1)) return;
    const target = direction === 1 ? end + 1 : first - (spread ? 2 : 1);
    setPage(Math.max(1,Math.min(doc.numPages,target)));
  };
  const swipe = useFlip(turn);
  useEffect(()=>{
    const key = (e:KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault(); e.stopPropagation(); turn(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  },[doc,first,end,spread]);
  const kind = at.text ? 'Text' : 'PDF';
  const last = (at.text ? 'mg.text.last:' : 'mg.pdf.last:')+id;
  const hits = useMemo(()=>book ? searchPages(book,id,title,query) : [],[book,id,title,query]);
  useEffect(()=>{
    let live = true, pdf:Pdf | undefined;
    const observer = new ResizeObserver(([entry])=>setSize({width:entry.contentRect.width,height:entry.contentRect.height}));
    observer.observe(paper.current!);
    const escape = (e:KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown',escape);
    void (async()=>{
      const start = at.page ?? Number(localStorage.getItem(last));
      const bytes = await pdfBytes(id);
      if (!live) return;
      if (at.text) {
        const pages = textPages(new TextDecoder().decode(bytes));
        setPage(Number.isInteger(start) && start >= 1 && start <= pages.length ? start : 1);
        setBook({pages,pending:[],labels:null});
        setDoc({textPages:pages,numPages:pages.length});
        return;
      }
      pdf = await openPdf(bytes);
      if (!live) { await pdf.loadingTask.destroy(); return; }
      setPage(Number.isInteger(start) && start >= 1 && start <= pdf.numPages ? start : 1);
      setDoc(pdf);
      const data = await indexBook(id,undefined,(i,n)=>{ if (live) setProgress(`Indexing ${i} / ${n}`); });
      if (live) { setBook(data); setProgress(''); }
    })().catch(()=>{ if (live) setError('Cannot read this file. Check that the original is on this device and unlocked.'); });
    return ()=>{ live=false; stop.current=true; observer.disconnect(); window.removeEventListener('keydown',escape); void pdf?.loadingTask.destroy(); };
  },[id]);
  useEffect(()=>{
    if (!doc || !width || !height) return;
    const host = paper.current!;
    let gone = false;
    const cancels: (()=>void)[] = [];
    setError('');
    const render = async (number:number) => {
      if ('textPages' in doc) {
        const leaf = document.createElement('article');
        leaf.textContent = doc.textPages[number-1];
        leaf.setAttribute('aria-label','Text page '+number);
        leaf.style.width = Math.max(1,Math.min(720,spread?(width-16)/2:width-12))+'px';
        leaf.style.minHeight = Math.max(1,height-12)+'px';
        leaf.style.fontSize = zoom===1?'18px':'24px';
        return leaf;
      }
      const p = await doc.getPage(number);
      if (gone) return;
      const base = p.getViewport({scale:1});
      const available = spread ? (width-16)/2 : width-12;
      const css = zoom === 1 ? Math.min(available, (height-16)*base.width/base.height) : Math.min(width,960)*zoom;
      const viewport = p.getViewport({scale:Math.min(Math.max(1,css)*devicePixelRatio/base.width,3500/Math.max(base.width,base.height))});
      const canvas = document.createElement('canvas');
      canvas.width=viewport.width; canvas.height=viewport.height; canvas.style.width=css+'px';
      canvas.setAttribute('aria-label','PDF page '+number);
      const task = p.render({canvas,viewport});
      cancels.push(()=>task.cancel());
      try { await task.promise; } finally { p.cleanup(); }
      return canvas;
    };
    // Replace both pages together; a slow turn cannot overwrite a newer request.
    void Promise.all((end === first ? [first] : [first,end]).map(render)).then(canvases=>{
      if (gone) return;
      const leaves = document.createElement('div');
      leaves.className = 'leaves' + (end > first ? ' pair' : '');
      for (const canvas of canvases) if (canvas) leaves.append(canvas);
      host.replaceChildren(leaves); host.scrollTo(0,0);
      if (canvases[0] && canvases.length === 2) leaves.style.setProperty('--fold',canvases[0].style.width);
      if (page !== previous.current) leaves.classList.add(page > previous.current ? 'flip-next' : 'flip-back');
      previous.current = page;
      try { localStorage.setItem(last,String(page)); } catch { /* a full bookmark store must not blank the book */ }
    }).catch(()=>{ if (!gone) { host.replaceChildren(); setError('Could not display this page. Try another page.'); } });
    return ()=>{gone=true; for (const cancel of cancels) cancel();};
  },[doc,page,first,end,spread,width,height,zoom]);
  const scan = async () => {
    if (!doc || !book || 'textPages' in doc) return;
    stop.current=false; setScanning(true);
    const data = {...book,pages:[...book.pages],pending:[...book.pending]};
    try {
      while (data.pending.length && !stop.current) {
        const i = data.pending[0];
        setProgress(`Reading page ${i} · ${data.pending.length} left`);
        const text = await scanPage(doc,i);
        if (text.length > data.pages[i-1].length) data.pages[i-1]=text;
        data.pending.shift();
        if (data.pending.length % 10 === 0) await saveBook(id,data);
      }
    } catch { setError('Reading stopped. You can resume from the remaining pages.'); }
    finally {
      await saveBook(id,data).catch(()=>setError('Could not save the page index. Check free space.'));
      setProgress('');setBook(data);setScanning(false);
    }
  };
  const label = book?.labels?.[page-1];
  return <div className="book-reader" role="dialog" aria-label={kind+" reader"} aria-modal="true">
    <header><strong>{title}</strong><button className="btn" onClick={close}>Close</button></header>
    {doc && <form onSubmit={e=>{e.preventDefault();const n=Number(new FormData(e.currentTarget).get('page')); if(Number.isInteger(n)&&n>=1&&n<=doc.numPages)setPage(n);}}>
      <button className="btn" type="button" disabled={first<=1} onClick={()=>turn(-1)}>Previous</button>
      <label>{kind} <input key={page} className="field" name="page" aria-label={kind+" page"} type="number" inputMode="numeric" required min={1} max={doc.numPages} defaultValue={page}/> / {doc.numPages}</label>
      <button className="btn" type="submit">Go</button>
      <button className="btn" type="button" disabled={end>=doc.numPages} onClick={()=>turn(1)}>Next</button>
      {width>=820 && doc.numPages>2 && <button className="btn" type="button" onClick={()=>{setZoom(1);setFacing(!spread);}}>{spread?'One page':'Two pages'}</button>}
      {label && label!==String(page) && <span>Printed {label}</span>}
      <button className="btn" type="button" onClick={()=>setZoom(zoom===1?1.6:1)}>{zoom===1?'Zoom in':'Fit'}</button>
    </form>}
    <header><input className="field" type="search" placeholder={"Find words in this "+kind.toLowerCase()} aria-label={"Find in "+kind} value={query} onChange={e=>setQuery(e.target.value)}/>
      {!!book?.pending.length && <button className="btn" onClick={()=>scanning ? stop.current=true : void scan()}>{scanning?'Pause':`Read ${book.pending.length} scanned pages`}</button>}
    </header>
    {(error || progress || !doc) && <div role="status">{error || progress || 'Opening file…'}</div>}
    {query.trim() && book && <>{hits.length ? <PageHits hits={hits} text={at.text} open={h=>{setPage(h.page);setQuery('');}}/> : <div>No matching indexed pages.</div>}</>}
    <div className={'book-paper'+(zoom===1 || at.text?' fitted':'')} ref={paper} {...(zoom===1 || at.text?swipe:{})}/>
    {doc && <div className="folio" aria-live="polite">{first===end?`Page ${page}`:`Pages ${first}–${end}`} of {doc.numPages}</div>}
  </div>;
}
