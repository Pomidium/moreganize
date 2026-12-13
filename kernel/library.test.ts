import {test} from 'node:test';
import assert from 'node:assert/strict';
import {append,materialize,pen,untagOp,type Node} from './log.ts';
import {review,correction} from './learn.ts';
import {grouped,initial,library} from './library.ts';
const node=(id:string,text:string,meta:Record<string,string>={}):Node=>({id,text,title:'Worksheet',meta,kind:'scan'});
const p=pen('lib');
const add=(...nodes:Node[])=>append(new Map(),...nodes.map(node=>p('source',{op:'add',node})));
const run=(log:ReturnType<typeof add>)=>append(log,...review(materialize(log)).ops.map(op=>p('agent',op)));
test('cold start: distinctive scans without examples or sender; abstain on ambiguous or mixed work',()=>{
  const samples=[['biology','mitosis spindle anaphase'],['biology','ATP synthesis in mitochondria'],['biology','Punnett square recessive allele'],['chemistry','titration pH equivalence point'],['chemistry','molar mass limiting reactant'],['physics','velocity acceleration displacement'],['physics','voltage resistor ohm'],['algebra','parabola discriminant vertex'],['geometry','congruent triangle hypotenuse'],['history','treaty of versailles world war'],['english','simile metaphor stanza'],['computer-science','binary search recursion'],['',''],['','current events: basic notes'],['','translation and inheritance'],['','titration and mitosis'],['','spindle spindle spindle'],['','not photosynthesis'],['','cell phone policy']];
  for(const [course,text] of samples) {
    const log=run(add(node('a',text)));
    const s=materialize(log);
    assert.deepEqual([...s.tags.get('a')??[]].filter(t=>t.startsWith('course/')),course?['course/'+course]:[],text);
    assert.deepEqual(review(s).ops,[]);
  }
});
test('subject corrections, rejection, Classroom priority and late descriptions replace automatic filing',()=>{
  const log=run(add(node('a','mitosis spindle'),node('b','mitosis spindle',{course:'Lab 7'})));
  const s=materialize(log);assert.ok(s.tags.get('b')?.has('course/lab-7'));
  const rejected=run(append(log,p('user',untagOp(log,'a','course/biology'))));
  assert.ok(!materialize(rejected).tags.get('a')?.has('course/biology'));
  const changed=materialize(run(append(log,...correction(s,'a','Chemistry Unit 8 Chapter 12: titration').map(op=>p('user',op)))));
  const item=library(changed).get('a')!;
  assert.deepEqual(item.subjects,['Chemistry']);assert.deepEqual(item.topics,['Acids bases']);assert.equal(item.unit,'8');assert.equal(item.chapter,'12');
});
test('views keep one identity; undated last, added date separate, done separate, reverse links deduplicated',()=>{
  const log=append(add(node('a','Unit 2 Chapter 5: mitosis and photosynthesis',{date:'2024-01-01',due:'1800000000000'}),node('b','',{date:'2023-01-01'}),node('c','')),
    p('user',{op:'set',node:'a',field:'added',value:'1850000000000'}),p('user',{op:'set',node:'a',field:'done',value:'1'}),p('user',{op:'link',from:'a',to:'b',label:'about'}));
  const s=materialize(run(log)),items=library(s,review(s));
  const view=grouped(items,{...initial,view:'Timeline',oldest:true});
  assert.deepEqual(view.labels,['2023-01','2024-01','Undated']);assert.deepEqual(view.rows('').map(e=>e.id),['b','a','c']);
  assert.equal(grouped(items,{...initial,view:'Timeline',byAdded:true}).groups.get('Undated')?.length,2);
  const topics=grouped(items,{...initial,view:'Topics'});assert.equal(topics.rows('Photosynthesis')[0],topics.rows('Cell division')[0]);
  assert.equal(grouped(items,{...initial,view:'Deadlines'}).rows('Completed')[0].id,'a');
  assert.equal(items.get('b')?.links[0].id,'a');assert.equal(items.get('a')?.links.length,1);
});
test('only a clear document header can supply a printed date; never a deadline',()=>{
  for(const text of ['Date: 2026-09-04','Date: September 4, 2026','Lesson date: 4 Sep 2026','Issued: 2026/9/4']) {
    const a=library(materialize(add(node('a',text,{scanned:'2026-10-01'})))).get('a')!;
    assert.equal(a.date,new Date(2026,8,4,12).getTime());assert.equal(a.source,'Printed');assert.equal(a.due,null);
  }
  for(const text of ['Date: 03/04/2026','Due date: 2026-09-04','Date: 2026-02-30','Date: 2026-01-01\nDate: 2026-01-02','On September 4, 2026','Date: Marching 4, 2026']) {
    const a=library(materialize(add(node('a',text,{scanned:'2026-10-01'})))).get('a')!;
    assert.equal(a.source,'Scanned',text);
  }
});
