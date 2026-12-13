import { useEffect, useMemo, useRef, useState } from 'react';
import { indexBook, pdfBytes, saveBook } from './books.ts';
import { openPdf, scanPage, type Pdf } from './text.ts';
import { searchPages, type Book, type Hit } from './pages.ts';

export type Location = {id:string; title:string; page?:number; query?:string};
export function PageHits({hits,open}:{hits:Hit[];open:(h:Hit)=>void}) {
  return <div className="page-hits">{hits.map(h => <button type="button" key={h.id+':'+h.page} onClick={()=>open(h)}>
    <strong>{h.title} · PDF p. {h.page}</strong><span>{h.snippet}</span>
  </button>)}</div>;
}

export function BookReader({at,close}:{at:Location;close:()=>void}) {
  const {id,title} = at;
  const [doc,setDoc] = useState<Pdf>();
  const [book,setBook] = useState<Book>();
  const [page,setPage] = useState(1);
  const [query,setQuery] = useState(at.query ?? '');
  const [zoom,setZoom] = useState(1);
  const [error,setError] = useState('');
  const [progress,setProgress] = useState('');
  const [scanning,setScanning] = useState(false);
  const stop = useRef(false);
  const paper = useRef<HTMLDivElement>(null);
  const [width,setWidth] = useState(0);
  const last = 'mg.pdf.last:'+id;
  const hits = useMemo(()=>book ? searchPages(book,id,title,query) : [],[book,id,title,query]);
  useEffect(()=>{
    let live = true, pdf:Pdf | undefined;
    const observer = new ResizeObserver(([entry])=>setWidth(entry.contentRect.width));
    observer.observe(paper.current!);
    const escape = (e:KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown',escape);
    void (async()=>{
      pdf = await openPdf(await pdfBytes(id));
      if (!live) { await pdf.loadingTask.destroy(); return; }
      const start = at.page ?? Number(localStorage.getItem(last));
      setPage(Number.isInteger(start) && start >= 1 && start <= pdf.numPages ? start : 1);
      setDoc(pdf);
      const data = await indexBook(id,undefined,(i,n)=>{ if (live) setProgress(`Indexing ${i} / ${n}`); });
      if (live) { setBook(data); setProgress(''); }
    })().catch(()=>{ if (live) setError('Cannot read this PDF. Check that the original is on this device and unlocked.'); });
    return ()=>{ live=false; stop.current=true; observer.disconnect(); window.removeEventListener('keydown',escape); void pdf?.loadingTask.destroy(); };
  },[id]);
  useEffect(()=>{
    if (!doc || !width) return;
    const host = paper.current!;
    host.replaceChildren(); host.scrollTo(0,0);
    let gone = false, cancel = ()=>{};
    setError('');
    void (async()=>{
      const p = await doc.getPage(page);
      if (gone) return;
      const base = p.getViewport({scale:1});
      const css = Math.min(width,960)*zoom;
      const viewport = p.getViewport({scale:Math.min(css*devicePixelRatio/base.width,3500/Math.max(base.width,base.height))});
      const canvas = document.createElement('canvas');
      canvas.width=viewport.width; canvas.height=viewport.height; canvas.style.width=css+'px';
      canvas.setAttribute('aria-label','PDF page '+page);
      const task = p.render({canvas,viewport});
      cancel = ()=>task.cancel();
      await task.promise;
      if (!gone) { host.append(canvas); localStorage.setItem(last,String(page)); }
      p.cleanup();
    })().catch(()=>{if (!gone) setError('Could not display this page. Try another page.');});
    return ()=>{gone=true;cancel();};
  },[doc,page,width,zoom]);
  const scan = async () => {
    if (!doc || !book) return;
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
  return <div className="book-reader" role="dialog" aria-label="PDF reader" aria-modal="true">
    <header><strong>{title}</strong><button className="btn" onClick={close}>Close</button></header>
    {doc && <form onSubmit={e=>{e.preventDefault();setPage(Number(new FormData(e.currentTarget).get('page')));}}>
      <button className="btn" type="button" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button>
      <label>PDF <input key={page} className="field" name="page" aria-label="PDF page" type="number" inputMode="numeric" required min={1} max={doc.numPages} defaultValue={page}/> / {doc.numPages}</label>
      <button className="btn" type="submit">Go</button>
      <button className="btn" type="button" disabled={page>=doc.numPages} onClick={()=>setPage(page+1)}>Next</button>
      {label && label!==String(page) && <span>Printed {label}</span>}
      <button className="btn" type="button" onClick={()=>setZoom(zoom===1?1.6:1)}>{zoom===1?'Zoom in':'Fit'}</button>
    </form>}
    <header><input className="field" type="search" placeholder="Find words in this PDF" aria-label="Find in PDF" value={query} onChange={e=>setQuery(e.target.value)}/>
      {!!book?.pending.length && <button className="btn" onClick={()=>scanning ? stop.current=true : void scan()}>{scanning?'Pause':`Read ${book.pending.length} scanned pages`}</button>}
    </header>
    {(error || progress || !doc) && <div role="status">{error || progress || 'Opening PDF…'}</div>}
    {query.trim() && book && <>{hits.length ? <PageHits hits={hits} open={h=>{setPage(h.page);setQuery('');}}/> : <div>No matching indexed pages.</div>}</>}
    <div className="book-paper" ref={paper}/>
  </div>;
}
