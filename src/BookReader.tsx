import {PaperNote} from './PaperNote.tsx';
import {packetFor} from '../kernel/packets.ts';
import {packetPDF} from './packetPDF.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { titleOf } from '../kernel/find.ts';
import { commit, getBlob, now, useStore } from './store.ts';
import { FileInk, type Pen, type Edit } from './FileInk.tsx';
import { markedPdf } from './markup.ts';
import { useFlip } from './useFlip.ts';
import { indexBook, pdfBytes, saveBook } from './books.ts';
import { openPdf, scanPage, type Pdf } from './text.ts';
import { isBook, isTextBook, isImageFile, textPages, searchPages, type Book, type Hit } from './pages.ts';

export type Location = {id:string; title:string; page?:number; query?:string};
export function PageHits({hits,open,text}:{hits:Hit[];text?:boolean;open:(h:Hit)=>void}) {
  return <div className="page-hits">{hits.map(h => <button type="button" key={h.id+':'+h.page} onClick={()=>open(h)}>
    {h.preview&&<img className="visual-thumb" src={h.preview} alt=""/>}
    <strong>{h.title} · {h.image?'Image':`${text?'':'PDF '}p. ${h.page}`}</strong><span>{h.snippet}</span>
  </button>)}</div>;
}

type ReaderProps = {at:Location; close:()=>void; switchFile:(next:Location)=>void};
const colors = [['Ink','#172135'],['Blue','#1554cf'],['Red','#c02545'],['Green','#00755c']];
export function BookReader(props:ReaderProps) {
  // Keep the selected pen and undo history when changing files, never the page canvas.
  const [pen,setPen] = useState<Pen>({mode:'pen',color:colors[1][1],size:3});
  const [history,setHistory] = useState<Edit[]>([]);
  const [other,setOther] = useState<Location>();
  const switchFile = (next:Location) => {
    setOther({id:props.at.id,title:props.at.title});
    props.switchFile(next);
  };
  return <Reader key={props.at.id} {...props} switchFile={switchFile} other={other} pen={pen} setPen={setPen} history={history} setHistory={setHistory}/>;
}
function Reader({at,close,switchFile,other,pen,setPen,history,setHistory}:ReaderProps & {
  other?:Location; pen:Pen; setPen:(pen:Pen)=>void; history:Edit[]; setHistory:React.Dispatch<React.SetStateAction<Edit[]>>;
}) {
  const {id,title} = at;
  const {state} = useStore();
  const files = useMemo(()=>[...state.nodes.values()].filter(n=>isBook(n)||isTextBook(n)||isImageFile(n)),[state.nodes]);
  const current = state.nodes.get(id);
  const packet=packetFor(state,id),position=packet.indexOf(id);
  const goSheet=(offset:number)=>{
    const n=state.nodes.get(packet[position+offset]);
    if(n)switchFile({id:n.id,title:titleOf(state,n)});
  };
  const text = !!current && isTextBook(current), image = !!current && isImageFile(current);
  const [layers,setLayers] = useState<{host:HTMLDivElement;number:number}[]>([]);
  // Both leaves share a pen epoch. Reject a finger that was down during a
  // stroke, without imposing a waiting period on the next deliberate swipe.
  const hand = useRef(0);
  const [exporting,setExporting] = useState(false);
  const [doc,setDoc] = useState<Pdf | {textPages:string[];numPages:number} | {picture:HTMLImageElement;numPages:1}>();
  const [book,setBook] = useState<Book>();
  const [page,setPage] = useState(1);
  const [note,setNote]=useState(0);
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
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault(); e.stopPropagation(); turn(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  },[doc,first,end,spread]);
  const kind = text ? 'Text' : image ? 'Image' : 'PDF';
  const last = (text ? 'mg.text.last:' : 'mg.pdf.last:')+id;
  const hits = useMemo(()=>book ? searchPages(book,id,title,query) : [],[book,id,title,query]);
  useEffect(()=>{
    let live = true, pdf:Pdf | undefined, url='';
    const observer = new ResizeObserver(([entry])=>setSize({width:entry.contentRect.width,height:entry.contentRect.height}));
    observer.observe(paper.current!);
    const escape = (e:KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown',escape);
    void (async()=>{
      const start = at.page ?? Number(localStorage.getItem(last));
      if (image) {
        const blob=await getBlob(id);
        if (!live) return;
        if (!(blob instanceof Blob)) throw Error('Missing original');
        const picture=new Image();
        url=URL.createObjectURL(blob); picture.src=url; picture.alt=title;
        await picture.decode();
        if (live) setDoc({picture,numPages:1});
        return;
      }
      const bytes = await pdfBytes(id);
      if (!live) return;
      if (text) {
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
    return ()=>{ live=false; if (url) URL.revokeObjectURL(url); stop.current=true; observer.disconnect(); window.removeEventListener('keydown',escape); void pdf?.loadingTask.destroy(); };
  },[id]);
  useEffect(()=>{
    if (!doc || !width || !height) return;
    const host = paper.current!;
    let gone = false;
    const cancels: (()=>void)[] = [];
    setError('');
    const render = async (number:number) => {
      if ('picture' in doc) {
        const img=doc.picture.cloneNode() as HTMLImageElement;
        const ratio=doc.picture.naturalWidth/doc.picture.naturalHeight;
        img.style.width=(zoom===1 ? Math.min(width-12,(height-16)*ratio) : Math.min(width,960)*zoom)+'px';
        img.style.aspectRatio=String(ratio);
        return img;
      }
      if ('textPages' in doc) {
        const leaf = document.createElement('article');
        leaf.textContent = doc.textPages[number-1];
        leaf.setAttribute('aria-label','Text page '+number);
        // A fixed typesetting width keeps the same words under each stroke on rotation.
        const css = Math.max(1,Math.min(720,spread?(width-16)/2:width-12))*zoom;
        leaf.style.width = '600px'; leaf.style.minHeight='800px';
        leaf.style.padding='40px'; leaf.style.fontSize='18px'; leaf.style.zoom=String(css/600);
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
      const mounted:{host:HTMLDivElement;number:number}[]=[];
      for (const [i,canvas] of canvases.entries()) if (canvas) {
        const host=document.createElement('div'); host.className='file-leaf';
        host.append(canvas); leaves.append(host);
        mounted.push({host,number:first+i});
      }
      setLayers(mounted);
      host.replaceChildren(leaves); host.scrollTo(0,0);
      if (mounted.length===2) leaves.style.setProperty('--fold',mounted[0].host.offsetWidth+'px');
      if (first !== previous.current) leaves.classList.add(first > previous.current ? 'flip-next' : 'flip-back');
      previous.current = first;
    }).catch(()=>{ if (!gone) { host.replaceChildren(); setLayers([]); setError('Could not display this page. Try another page.'); } });
    return ()=>{gone=true; for (const cancel of cancels) cancel();};
  },[doc,first,end,spread,width,height,zoom]);
  useEffect(()=>{
    if (!layers.some(layer=>layer.number===page)) return;
    try { localStorage.setItem(last,String(page)); } catch { /* still allow reading */ }
  },[layers,page,last]);
  const scan = async () => {
    if (!doc || !book || !('getPage' in doc)) return;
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
  const lastEdit = history.findLast(edit=>edit.id===id && edit.page>=first && edit.page<=end);
  const undo = () => {
    if (!lastEdit) return;
    commit('user',[{op:'revert',batch:lastEdit.batch}]);
    setHistory(old=>old.filter(e=>e!==lastEdit));
  };
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if ((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==='z') {
        e.preventDefault(); e.stopPropagation(); if (!e.shiftKey) undo();
      }
    };
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  },[lastEdit]);
  const hasMarks = [...state.fields.get(id)??[]].some(([k,v])=>v && k.startsWith('markup:'));
  const download = async () => {
    setExporting(true);
    try {
      const copy=packet.length>1?await packetPDF(state,packet,getBlob):await markedPdf(await pdfBytes(id),now().state.fields.get(id) ?? new Map());
      const link=document.createElement('a');link.href=URL.createObjectURL(copy);
      link.download=title.replace(/\.pdf$/i,'')+(packet.length>1?' - packet.pdf':' - marked.pdf');link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    } catch {setError('Could not make a marked PDF. Your annotations are still in Moreganize.');}
    finally {setExporting(false);}
  };
  const label = book?.labels?.[page-1];
  return <div className="book-reader" role="dialog" aria-label={kind+" reader"} aria-modal="true">
    <div className="reader-tools">
    <header className="file-switch">
      <select className="field" aria-label="Switch file" value={id} onChange={e=>{
        const file=state.nodes.get(e.target.value); if (file) switchFile({id:file.id,title:titleOf(state,file)});
      }}>{files.map(n=><option key={n.id} value={n.id}>{titleOf(state,n)}</option>)}</select>
      <button className="btn" onClick={close}>Close</button>
      {other && state.nodes.has(other.id) && <button className="btn previous-file" title={'Back to '+other.title} aria-label={'Back to '+other.title} onClick={()=>switchFile(other)}>⇄ <span>{other.title}</span></button>}
    </header>
    <div className="ink-tools" role="toolbar" aria-label="File annotation">
      {colors.map(([label,color])=><button key={color} className="btn swatch" aria-label={label+' pen'} title={label+' pen'} aria-pressed={pen.mode==='pen' && pen.color===color} onClick={()=>setPen({...pen,color,mode:'pen'})}><i style={{background:color}}/></button>)}
      <select className="btn" aria-label="Pen width" value={pen.size} onChange={e=>setPen({...pen,mode:'pen',size:Number(e.target.value)})}>
        <option value="1.8">Fine</option><option value="3">Medium</option><option value="5.5">Bold</option>
      </select>
      <button className="btn" aria-pressed={pen.mode==='erase'} onClick={()=>setPen({...pen,mode:pen.mode==='erase'?'pen':'erase'})}>Eraser</button>
      <button className="btn" disabled={!lastEdit} onClick={undo}>Undo</button>
      <button className="btn" title="Read without writing" aria-pressed={pen.mode==='read'} onClick={()=>setPen({...pen,mode:pen.mode==='read'?'pen':'read'})}>Read</button>
      {!text&&<button className="btn" aria-label="Searchable note" onClick={()=>setNote(page)}>{state.fields.get(id)?.get('paperNote:'+page)?'Edit note':'Searchable note'}</button>}
      {!text && !image && <button className="btn" disabled={!hasMarks||exporting} onClick={()=>void download()}>{exporting?'Preparing…':'Marked PDF ↓'}</button>}
    </div>
    </div>
    <div className="reader-nav">
    {doc && <form onSubmit={e=>{e.preventDefault();const n=Number(new FormData(e.currentTarget).get('page')); if(Number.isInteger(n)&&n>=1&&n<=doc.numPages)setPage(n);}}>
      {packet.length>1&&<>
        <button type="button" className="btn" aria-label="Previous packet sheet" disabled={position===0} onClick={()=>goSheet(-1)}>‹</button>
        <span>Packet · {position+1} / {packet.length}</span>
        <button type="button" className="btn" aria-label="Next packet sheet" disabled={position===packet.length-1} onClick={()=>goSheet(1)}>›</button>
        <button type="button" className="btn packet-export" disabled={exporting} onClick={()=>void download()}>{exporting?'Preparing…':'Packet PDF ↓'}</button>
      </>}
      {!image && <>
      <button className="btn" type="button" disabled={first<=1} onClick={()=>turn(-1)}>Previous</button>
      <label>{kind} <input key={page} className="field" name="page" aria-label={kind+" page"} type="number" inputMode="numeric" required min={1} max={doc.numPages} defaultValue={page}/> / {doc.numPages}</label>
      <button className="btn" type="submit">Go</button>
      <button className="btn" type="button" disabled={end>=doc.numPages} onClick={()=>turn(1)}>Next</button>
      {width>=820 && doc.numPages>2 && <button className="btn" type="button" onClick={()=>{setZoom(1);setFacing(!spread);}}>{spread?'One page':'Two pages'}</button>}
      </>}
      {label && label!==String(page) && <span>Printed {label}</span>}
      <button className="btn" type="button" onClick={()=>setZoom(zoom===1?1.6:1)}>{zoom===1?'Zoom in':'Fit'}</button>
    </form>}
    {!image && <header><input className="field" type="search" placeholder={"Find words in this "+kind.toLowerCase()} aria-label={"Find in "+kind} value={query} onChange={e=>setQuery(e.target.value)}/>
      {!!book?.pending.length && <button className="btn" onClick={()=>scanning ? stop.current=true : void scan()}>{scanning?'Pause':`Read ${book.pending.length} scanned pages`}</button>}
    </header>}
    </div>
    {(error || progress || !doc) && <div role="status">{error || progress || 'Opening file…'}</div>}
    {query.trim() && book && <>{hits.length ? <PageHits hits={hits} text={text} open={h=>{setPage(h.page);setQuery('');}}/> : <div>No matching indexed pages.</div>}</>}
    <div className={'book-paper'+(zoom===1?' fitted':'')} ref={paper} {...(zoom===1?swipe:{})}/>
    {layers.map(({host,number})=>createPortal(<FileInk id={id} page={number} pen={pen} hand={hand} turn={turn} canTurn={zoom===1}
      edited={edit=>{
        setHistory(old=>[...old.slice(-199),edit]);
        // Zoom and reopen on the side of the spread the Pencil actually touched.
        if (edit.page>=first && edit.page<=end) setPage(edit.page);
      }}/>,host,String(number)))}
    {!!note&&<PaperNote id={id} page={note} close={()=>setNote(0)}/>}
    {doc && <div className="folio" aria-live="polite">{first===end?`Page ${page}`:`Pages ${first}–${end}`} of {doc.numPages} · {pen.mode==="read"?"Read only":hasMarks?"Ink autosaves":"Pencil to write"}</div>}
  </div>;
}
