// Personal Mac collector. The phone's key only reads; no Composio login leaves the Mac.
import {journal} from './worker.ts';
import type {Item,Poll} from '../src/sources/composio.ts';
type Env={OWNER:string;DEVICE_KEY:string;UPLOAD_KEY:string;SCHOOL:{getByName(name:string):{fetch(r:Request):Promise<Response>}}};
type Status={gmail:Poll;classroom:Poll};
type Storage={sql:Parameters<typeof journal>[0];get(key:string):Promise<Status|undefined>;put(key:string,value:Status):Promise<void>};
export class Mailbox {
  storage:Storage; owner:string;
  constructor(state:{storage:Storage},env:Env){this.storage=state.storage;this.owner=env.OWNER;}
  async fetch(req:Request){
    const store=journal(this.storage.sql);
    if(req.method==='POST'){
      const {items,done,status}=await req.json() as {items:Item[];done:string[];status?:Status};
      if(!Array.isArray(items)||!Array.isArray(done)||items.length>100||done.length>100)return new Response(null,{status:400});
      for(const item of items)store.put(item);
      for(const id of done)store.done(id);
      if(status)await this.storage.put('status',status);
      return new Response(null,{status:204});
    }
    const after=Number(new URL(req.url).searchParams.get('after'));
    if(!Number.isSafeInteger(after)||after<0)return new Response(null,{status:400});
    const poll=(minutes:number)=>({minutes,checked:0,pending:true});
    const status=await this.storage.get('status')??{gmail:poll(60),classroom:poll(30)};
    return Response.json({version:1,source:this.owner,collector:'mac',...store.page(after),gmail:status.gmail,classroom:status.classroom});
  }
}
export default {
  async fetch(req:Request,env:Env){
    const path=new URL(req.url).pathname;
    const headers={'cache-control':'private, no-store','access-control-allow-origin':'*','access-control-allow-methods':'GET','access-control-allow-headers':'Authorization','content-type':'application/json'};
    if(path==='/sync'&&req.method==='OPTIONS')return new Response(null,{status:204,headers});
    const key=path==='/sync'&&req.method==='GET'?env.DEVICE_KEY:path==='/deliver'&&req.method==='POST'?env.UPLOAD_KEY:null;
    if(!key||req.headers.get('authorization')!=='Bearer '+key)return new Response(null,{status:401,headers});
    const r=await env.SCHOOL.getByName(env.OWNER).fetch(req);
    return new Response(r.body,{status:r.status,headers});
  }
};
