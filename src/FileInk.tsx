import { memo, useLayoutEffect, useRef } from 'react';
import type { Op } from '../kernel/log.ts';
import { commit, useStore } from './store.ts';
import { outline, prefix, readMark, type Mark, type Sample } from './markup.ts';

export type Pen = {color:string; size:number; mode:'pen'|'erase'|'read'};
export type Edit = {id:string;page:number;batch:string};
const SavedMark = memo(function SavedMark({field,value}:{field:string;value:string}) {
  const mark = readMark(value);
  return mark ? <path data-field={field} d={outline(mark)} fill={mark.color} stroke="transparent" strokeWidth={22}/> : null;
});

export function FileInk({id,page,pen,edited,turn,canTurn,hand}:{id:string; page:number; pen:Pen;
  edited:(edit:Edit)=>void; turn:(direction:-1|1)=>void; canTurn:boolean; hand:{current:number}}) {
  const {state} = useStore();
  const layer = useRef<SVGSVGElement>(null), live = useRef<SVGPathElement>(null);
  const options = useRef({pen,edited,turn,canTurn});
  options.current = {pen,edited,turn,canTurn};
  const key = prefix(page);
  useLayoutEffect(()=>{
    const svg=layer.current!, preview=live.current!, paper=svg.closest('.book-paper')!;
    const resize=()=>{
      if (svg.clientWidth) svg.setAttribute('viewBox',`0 0 1000 ${1000*svg.clientHeight/svg.clientWidth}`);
    };
    resize(); const observer=new ResizeObserver(resize); observer.observe(svg);
    let pointer=-1, frame=0, erasing=false, mark:Mark;
    let touch: {id:number;x:number;y:number;left:number;top:number;epoch:number}|undefined;
    const erased = new Set<SVGPathElement>();
    const paint=()=>{ frame=0; preview.setAttribute('d',outline(mark)); };
    const sample=(event:PointerEvent)=>{
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const k=1000/rect.width;
      const batch=event.getCoalescedEvents?.() ?? [];
      for (const e of [...batch,event]) {
        const x=Math.round((e.clientX-rect.left)*k*100)/100, y=Math.round((e.clientY-rect.top)*k*100)/100;
        const last=mark.points.at(-1);
        if (last && x===last[0] && y===last[1]) continue;
        if (erasing) {
          const point=new DOMPoint(x,y);
          for (const path of svg.querySelectorAll<SVGPathElement>('path[data-field]')) {
            if (!erased.has(path) && (path.isPointInFill(point)||path.isPointInStroke(point))) {
              erased.add(path); path.style.visibility='hidden';
            }
          }
          continue;
        }
        const pressure=e.pressure || last?.[2] || .5;
        const p:Sample=[x,y,Math.round((last ? .32*last[2]+.68*pressure : pressure)*100)/100];
        mark.points.push(p);
      }
      if (!erasing && !frame) frame=requestAnimationFrame(paint);
    };
    // High-frequency movement only updates one SVG outline. The event log and
    // React tree see one edit at lift, never one commit per hardware sample.
    const finish=()=>{
      if (pointer<0) return;
      pointer=-1; cancelAnimationFrame(frame);frame=0;
      hand.current++;
      const ops:Op[]=[];
      if (erasing) {
        for (const path of erased) {
          path.style.visibility='';
          ops.push({op:'set',node:id,field:path.dataset.field!,value:''});
        }
        erased.clear();
      } else if (mark.points.length) {
        ops.push({op:'set',node:id,field:key+crypto.randomUUID(),value:JSON.stringify(mark)});
      }
      if (ops.length) {
        const batch=crypto.randomUUID();
        commit('user',ops,batch);
        options.current.edited({id,page,batch});
      }
      preview.removeAttribute('d');
    };
    const down=(e:PointerEvent)=>{
      if (e.pointerType==='touch') {
        if (!e.isPrimary || pointer>=0 || hand.current%2===1) {touch=undefined;return;}
        touch={epoch:hand.current,id:e.pointerId,x:e.clientX,y:e.clientY,left:paper.scrollLeft,top:paper.scrollTop};
        svg.setPointerCapture(e.pointerId);return;
      }
      if (pointer>=0 || (e.button!==0 && e.button!==5)) return;
      e.preventDefault(); touch=undefined; pointer=e.pointerId; hand.current++;
      svg.setPointerCapture(pointer);
      const {mode,size,color}=options.current.pen;
      erasing=mode==='erase'||e.button===5;
      mark={points:[],size,color}; preview.setAttribute('fill',color); sample(e);
    };
    const move=(e:PointerEvent)=>{
      if (pointer===e.pointerId) sample(e);
      if (touch?.id===e.pointerId && hand.current===touch.epoch) {
        paper.scrollTop=touch.top+touch.y-e.clientY;
        if (!options.current.canTurn) paper.scrollLeft=touch.left+touch.x-e.clientX;
      }
    };
    const up=(e:PointerEvent)=>{
      if (e.pointerId===pointer) {if(e.type==='pointerup')sample(e);finish();}
      if (touch?.id!==e.pointerId) return;
      const {x,y,epoch}=touch;touch=undefined;
      const dx=e.clientX-x,dy=e.clientY-y;
      if (e.type==='pointerup' && hand.current===epoch && options.current.canTurn && Math.abs(dx)>=48 && Math.abs(dx)>2*Math.abs(dy)) options.current.turn(dx<0?1:-1);
    };
    const hidden=()=>{if(document.hidden)finish();};
    svg.addEventListener('pointerdown',down); svg.addEventListener('pointermove',move);
    svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);svg.addEventListener('lostpointercapture',up);
    window.addEventListener('pagehide',finish);document.addEventListener('visibilitychange',hidden);
    return ()=>{
      finish();observer.disconnect();
      svg.removeEventListener('pointerdown',down);svg.removeEventListener('pointermove',move);
      svg.removeEventListener('pointerup',up);svg.removeEventListener('pointercancel',up);svg.removeEventListener('lostpointercapture',up);
      window.removeEventListener('pagehide',finish);document.removeEventListener('visibilitychange',hidden);
    };
  },[id,page]);
  return <svg ref={layer} className={'file-ink '+pen.mode} data-page={page} aria-label={'Annotations on page '+page} preserveAspectRatio="none">
    {[...state.fields.get(id)??[]].map(([field,value])=>field.startsWith(key)&&value ? <SavedMark key={field} field={field} value={value}/> : null)}
    <path ref={live}/>
  </svg>;
}
