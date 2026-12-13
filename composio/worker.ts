import {collect, initial, proxy, type Config, type Progress} from './collect.ts';
import type {Item,Poll} from '../src/sources/composio.ts';

type Sql = {exec(query:string,...values:(string|number)[]):Iterable<Record<string,string|number>>};
type State = {storage:{sql:Sql;get(key:string):Promise<Progress|undefined>;put(key:string,value:Progress):Promise<void>}};
type Env = Config & {SCHOOL:{getByName(name:string):{fetch(r:Request):Promise<Response>}}};
// Stable source IDs, monotonic delivery cursor. Replacing an item removes its obsolete version.
export function journal(sql:Sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS items(seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE, body TEXT)');
  sql.exec('CREATE TABLE IF NOT EXISTS submitted(id TEXT PRIMARY KEY)');
  const read=(id:string)=>[...sql.exec('SELECT body FROM items WHERE id=?',id)][0]?.body as string|undefined;
  const put=(item:Item)=>{
    const id=item.node.id;
    if(item.node.kind==='assignment' && [...sql.exec('SELECT id FROM submitted WHERE id=?',id)].length) item.done=true;
    const key=JSON.stringify([id,item.parent]);
    const body=JSON.stringify(item);
    if(read(key)!==body) sql.exec('INSERT OR REPLACE INTO items(id,body) VALUES(?,?)',key,body);
  };
  return {
    has:(id:string)=>!!read(JSON.stringify([id,null])),put,
    done(id:string){
      sql.exec('INSERT OR IGNORE INTO submitted VALUES(?)',id);
      const row=read(JSON.stringify([id,null])); if(row) put(JSON.parse(row));
    },
    page(after:number){
      const rows=[...sql.exec('SELECT seq,body FROM items WHERE seq>? ORDER BY seq LIMIT 41',after)];
      const page=rows.slice(0,40);
      return {after,next:page.at(-1)?.seq??after,more:rows.length>40,items:page.map(r=>JSON.parse(String(r.body)))};
    }
  };
}
const summary=({minutes,checked,pending,error}:Poll)=>({minutes,checked,pending,error});
export class School {
  state:State; env:Config; busy=false;
  constructor(state:State,env:Config){this.state=state;this.env=env;}
  async fetch(req:Request) {
    const url=new URL(req.url), storage=this.state.storage;
    const store=journal(storage.sql);
    const p=await storage.get('progress') ?? initial(this.env,Date.now());
    if(url.pathname==='/scheduled') {
      if(this.busy) return new Response(null,{status:409});
      this.busy=true;
      try {await collect(proxy(this.env),p,store,Date.now()); await storage.put('progress',p);}
      finally {this.busy=false;}
      return new Response(null,{status:204});
    }
    const after=Number(url.searchParams.get('after'));
    if(!Number.isSafeInteger(after)||after<0) return new Response(null,{status:400});
    return Response.json({version:1,source:this.env.OWNER,...store.page(after),gmail:summary(p.gmail),classroom:summary(p.classroom)});
  }
}
export default {
  async scheduled(_event:unknown,env:Env){
    const res=await env.SCHOOL.getByName(env.OWNER).fetch(new Request('https://private/scheduled'));
    if(!res.ok && res.status!==409) throw Error('Scheduled collection failed');
  },
  async fetch(req:Request,env:Env){
    const u=new URL(req.url);
    if(u.pathname!=='/sync') return new Response(null,{status:404});
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET','access-control-allow-headers':'Authorization','cache-control':'private, no-store'};
    if(req.method==='OPTIONS') return new Response(null,{status:204,headers});
    if(req.method!=='GET') return new Response(null,{status:405,headers});
    if(!env.DEVICE_KEY || req.headers.get('authorization')!=='Bearer '+env.DEVICE_KEY) return new Response(null,{status:401,headers});
    const r=await env.SCHOOL.getByName(env.OWNER).fetch(new Request(u));
    return new Response(r.body,{status:r.status,headers:{...headers,'content-type':'application/json'}});
  }
};
