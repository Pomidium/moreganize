import type {Event} from './log.ts';
import {wins} from './policy.generated.ts';

// Only unconditional registers can lose their predecessors permanently.
// An undoable edit might disappear; an erasure must remain as a tombstone.
export function strokeSlot(e:Event){
  return e.op==='set'&&!e.batch&&/^(ink|markup):/.test(e.field)?JSON.stringify([e.node,e.field]):undefined;
}
export function newer(e:Event,old:Event){
  return wins(e.stamp[0],old.stamp[0],e.stamp[1]>old.stamp[1]);
}
export function compact(events:Event[]){
  const out=new Map<string,Event>();
  for(const e of events){
    const slot=strokeSlot(e),key=slot?'i:'+slot:'e:'+e.id;
    const old=out.get(key);
    if(!old||newer(e,old))out.set(key,e);
  }
  return [...out.values()];
}
