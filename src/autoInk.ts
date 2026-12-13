// Consent belongs to this notebook, provider and browser, never to a synced
// board. Only local edits enqueue a page. The queue survives page turns.
import {useSyncExternalStore} from 'react';
import {exportToBlob} from '@excalidraw/excalidraw';
import {keySig} from './setup.ts';
import {commit,now,settings} from './store.ts';
import {readWriting} from './world.ts';
import {boardTitle} from './agent.ts';
import type {Op} from '../kernel/log.ts';

const key=(nb:string)=>'mg.indexWriting.'+nb;
const signature=()=>{
  const s=settings();return s.key&&s.model?JSON.stringify([keySig(s),s.fastModel]):'';
};
export const autoEnabled=(nb:string)=>{
  const saved=nb&&localStorage.getItem(key(nb));return !!saved&&saved===signature();
};
const pages=new Map<string,{nb:string;timer:number}>();
const messages=new Map<string,string>();
const listeners=new Set<()=>void>();
function say(nb:string,text:string){messages.set(nb,text);for(const fn of listeners)fn();}
export function useWritingStatus(nb:string){
  return useSyncExternalStore(fn=>{listeners.add(fn);return ()=>listeners.delete(fn);},()=>messages.get(nb)||'');
}
export function enableAuto(nb:string,on:boolean){
  if(on&&signature())localStorage.setItem(key(nb),signature());
  else localStorage.removeItem(key(nb));
  for(const [page,job] of pages)if(job.nb===nb){clearTimeout(job.timer);pages.delete(page);}
  say(nb,on?'Ready for your next edit.':'Automatic transcription off.');
}
const writing=(page:string)=>[...now().state.fields.get(page)??[]].filter(([k,v])=>k.startsWith('ink:')&&v);
let queue=Promise.resolve();
// A pen can be down while the canvas has not yet flushed the next stroke.
// Invalidate at contact, not 450 ms later when the stored fields change.
export function writingStarted(page:string){
  const job=pages.get(page);if(!job)return;
  clearTimeout(job.timer);pages.delete(page);
}
export function editedPage(nb:string,page:string){
  if(!autoEnabled(nb))return;
  clearTimeout(pages.get(page)?.timer);
  const job={nb,timer:0};pages.set(page,job);
  const current=()=>pages.get(page)===job&&autoEnabled(nb)&&now().state.nodes.get(page)?.meta.notebook===nb;
  const run=async()=>{
    if(!current())return;
    const rows=writing(page);
    const strokes=rows.map(([,value])=>JSON.parse(value)).filter(e=>e.type==='freedraw'&&!e.isDeleted&&!e.customData?.node);
    const id='auto-writing:'+page;
    const batch='auto-ink:'+crypto.randomUUID();
    const previous=now().state.fields.get(id)?.get('autoBatch');
    const ops:Op[]=[];
    // Retire only our own previous transcript, not a manually indexed selection.
    if(previous?.startsWith('auto-ink:')&&[...now().log.values()].some(e=>e.batch===previous&&e.op==='add'&&e.node.id===id))ops.push({op:'revert',batch:previous});
    if(!strokes.length){if(ops.length)commit('agent',ops,batch);say(nb,'No handwriting on this page.');return;}
    const same=()=>current()&&writing(page).length===rows.length&&rows.every(([k,v])=>now().state.fields.get(page)?.get(k)===v);
    if(!navigator.onLine)throw Error();
    const blob=await exportToBlob({elements:strokes,files:{},mimeType:'image/png',maxWidthOrHeight:2048,exportPadding:24,appState:{exportBackground:true,viewBackgroundColor:'#ffffff',exportWithDarkMode:false}});
    const bytes=new Uint8Array(await blob.arrayBuffer());
    let bin='';for(let i=0;i<bytes.length;i+=32768)bin+=String.fromCharCode(...bytes.subarray(i,i+32768));
    if(!same())return;
    say(nb,'Reading handwriting…');
    const text=await readWriting(btoa(bin),true);
    if(!same())return;
    if(!text){if(ops.length)commit('agent',ops,batch);say(nb,'No readable words. Try Index handwriting.');return;}
    const s=now().state,location=boardTitle(s,page)+' · Page '+s.nodes.get(page)!.meta.page;
    ops.push({op:'add',node:{id,kind:'handwriting',title:text.slice(0,65),text,meta:{location,transcription:'Automatic · check against the original'}}},
      {op:'set',node:id,field:'inkSource',value:JSON.stringify([page,strokes.map(e=>e.id)])},
      {op:'set',node:id,field:'autoBatch',value:batch},
      {op:'set',node:id,field:'added',value:String(Date.now())});
    commit('agent',ops,batch);say(nb,'Indexed '+location+'.');
  };
  say(nb,'Waiting for a pause in writing…');
  job.timer=window.setTimeout(()=>{
    queue=queue.then(run).catch(()=>{if(current())say(nb,'Could not update the index. Check your connection or AI key, then edit again.');}).finally(()=>{if(pages.get(page)===job)pages.delete(page);});
  },15000);
}
