import { sourceUpdate } from '../../kernel/assignments.ts';
import type { Node, Op, State } from '../../kernel/log.ts';
import type { Settings } from '../providers.ts';
import { same } from './parse.ts';

export type Way = NonNullable<Settings['googleWay']>;
export const selectedWay = (s:Settings): Way => s.googleWay ?? (s.googleClientId ? 'cloud' : 'composio');
// The retired cloud bot and the Mac reader used the same field. Never open a bot code as a Mac connection.
export function migrate(s:Settings & {googleBot?:boolean}):Settings {
  const {googleBot,...rest} = s;
  if (googleBot && s.googleWay === 'reader') return {...rest,googleWay:'composio',googleReader:undefined};
  return rest;
}
export function pairing(code = '') {
  const m = /^cp1\.([a-z0-9-]+\.[a-z0-9-]+\.workers\.dev)\.([A-Za-z0-9_-]{43})$/.exec(code.trim());
  return m ? {url:`https://${m[1]}/sync`, key:m[2]} : null;
}
export type Item = {node:Node; parent?:string; done?:boolean};
export type Poll = {minutes:number; checked:number; pending:boolean; error?:string};
export type Delivery = {version:1; collector?:'mac'; source:string; after:number; next:number; more:boolean; items:Item[]; gmail:Poll; classroom:Poll};
export function validate(d:Delivery, after:number) {
  if (d?.version!==1 || typeof d.source!=='string' || !/^[\w-]{6,80}$/.test(d.source) || d.after!==after || !Number.isSafeInteger(d.next) || d.next<after ||
      !Array.isArray(d.items) || d.items.length>100 || ((d.items.length || d.more) && d.next===after)) throw Error('Unexpected Composio sync response. Check your pairing code.');
  const issues:string[]=[];
  for(const name of ['gmail','classroom'] as const){
    const p=d[name];
    if (!p || !Number.isFinite(p.checked) || ![15,30,60,120,360].includes(p.minutes)) throw Error('Missing Composio schedule.');
    if(p.error) issues.push(`${name}: ${p.error}`);
    else if(!p.checked) issues.push(`${name}: Waiting for the first delivery.`);
    else if(Date.now()-p.checked > (p.minutes*2+15)*60000) issues.push(`${name}: ${d.collector==='mac'?'Updates are late. Wake the Mac and reopen Moreganize school setup.':'Cloud checks are overdue. Check the Worker schedule.'}`);
  }
  return issues;
}

// Reconcile a bounded page in one event write. A refresh never resets personal tags, descriptions or ink.
export function reconcile(s:State, items:Item[], now:number):Op[] {
  const ops:Op[]=[];
  const links = new Set(s.edges.filter(e=>e.label==='attached-to').map(e=>JSON.stringify([e.from,e.to])));
  for(const {node:n,parent,done} of items) {
    const ok = n && ((n.kind==='email' && /^gmail:[\w-]+$/.test(n.id)) ||
      (['assignment','announcement'].includes(n.kind) && /^classroom:[\w-]+:(a:)?[\w-]+$/.test(n.id)) ||
      (n.kind==='link' && n.id==='material:'+n.meta?.link && /^https?:\/\//.test(n.meta.link)));
    if(!ok || typeof n.title!=='string' || typeof n.text!=='string' || !n.meta || (n.meta.link && !/^https?:\/\//.test(n.meta.link))) throw Error('Unexpected item from the school connector.');
    const had=s.nodes.get(n.id);
    if(!had) ops.push({op:'add',node:n});
    else if(!same(had,n)) ops.push(...sourceUpdate(had,n));
    if(!had) ops.push({op:'tag',node:n.id,tag:'kind/'+n.kind},{op:'set',node:n.id,field:'added',value:String(now)});
    if(parent && n.kind==='link' && /^classroom:[\w-]+:[\w-]+$/.test(parent) && !links.has(JSON.stringify([n.id,parent]))) ops.push({op:'link',from:n.id,label:'attached-to',to:parent});
    if(done && n.kind==='assignment' && !s.fields.get(n.id)?.has('done')) ops.push({op:'set',node:n.id,field:'done',value:'1'});
  }
  return ops;
}

// A successful poll can be empty. Keep evidence with this pairing's cursor,
// not a device-wide flag that survives switching school accounts.
export type DeliveryReport={collector:'mac'|'cloud'; gmail:{checked:number;received:boolean}; classroom:{checked:number;received:boolean}};
export function deliveryReport(s:State,d:Delivery,field:string):{report:DeliveryReport;ops:Op[]}{
  const ops:Op[]=[];
  function evidence(service:'gmail'|'classroom'){
    const key=field+':'+service;
    const last=s.fields.get('app')?.get(key);
    const sample=d.items.find(({node})=>service==='gmail'?node.kind==='email':node.kind==='assignment'||node.kind==='announcement')?.node.id;
    const existing=!!last&&s.nodes.has(last);
    if(sample&&!existing)ops.push({op:'set',node:'app',field:key,value:sample});
    return {checked:d[service].checked,received:existing||!!sample};
  }
  return {report:{collector:d.collector==='mac'?'mac':'cloud',gmail:evidence('gmail'),classroom:evidence('classroom')},ops};
}
