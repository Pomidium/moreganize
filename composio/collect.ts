// One owner per deployment. Composio performs only fixed Google GETs; no endpoint or account comes from the device.
import * as parse from '../src/sources/parse.ts';
import type {Item, Poll} from '../src/sources/composio.ts';
export type Config = {COMPOSIO_API_KEY:string; OWNER:string; GMAIL:string; CLASSROOM:string; DEVICE_KEY:string; MAIL_MINUTES:string; CLASS_MINUTES:string; DAYS:string};
type Json = Record<string,any>;
export type Query = (service:'gmail'|'classroom',path:string,query:Record<string,string>)=>Promise<Json>;
export function proxy(env:Config, send:typeof fetch = fetch): Query {
  return async (service,path,query) => {
    const gmail=service==='gmail';
    const base=gmail?'https://gmail.googleapis.com/gmail/v1/users/me':'https://classroom.googleapis.com/v1';
    const res=await send('https://backend.composio.dev/api/v3.1/tools/execute/proxy',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(18000),
      headers:{'x-api-key':env.COMPOSIO_API_KEY,'content-type':'application/json'},
      body:JSON.stringify({user_id:env.OWNER,connected_account_id:gmail?env.GMAIL:env.CLASSROOM,method:'GET',endpoint:base+path,
        parameters:Object.entries(query).map(([name,value])=>({name,value,type:'query'}))})
    });
    const reply = res.ok ? await res.json() as Json : {};
    const status=Number(res.ok ? reply.status : res.status);
    if(status!==200 || !reply.data || typeof reply.data!=='object' || reply.data.error) throw new Failure(status);
    return reply.data;
  };
}
class Failure extends Error {
  code:number;
  constructor(code:number){super(`Provider ${code}`);this.code=code;}
}
export type Store = { has(id:string):boolean; put(item:Item):void; done(id:string):void };
type Feed = {token?:string; last:number};
type Course = {id:string;name:string; feeds:Feed[]};
export type Progress = {gmail: Poll & {token?:string; since:number; until:number}; classroom:Poll & {token?:string; courses:Course[]; seen?:string[]; turn:number}};
export function initial(env:Config, now:number):Progress {
  const poll=(minutes:string):Poll=>({minutes:Number(minutes),checked:0,pending:true});
  return {gmail:{...poll(env.MAIL_MINUTES),since:Math.floor(now/1000)-Number(env.DAYS)*86400,until:Math.floor(now/1000)+1},classroom:{...poll(env.CLASS_MINUTES),courses:[],turn:0}};
}
const validId=(id:string)=>{if(!/^[\w-]+$/.test(id)) throw Error('Invalid ID');return id;};
const maybeToken=(token?:string):Record<string,string>=>token?{pageToken:token}:{};
async function mail(q:Query,p:Progress['gmail'],store:Store,now:number) {
  // Always peek at the newest page, even during a long backfill. Use the same query across page tokens.
  const page = async (token?:string, recent=false) => {
    const list=await q('gmail','/messages',{q:`in:inbox after:${p.since}`+(recent?"":` before:${p.until}`),maxResults:'10',...maybeToken(token)});
    for(const m of (list.messages ?? []).slice(0,10)) {
      const id=validId(m.id);
      if(store.has('gmail:'+id)) continue;
      try {
        const msg=await q('gmail','/messages/'+id,{format:'full',fields:'id,threadId,internalDate,snippet,payload(mimeType,headers,body,parts)'});
        if(msg.id!==id) throw Error('Message unavailable');
        store.put({node:parse.gmailMessage(msg)});
      } catch(e) { if(!(e instanceof Failure && e.code===404)) throw e; }
    }
    return list.nextPageToken as string | undefined;
  };
  if(!p.token) p.until=Math.floor(now/1000)+1;
  if(p.token) {
    await page(undefined,true);
    try {p.token=await page(p.token);} catch(e) {if(e instanceof Failure && e.code===400) p.token=undefined; throw e;}
  } else p.token=await page();
  p.pending=!!p.token;
  if(!p.token) p.since=p.until-3600; // overlap so concurrent arrivals are picked up on the next pass
}
async function classroom(q:Query,p:Progress['classroom'],store:Store,now:number) {
  let list:Json;
  try {list=await q('classroom','/courses',{courseStates:'ACTIVE',studentId:'me',pageSize:'50',...maybeToken(p.token)});}
  catch(e){if(e instanceof Failure && e.code===400) p.token=undefined; throw e;}
  if(!p.token) p.seen=[];
  for(const c of list.courses??[]) {
    const id=validId(c.id), old=p.courses.find(x=>x.id===id);
    p.seen?.push(id);
    if(old) old.name=c.name;
    else p.courses.push({id,name:c.name,feeds:[{last:0},{last:0},{last:0}]});
  }
  p.token=list.nextPageToken;
  if(!p.token && p.seen) {
    const active=new Set(p.seen);
    p.courses=p.courses.filter(c=>active.has(c.id)); // stop polling archived courses; never delete local cards
    delete p.seen;
  }
  // Rotate through courses. First pages show recent changes; later pages resume where they stopped.
  const count=Math.min(p.courses.length,6);
  let problem:unknown;
  for(let i=0;i<count;i++) {
    const c=p.courses[p.turn++%p.courses.length];
    const base=`/courses/${c.id}/`;
    for(const [j,feed] of c.feeds.entries()) {
      const route=['courseWork','announcements','courseWork/-/studentSubmissions'][j];
      const params:Record<string,string>={pageSize:'50',...maybeToken(feed.token)};
      if(j===0) params.orderBy='updateTime desc';
      if(j===2) params.userId='me';
      try {
        const result=await q('classroom',base+route,params);
        if(j===0 && feed.token) {
          const newest=await q('classroom',base+route,{pageSize:'50',orderBy:'updateTime desc'});
          result.courseWork=[...result.courseWork??[],...newest.courseWork??[]];
        }
        for(const w of result.courseWork??[]) {
          store.put({node:parse.courseWork(w,c)});
          for(const m of parse.materials(w,c)) if(/^https?:\/\//.test(m.node.meta.link)) store.put({node:m.node,parent:m.to});
        }
        for(const a of result.announcements??[]) store.put({node:parse.announcement(a,c)});
        for(const s of result.studentSubmissions??[]) {const r=parse.submission(s); if(r.done) store.done(r.work);}
        feed.token=result.nextPageToken;
        if(!feed.token) feed.last=now;
      } catch(e){
        if(e instanceof Failure && e.code===400) feed.token=undefined;
        if(e instanceof Failure && e.code===429) throw e;
        problem=e;
      }
    }
  }
  p.pending=!!p.token || p.courses.some(c=>c.feeds.some(f=>!f.last));
  if(problem) throw problem;
}
export async function collect(q:Query,p:Progress,store:Store,now:number) {
  for(const name of ['classroom','gmail'] as const) {
    const part=p[name];
    // Compare scheduled minute slots, not elapsed milliseconds: cron can arrive a few seconds late.
    if(part.checked && Math.floor(now/60000)-Math.floor(part.checked/60000) < part.minutes) continue;
    try {
      if(name==='gmail') await mail(q,p.gmail,store,now); else await classroom(q,p.classroom,store,now);
      delete part.error;
    } catch(e) {
      const code=e instanceof Failure ? e.code : 0;
      part.error=code===403?'Access denied. Check read permissions and school approval.':code===401?'Reconnect the account in Composio.':code===429?'Rate limited. Retrying next check.':`Cloud check failed${code?' ('+code+')':''}. Will retry.`;
    }
    part.checked=now;
  }
}
