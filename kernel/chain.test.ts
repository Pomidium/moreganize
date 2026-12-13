import {test} from 'node:test';
import assert from 'node:assert/strict';
import {append,materialize,pen,pair,type Op,type Log} from './log.ts';
import {review,correction} from './learn.ts';
const p=pen('chain');
const ids=['a','b','c','d','e','f','g','h'];
const base=append(new Map(),...ids.map(id=>p('source',{op:'add',node:{id,title:id,kind:'scan',meta:{},text:''}})),
  ...['ba','cb','dc','bd','ec','fe','gb'].map(([from,to])=>p('source',{op:'link',from,to,label:from==='b' && to==='a'?'attached-to':'page-of'})),
  p('user',{op:'tag',node:'a',tag:'course/biology'}),p('user',{op:'untag',node:'e',tag:'course/biology',removes:[]}),
  p('source',{op:'link',from:'h',to:'a',label:'about'}));
function run(log:Log) {
  const r=review(materialize(log));
  return append(log,...r.ops.map((op:Op)=>p('agent',op)));
}
test('course correction follows links through cycles, stops at rejection, unrelated links and manual choices',()=>{
  const log = run(base), s=materialize(log);
  for (const id of ['b','c','d','g']) assert.ok(s.tags.get(id)?.has('course/biology'));
  for (const id of ['e','f','h']) assert.ok(!s.tags.get(id)?.has('course/biology'));
  assert.equal(review(s).ops.length,0);
  assert.match(review(s).reasons.get(pair('c','course/biology'))!.why,/2 steps/);
  const pinned=materialize(run(append(log,p('user',{op:'tag',node:'c',tag:'course/history'}))));
  assert.deepEqual([...pinned.tags.get('c')!].filter(t=>t.startsWith('course/')),['course/history']);
});
test('replacing a description removes the entire old chain, and unlinking removes its evidence',()=>{
  let log=append(new Map(),...Array.from(base.values()).filter(e=>e.op!=='tag'));
  for(const course of ['Biology','Chemistry']) {
    log=run(append(log,...correction(materialize(log),'a',course).map(op=>p('user',op))));
    const s=materialize(log);
    assert.deepEqual([...s.tags.get('c')!].filter(t=>t.startsWith('course/')),['course/'+course.toLowerCase()]);
  }
  const link=[...log.values()].find(e=>e.op==='link' && e.label==='attached-to')!;
  const gone=materialize(run(append(log,p('user',{op:'unlink',removes:[link.id]}))));
  assert.ok(!gone.tags.get('c')?.has('course/chemistry'));
});
test('equal opposing corrections stop at the disputed page rather than breaking ties by order',()=>{
  const s=materialize(append(base,p('user',{op:'tag',node:'g',tag:'course/history'})));
  assert.ok(!review(s).reasons.get(pair('b','course/biology')));
  assert.ok(!review(s).reasons.get(pair('b','course/history')));
});
