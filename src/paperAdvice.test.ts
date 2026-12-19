import {test} from 'node:test';
import assert from 'node:assert/strict';
import {materialize,append,pen} from '../kernel/log.ts';
import {advisePapers} from './paperAdvice.ts';
import type {Settings} from './providers.ts';
const p=pen('demo');
const state=materialize(append(new Map(),...Array.from({length:12},(_,i)=>p('user',{op:'add',node:{kind:'scan',id:`secret:${i}`,meta:{},title:'Scan',text:i===10?'Osmosis in potato tissue':`Reaction number ${i}`}}))));
const local={direct:false,message:'Two options',choices:[...state.nodes.keys()].map(id=>({id,why:'recent'}))};
const config:Settings={key:'demo',provider:'openai',baseUrl:'https://ai.test',model:'example',googleClientId:'',recallAI:true};
const ctx={board:'board:home',now:Date.now()};
const q='the chemistry worksheet';
test('direct, explicit browse, disabled and capped requests spend nothing',async()=>{
  const fail=async()=>assert.fail('unexpected model call');
  for(const cfg of [{recallAI:false},{key:''},{dailyCalls:0}])assert.equal(await advisePapers(state,q,local,ctx,()=>({...config,...cfg}),fail),null);
  assert.equal(await advisePapers(state,q,{...local,direct:true},ctx,()=>config,fail),null);
  assert.equal(await advisePapers(state,'all worksheets',local,ctx,()=>config,fail),null);
});
test('bounded candidates, no IDs, no tools; reject invalid picks, invented quotes and abstentions',async()=>{
  for(const text of ['broken','{}','null',JSON.stringify({pick:9,quote:'Reaction number 8'}),JSON.stringify({pick:1,quote:'Reaction number 2'})]){
    const r=await advisePapers(state,q,local,ctx,()=>config,async ask=>{
      assert.deepEqual(ask.tools,[]);const payload=JSON.stringify(ask.messages);
      assert.doesNotMatch(payload,/secret:|Osmosis|Reaction number 8/);return {text,calls:[]};
    });assert.equal(r,null);
  }
});
test('empty search can expand a clue locally; never auto-open a model match',async()=>{
  const r=await advisePapers(state,'the sheet about shrinking vegetables',{...local,choices:[]},ctx,()=>config,async()=>({text:'{"keywords":"osmosis"}',calls:[]}));
  assert.equal(r?.choices[0].id,'secret:10');assert.equal(r?.direct,false);
});
test('turning off advice before a valid response discards it',async()=>{
  let enabled=true;
  assert.equal(await advisePapers(state,q,local,ctx,()=>({...config,recallAI:enabled}),async()=>{
    enabled=false;return {text:'{"pick":2,"quote":"Reaction number 1"}',calls:[]};
  }),null);
});
