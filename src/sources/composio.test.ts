import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { initial, collect, proxy, type Query } from '../../composio/collect.ts';
import worker,{journal} from '../../composio/worker.ts';
import { append,materialize,pen,type Log } from '../../kernel/log.ts';
import { classify } from '../../kernel/rules.ts';
import { reconcile, validate, pairing, migrate, selectedWay, type Item } from './composio.ts';
import { fakeGoogle } from './fixtures.ts';
const env={OWNER:'test-owner',GMAIL:'mail',CLASSROOM:'school',CLASS_MINUTES:'30',MAIL_MINUTES:'60',DAYS:'30',DEVICE_KEY:'x'.repeat(43),COMPOSIO_API_KEY:'fixture'};
const now=Date.now();
function db(){
  const sql=new DatabaseSync(':memory:');
  return journal({exec:(query,...args)=>sql.prepare(query).all(...args) as Record<string,number|string>[]});
}
test('the new default is not a connection; preserve explicit and non-bot settings',()=>{
  const s={provider:'radius' as const,baseUrl:'',key:'',model:'',googleClientId:''};
  assert.equal(selectedWay(s),'composio');assert.equal(selectedWay({...s,googleClientId:'existing'}),'cloud');
  assert.equal(selectedWay({...s,googleWay:'off'}),'off');
  assert.equal(migrate({...s,googleWay:'reader',googleReader:'old',googleBot:true}).googleReader,undefined);
  assert.equal(migrate({...s,googleWay:'reader',googleReader:'mac'}).googleReader,'mac');
  assert.equal(pairing('mg1.test'),null);
  const p=pairing('cp1.school.example.workers.dev.'+env.DEVICE_KEY)!;
  assert.equal(classify('GET',p.url+'?after=10','',p.url),'read');
  assert.equal(classify('POST',p.url+'?after=10','',p.url),'reach');
  assert.equal(classify('GET',p.url+'?after=10&x=1','',p.url),'reach');
  const req=new Request(p.url);
  return worker.fetch(req,env as never).then(r=>assert.equal(r.status,401));
});
test('direct Composio proxy uses GET only, isolates failed Classroom and respects both intervals',async()=>{
  const p=initial(env,now),store=db(),google=fakeGoogle({blocked:true});
  const q=proxy(env,async (url,init)=>{
    assert.equal(url,'https://backend.composio.dev/api/v3.1/tools/execute/proxy');
    const args=JSON.parse(String(init?.body));assert.equal(args.method,'GET');
    const u=new URL(args.endpoint);assert.equal(args.connected_account_id,u.hostname.startsWith('gmail')?'mail':'school');
    for(const {name,value} of args.parameters) u.searchParams.set(name,value);
    const r=await google.api(u.href);return Response.json({status:r.status,data:await r.json()});
  });
  await collect(q,p,store,now);
  assert.ok(p.classroom.error);assert.ok(!p.gmail.error);assert.ok(store.has('gmail:m1'));
  const count=google.calls.length; await collect(q,p,store,now+15*60000);assert.equal(google.calls.length,count);
  await collect(q,p,store,now+30*60000);assert.equal(p.gmail.checked,now);assert.equal(p.classroom.checked,now+30*60000);
  assert.equal(validate({version:1,source:'test-owner',gmail:p.gmail,classroom:p.classroom,after:0,next:0,items:[],more:false},0).length,1);
});
test('a long backlog is checkpointed, idempotent and admits recent new mail and assignment edits',async()=>{
  const store=db();let p=initial(env,now),round=0,calls=0;
  const q:Query=async (service,path,args)=>{
    calls++;
    const start=Number(args.pageToken||0);
    if(path==='/messages') {
      if(!args.q.includes('before:') || round>=15) return {messages:[{id:'fresh'}]};
      return {messages:Array.from({length:10},(_,i)=>({id:'m'+(i+start)})),nextPageToken:start<140?String(start+10):undefined};
    }
    if(service==='gmail')return {id:path.split('/').at(-1),snippet:'Test'};
    if(path==='/courses') return {courses:[{id:'42',name:'Biology'}]};
    if(path.endsWith('courseWork')) return {courseWork:Array.from({length:50},(_,i)=>({id:String(start+i),title:'Assignment '+(start+i),description:round>0 && start+i===0?'updated':'original'})),nextPageToken:start<950?String(start+50):undefined};
    if(path.endsWith('studentSubmissions'))return {studentSubmissions:[{courseId:'42',courseWorkId:'925',state:'TURNED_IN'}]};
    return {};
  };
  for(round=0;round<20;round++) {
    calls=0;await collect(q,p,store,now+round*3600000);assert.ok(calls<=27);p=structuredClone(p);
    if(round===1) {assert.ok(store.has('gmail:fresh'));assert.ok(!store.has('gmail:m149'));}
  }
  assert.equal(p.gmail.pending,false);assert.equal(p.classroom.pending,false);
  const items:Item[]=[];let after=0;
  while(true){const d=store.page(after);assert.ok(d.items.length<=40);items.push(...d.items);after=Number(d.next);if(!d.more)break;}
  assert.equal(items.length,1151);assert.equal(new Set(items.map(i=>i.node.id)).size,1151);
  assert.equal(items.find(i=>i.node.id==='classroom:42:0')?.node.text,'updated');
  assert.ok(items.find(i=>i.node.id==='classroom:42:925')?.done);
  const write=pen('device'),empty:Log=new Map();
  const state=materialize(append(empty,...reconcile(materialize(empty),items,now).map(op=>write('source',op))));
  assert.equal(reconcile(state,items,now).length,0);
  await collect(q,p,store,now+round*3600000);assert.equal(store.page(after).items.length,0);
});
test('a failed older page resumes after a restart, without replaying mail already imported',async()=>{
  const store=db();let p=initial(env,now),fail=true;const counts=new Map<string,number>();
  const q:Query=async (service,path,args)=>{
    if(service==='classroom')return {};
    if(path==='/messages')return args.pageToken?{messages:[{id:'old1'},{id:'old2'}]}:{messages:[{id:'new1'}],nextPageToken:'more'};
    const id=path.split('/').at(-1)!;counts.set(id,(counts.get(id)??0)+1);
    if(id==='old2' && fail)throw Error('offline');return {id,snippet:'Test'};
  };
  await collect(q,p,store,now);
  await collect(q,p,store,now+3600000);
  assert.ok(p.gmail.error);assert.equal(p.gmail.token,'more');
  p=structuredClone(p);fail=false;await collect(q,p,store,now+7200000);
  assert.equal(p.gmail.error,undefined);assert.equal(p.gmail.token,undefined);
  assert.deepEqual([...counts.values()],[1,1,2]);assert.equal(store.page(0).items.length,3);
});

import {deadlineChanges} from '../../kernel/assignments.ts';
test('Composio: one deadline alert per change, no repeats or older revisions',()=>{
  const p=pen('alert');let log:Log=new Map();
  function deliver(updated:string,due:string){
    const ops=reconcile(materialize(log),[{node:{kind:'assignment',title:'Lab',text:'',id:'classroom:1:w1',meta:{updated,due}}}],now);
    log=append(log,...ops.map(op=>p('source',op)));return ops.length;
  }
  deliver('1','1800000000000');assert.equal(deadlineChanges(materialize(log)).length,0);
  deliver('3','1810000000000');assert.equal(deadlineChanges(materialize(log))[0].before,'1800000000000');
  assert.equal(deliver('2','1800000000000'),0);assert.equal(deliver('3','1810000000000'),0);
});
