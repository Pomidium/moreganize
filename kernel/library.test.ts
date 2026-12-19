import {test} from 'node:test';
import assert from 'node:assert/strict';
import {append,materialize,pen,untagOp,type Node} from './log.ts';
import {review,correction} from './learn.ts';
import {grouped,initial,isPaper,isUnreadable,library,paperType} from './library.ts';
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
test('papers filter separates scans, PDFs, and images from non-paper items and computes class counts',()=>{
  const nodes:Node[]=[
    {id:'s1',kind:'scan',title:'Mitosis lab',text:'mitosis spindle anaphase',meta:{type:'image/jpeg',scanned:'2026-09-01'}},
    {id:'p1',kind:'file',title:'Titration guide',text:'titration pH equivalence point',meta:{name:'lab.pdf',type:'application/pdf',pages:'4'}},
    {id:'i1',kind:'file',title:'Board photo',text:'parabola discriminant vertex',meta:{name:'board.JPG',type:'image/jpeg'}},
    {id:'t1',kind:'file',title:'Notes.txt',text:'mitosis spindle anaphase',meta:{name:'notes.txt',type:'text/plain'}},
    {id:'a1',kind:'assignment',title:'Lab report',text:'',meta:{course:'Biology',due:'1800000000000'}},
    {id:'e1',kind:'email',title:'Syllabus update',text:'chemistry syllabus',meta:{course:'Chemistry'}},
  ];
  assert.equal(paperType(nodes[0]),'scan');
  assert.equal(paperType(nodes[1]),'pdf');
  assert.equal(paperType(nodes[2]),'image');
  assert.equal(isPaper(nodes[3]),false);
  assert.equal(isPaper(nodes[4]),false);
  assert.equal(isPaper(nodes[5]),false);
  const s=materialize(run(add(...nodes)));
  const items=library(s,review(s));
  assert.equal(items.get('p1')?.pages,4);
  const allView=grouped(items,initial);
  assert.equal(allView.counts.total,6);
  assert.equal(allView.counts.papers,3);
  assert.deepEqual(allView.classes.map(c=>[c.name,c.count,c.papers]),[
    ['Algebra',1,1],
    ['Biology',3,1],
    ['Chemistry',2,1],
  ]);
  assert.deepEqual(grouped(items,{...initial,papers:true,query:'BIOLOGY anaphase'}).rows('').map(e=>e.id),['s1']);
  const papersView=grouped(items,{...initial,papers:true});
  assert.deepEqual(papersView.rows('').map(e=>e.id).sort(),['i1','p1','s1']);
  assert.deepEqual(grouped(items,{...initial,papers:true,subject:'Biology'}).rows('').map(e=>e.id),['s1']);
});
test('unreadable and unfiled sheets surface in review queue and clear once described and filed',()=>{
  const nodes:Node[]=[
    {id:'ok',kind:'scan',title:'Lab 1',text:'mitosis spindle anaphase',meta:{type:'image/jpeg'}},
    {id:'blank',kind:'scan',title:'Scan Sep 4',text:' . | ',meta:{type:'image/jpeg'}},
    {id:'locked',kind:'file',title:'Locked handout',text:'',meta:{name:'handout.pdf',type:'application/pdf',course:'Chemistry',index:'Could not index this PDF.'}},
    {id:'unfiled',kind:'scan',title:'Field trip form',text:'bring signed permission slip on friday',meta:{type:'image/jpeg'}},
    {id:'assign',kind:'assignment',title:'Quiz 1',text:'',meta:{course:'Biology'}},
  ];
  assert.equal(isUnreadable(nodes[1]),true);
  assert.equal(isUnreadable({...nodes[1],text:'VA Va Vo Vo Va Ve Ve Ve'}),true);
  assert.equal(isUnreadable(nodes[2]),true);
  assert.equal(isUnreadable(nodes[3]),false);
  assert.equal(isUnreadable(nodes[4]),false);
  const log=run(add(...nodes));
  const s=materialize(log);
  const items=library(s,review(s));
  assert.equal(items.get('ok')?.needsReview,false);
  assert.equal(items.get('blank')?.unreadable,true);
  assert.equal(items.get('blank')?.needsReview,true);
  assert.equal(items.get('locked')?.unreadable,true);
  assert.equal(items.get('locked')?.needsReview,true);
  assert.equal(items.get('locked')?.indexError,'Could not index this PDF.');
  assert.equal(items.get('unfiled')?.unreadable,false);
  assert.equal(items.get('unfiled')?.needsReview,true);
  assert.equal(items.get('assign')?.needsReview,false);
  const rev=grouped(items,{...initial,papers:true,review:true});
  assert.deepEqual(rev.rows('').map(e=>e.id).sort(),['blank','locked','unfiled']);
  assert.equal(rev.counts.unreadable,2);
  assert.equal(rev.counts.unfiled,2);
  // Describing the unreadable scan resolves both readability and subject filing
  const fixed=materialize(run(append(log,...correction(s,'blank','Biology mitosis spindle lab').map(op=>p('user',op)))));
  const fixedItems=library(fixed,review(fixed));
  assert.equal(fixedItems.get('blank')?.unreadable,false);
  assert.equal(fixedItems.get('blank')?.needsReview,false);
  assert.deepEqual(fixedItems.get('blank')?.subjects,['Biology']);
  assert.deepEqual(grouped(fixedItems,{...initial,papers:true,review:true}).rows('').map(e=>e.id).sort(),['locked','unfiled']);
});
