import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {cycle} from './personal.mjs';
import worker,{Mailbox} from './relay.ts';
import {pairing,validate} from '../src/sources/composio.ts';
function fixture(){
  const db=new DatabaseSync(':memory:'),values=new Map();
  const storage={sql:{exec:(query,...args)=>db.prepare(query).all(...args)},get:k=>values.get(k),put:(k,v)=>values.set(k,v)};
  const env={OWNER:'sample-owner',DEVICE_KEY:'r'.repeat(43),UPLOAD_KEY:'w'.repeat(43),MAIL_MINUTES:'60',CLASS_MINUTES:'30',DAYS:'30',SCHOOL:{getByName:()=>new Mailbox({storage},env)}};
  const send=(path,key,body)=>worker.fetch(new Request('https://my.example.workers.dev/'+path,{headers:{authorization:'Bearer '+key},method:body?'POST':'GET',body:JSON.stringify(body)}),env);
  const get=async (service,path)=>{
    if(path==='/messages')return {messages:[{id:'first'}]};
    if(path==='/messages/first')return {id:'first',snippet:'sample text'};
    if(path==='/courses')return {courses:[{id:'12',name:'Sample class'}]};
    if(path.endsWith('/courseWork'))return {courseWork:Array.from({length:45},(_,i)=>({id:String(i+1),title:'Work '+i}))};
    return {};
  };
  return {env,send,get};
}
test('phone can read, not upload; interruption before final page cannot report success; replay and re-pair preserve one copy',async()=>{
  const {env,send,get}=fixture(),now=Date.now();
  const pair=pairing('cp1.my.example.workers.dev.'+env.DEVICE_KEY);
  assert.equal((await send('deliver',pair.key,{})).status,401);
  assert.equal((await send('sync',env.UPLOAD_KEY)).status,401);
  const read=async(after=0)=>(await send('sync?after='+after,pair.key)).json();
  const upload=async page=>assert.equal((await send('deliver',env.UPLOAD_KEY,page)).status,204);
  await assert.rejects(cycle(env,null,get,async page=>{if(page.status)throw Error('offline');await upload(page)},now),/offline/);
  assert.equal((await read()).gmail.checked,0);
  const progress=await cycle(env,null,get,upload,now);
  const d=await read(),next=await read(d.next);
  assert.deepEqual(validate(d,0),[]);assert.deepEqual(validate(next,d.next),[]);
  const items=d.items.concat(next.items);
  assert.equal(items.length,46);assert.equal(new Set(items.map(i=>i.node.id)).size,46);
  assert.equal(items.find(i=>i.node.kind==='email').node.text,'sample text');
  assert.deepEqual(await read(),d);
  assert.equal(await cycle(env,progress,get,()=>assert.fail('too early'),now+900000),progress);
  assert.match(validate({...d,gmail:{...d.gmail,checked:1}},0)[0],/Wake the Mac/);
});
test('an empty inbox and a blocked Classroom are not the same outcome',async()=>{
  const {env}=fixture();let status;
  await cycle(env,null,async service=>{if(service==='classroom')throw Error('blocked');return {}},async page=>{status=page.status},Date.now());
  assert.ok(status.gmail.checked);assert.equal(status.gmail.error,undefined);assert.ok(status.classroom.error);
});
