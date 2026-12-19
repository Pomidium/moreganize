import {get,set} from 'idb-keyval';
import {inspectPage,visualScore,type Clue,type VisualQuery} from '../kernel/visual.ts';
import {aboutOf,titleOf,dateOf} from '../kernel/find.ts';
import type {State} from '../kernel/log.ts';
import {isBook,isImageFile,type Hit} from './pages.ts';
import {openPdf,type Pdf} from './text.ts';
import {cachedBook} from './books.ts';
import {getBlob} from './store.ts';

type Page={clues:Clue[];preview:string};
type Cache={count:number;pages:Record<number,Page>};
function analyze(canvas:HTMLCanvasElement):Page{
  const {width:w,height:h}=canvas;
  const clues=inspectPage(w,h,canvas.getContext('2d')!.getImageData(0,0,w,h).data);
  const mini=document.createElement('canvas');mini.width=Math.max(1,Math.round(w/3));mini.height=Math.max(1,Math.round(h/3));
  mini.getContext('2d')!.drawImage(canvas,0,0,mini.width,mini.height);
  const preview=mini.toDataURL('image/jpeg',0.72);mini.width=mini.height=0;
  return {clues,preview};
}
async function render(canvas:HTMLCanvasElement,doc:Pdf|ImageBitmap,i:number){
  if('getPage' in doc){
    const page=await doc.getPage(i);
    try{
      const base=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:480/Math.max(base.width,base.height)});
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      await page.render({canvas,viewport,background:'white'}).promise;
    }finally{page.cleanup();}
  }else{
    const scale=480/Math.max(doc.width,doc.height);
    canvas.width=Math.max(1,Math.round(doc.width*scale));canvas.height=Math.max(1,Math.round(doc.height*scale));
    const ctx=canvas.getContext('2d')!;ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(doc,0,0,canvas.width,canvas.height);
  }
  return analyze(canvas);
}
const labels:Partial<Record<Clue,string>>={axes:'crossing lines / possible axes',grid:'grid or table',ruled:'parallel lines'};
// Content hashes identify originals. Cache only compact derived previews and
// evidence on this device. Never write a visual guess into the event log.
export async function searchVisual(s:State,q:VisualQuery,signal:AbortSignal,progress:(n:number,hits:Hit[])=>void,scope?:Set<string>){
  const files=[...s.nodes.values()].filter(n=>(!scope||scope.has(n.id))&&(isBook(n)||isImageFile(n)));
  const canvas=document.createElement('canvas');
  const hits:Hit[]=[];let checked=0,unavailable=0;
  const best=()=>hits.sort((a,b)=>b.score-a.score).slice(0,6);
  for(const node of files){
    if(signal.aborted)break;
    const image=isImageFile(node)&&!isBook(node);
    if(image&&(q.page>1||q.pdfOnly))continue;
    const id=node.id,key='mg.visual.1:'+id;
    const cache=await get<Cache>(key).catch(()=>undefined)??{count:0,pages:{} as Record<number,Page>};
    const book=!image&&q.terms.length?await cachedBook(id):undefined;
    let doc:Pdf|ImageBitmap|undefined,dirty=false;
    const title=titleOf(s,node);
    const added=Number(s.fields.get(id)?.get('added'));
    const when=q.added&&added>0&&Number.isFinite(new Date(added).getTime())?added:dateOf(s,node);
    const context=[title,node.meta.name,aboutOf(s,node),...s.tags.get(id)??[]].join(' ');
    try{
      for(let i=q.page||1;i<=(cache.count||q.page||1);i++){
        if(signal.aborted)break;
        if(!cache.pages[i]){
          if(!doc){
            const blob=await getBlob(id);if(!(blob instanceof Blob))throw Error('Not available locally');
            doc=image?await createImageBitmap(blob):await openPdf(await blob.arrayBuffer());
            cache.count='numPages' in doc?doc.numPages:1;
            if(i>cache.count)break;
          }
          try{cache.pages[i]=await render(canvas,doc,i);dirty=true;}catch{unavailable++;if(q.page)break;continue;}
        }
        const {clues,preview}=cache.pages[i];
        const score=visualScore(q,clues,context+' '+(image?node.text:book?.pages[i-1]??''),when);
        if(score){
          const snippet=[...clues.map(c=>labels[c]||c),when?new Date(when).toLocaleDateString():''].filter(Boolean).join(' · ');
          hits.push({id,title,page:i,score,snippet,preview,image});
          if(hits.length>6){hits.sort((a,b)=>b.score-a.score);hits.length=6;}
        }
        checked++;
        if(checked%10===0){progress(checked,best());await new Promise(r=>setTimeout(r,0));}
        if(q.page)break;
      }
    }catch{unavailable++;}
    finally{
      if(dirty&&cache)await set(key,cache).catch(()=>{});
      if(doc&&'loadingTask' in doc)await doc.loadingTask.destroy().catch(()=>{});else doc?.close();
      canvas.width=canvas.height=0;
    }
  }
  return {hits:best(),checked,unavailable};
}
