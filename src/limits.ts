import {get,update} from 'idb-keyval';
import {day} from '../kernel/find.ts';
import type {Settings} from './providers.ts';
const today=()=> 'mg.ai.calls:'+day(Date.now());
export const dailyLimit=(s:Settings)=>Number.isSafeInteger(s.dailyCalls)?Math.max(0,s.dailyCalls!):50;
export const usedToday=async()=>await get<number>(today())??0;
// A single IndexedDB transaction serializes reservations across tabs. Charge
// attempts, including errors, because the provider may already have billed.
export async function reserveCall(s:Settings){
  const limit=dailyLimit(s);
  if(!limit)throw Error('AI requests disabled in Settings.');
  let allowed=false;
  try{
    await update<number>(today(),(count=0)=>{
      allowed=Number.isSafeInteger(count)&&count>=0&&count<limit;
      return allowed?count+1:count;
    });
  }catch{throw Error('Could not check the daily AI limit. No request was sent.');}
  if(!allowed)throw Error('Daily AI limit reached. Local search still works. Check Settings → AI usage.');
}
