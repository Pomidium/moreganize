import {useEffect,useState} from 'react';
import {dailyLimit,usedToday} from './limits.ts';
import type {Settings} from './providers.ts';

export function AIUsage({s,up}:{s:Settings;up:(patch:Partial<Settings>)=>void}){
  const [used,setUsed]=useState<number>();
  useEffect(()=>{
    const read=()=>void usedToday().then(setUsed,()=>setUsed(undefined));
    read();const t=setInterval(read,3000);return ()=>clearInterval(t);
  },[]);
  return <section className="safekeeping">
    <h3>AI usage & privacy</h3>
    <label>Daily request limit on this browser<input className="field" type="number" min={0} max={10000} aria-label="Daily AI request limit" value={dailyLimit(s)} onChange={e=>up({dailyCalls:Math.max(0,Math.min(10000,Math.floor(Number(e.target.value))))})}/></label>
    <p className="hint">{used??'—'} of {dailyLimit(s)} requests used today. Zero blocks model calls. Resets at local midnight. One Ask may use several calls, including checks. Failed attempts count. Set a dollar cap with your provider.</p>
    <label className="row"><input type="checkbox" checked={!!s.autoFileAI} onChange={e=>up({autoFileAI:e.target.checked})}/> AI filing & reminder suggestions on import</label>
    <p className="hint">Allows text from new files and supported school imports, tags and examples to go to your AI provider. Papers are filed locally first. AI can suggest a missing class in the background.</p>
    <label className="row"><input type="checkbox" checked={!!s.recallAI} onChange={e=>up({recallAI:e.target.checked})}/> Ask AI when paper search is uncertain</label>
    <p className="hint">Clear matches stay local. Your provider can compare up to eight previews (text, notes, class, dates and board context) or suggest keywords for an empty search. No images. You choose what opens.</p>
    <label className="row"><input type="checkbox" checked={!!s.scanAI} onChange={e=>up({scanAI:e.target.checked})}/> Send hard-to-read scans to AI</label>
    <p className="hint">Allows a page image when local text recognition struggles. Ask can send your request, recent conversation, tags and retrieved content. Handwriting uses your provider when requested or enabled per notebook.</p>
  </section>;
}
export function StorageHealth(){
  const [note,setNote]=useState(''),[protectedStorage,protect]=useState(false),[size,setSize]=useState('');
  const storage=navigator.storage;
  useEffect(()=>{
    void storage?.persisted?.().then(protect).catch(()=>{});
    void storage?.estimate?.().then(({usage,quota})=>{
      if(usage!==undefined&&quota)setSize(`${Math.ceil(usage/1048576)} MB used of about ${Math.ceil(quota/1048576)} MB available to this site.${usage>quota*0.8?' Low space. Export a backup now.':''}`);
    }).catch(()=>{});
  },[storage]);
  const request=async()=>{
    const granted=await storage.persist().catch(()=>false);protect(granted);
    setNote(granted?'':'The browser did not grant persistent storage. Keep a separate backup.');
  };
  return <section className="safekeeping"><h3>Device storage</h3>
    <p>{protectedStorage?'Persistent storage granted':typeof storage?.persist==="function"?'The browser may clear local data under storage pressure.':'This browser does not offer storage protection.'}</p>
    {size&&<p className="hint">{size}</p>}
    {!protectedStorage&&typeof storage?.persist==="function"&&<button type="button" className="btn protect-storage" onClick={request}>Request persistent storage</button>}
    {note&&<p>{note}</p>}
    <p className="hint">Clearing website data can remove your board even with protection. Keep an encrypted .mgz export from Account on a separate device.</p>
  </section>;
}
