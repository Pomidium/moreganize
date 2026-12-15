import {test} from 'node:test';
import assert from 'node:assert/strict';
import {append,materialize,pen,untagOp,type Node,type Op} from './log.ts';
import {library} from './library.ts';
import {capture,membership,organize} from './organizer.ts';

const clock=new Date(2026,8,20,15).getTime();
const p=pen('organizer');
const stateOf=(ops:Op[])=>materialize(append(new Map(),...ops.map(op=>p('user',op))));
const groups=(ops:Op[],at=clock)=>organize(stateOf(ops),at).groups;

test('no empty captures or projects, overlapping contexts share one original',()=>{
  assert.deepEqual(capture('x','  ',clock),[]);assert.deepEqual(membership(['x'],' '),[]);
  const ops=[...capture('x','  Call home ',clock),...membership(['x'],'Vacation'),...membership(['x'],'家族')];
  const g=groups(ops);assert.equal(g.get('Inbox')![0].title,'Call home');
  assert.equal(g.get('Project Vacation')![0],g.get('Project 家族')![0]);
  const h=groups([...ops,...membership(['x'],' VACATION ',true)]);
  assert.equal(h.has('Project Vacation'),false);assert.equal(h.get('Project 家族')!.length,1);
});

test('local day boundary, waiting and completed work, missing date',()=>{
  const ops:Op[]=[];
  for(const [i,d] of [clock-86400000,new Date(2026,8,20,23,59,59,999).getTime(),new Date(2026,8,21).getTime(),NaN,clock].entries()){
    const node=String(i);ops.push(...capture(node,node,clock),{op:'set',node,field:'due',value:String(d)},{op:'set',node,field:'workflow',value:'Waiting'});
  }
  ops.push({op:'set',node:'4',field:'done',value:'1'});
  const g=groups(ops);assert.deepEqual(g.get('Today')!.map(i=>i.id),['0','1']);assert.equal(g.get('Waiting')!.length,4);assert.equal(g.get('Done')!.length,1);
});

test('implicit workflow: adding a project keeps pending undated work in Inbox and dated work in Next',()=>{
  const undated:Node={id:'u1',kind:'note',title:'Buy stamps',text:'',meta:{}};
  const dated:Node={id:'d1',kind:'note',title:'Submit form',text:'',meta:{due:String(clock+86400000*2)}};
  const filed:Node={id:'s1',kind:'scan',title:'Lab handout',text:'',meta:{}};
  const dismissed:Node={id:'x1',kind:'note',title:'Old notice',text:'',meta:{}};

  const ops:Op[]=[
    {op:'add',node:undated},
    {op:'add',node:dated},
    {op:'add',node:filed},
    {op:'tag',node:'s1',tag:'course/biology'},
    {op:'add',node:dismissed},
    {op:'set',node:'x1',field:'dismissed',value:'1'},
    ...membership(['u1','d1'],'Errands'),
  ];
  const g=groups(ops);
  assert.deepEqual(g.get('Inbox')!.map(i=>i.id),['u1']);
  assert.deepEqual(g.get('Next')!.map(i=>i.id),['d1']);
  assert.deepEqual(g.get('Reference')!.map(i=>i.id).sort(),['s1','x1']);
  assert.deepEqual(g.get('Project Errands')!.map(i=>i.id).sort(),['d1','u1']);
});

test('notebook sheets contribute pageTitle, section, and typed Excalidraw text (no binary/deleted/stroke data) with live invalidation',()=>{
  const penNb=pen('nb');
  let log=append(
    new Map(),
    penNb('source',{op:'add',node:{id:'nb1',kind:'notebook',title:'Field Journal',text:'',meta:{}}}),
    penNb('source',{op:'add',node:{id:'pg1',kind:'board',title:'Page 1',text:'',meta:{notebook:'nb1'}}},'sheet1'),
    penNb('user',{op:'set',node:'pg1',field:'pageTitle',value:'Glacier Observations'},'sheet1'),
    penNb('user',{op:'set',node:'pg1',field:'section',value:'Alpine Survey'},'sheet1'),
    penNb('user',{
      op:'set',node:'pg1',field:'ink:t1',
      value:JSON.stringify({id:'t1',type:'text',text:'Moraine ridge\nmeasurements',isDeleted:false}),
    },'inkAdd'),
    penNb('user',{
      op:'set',node:'pg1',field:'ink:tDeleted',
      value:JSON.stringify({id:'tDeleted',type:'text',text:'DeletedSecretWord',isDeleted:true}),
    },'sheet1'),
    penNb('user',{
      op:'set',node:'pg1',field:'ink:tCard',
      value:JSON.stringify({id:'tCard',type:'text',text:'CardLabelOnly',isDeleted:false,customData:{node:'other'}}),
    },'sheet1'),
    penNb('user',{
      op:'set',node:'pg1',field:'ink:stroke1',
      value:JSON.stringify({id:'stroke1',type:'freedraw',points:[[1,2],[3,4]],isDeleted:false}),
    },'sheet1'),
    penNb('user',{
      op:'set',node:'pg1',field:'ink:img1',
      value:JSON.stringify({id:'img1',type:'image',fileId:'f1',dataURL:'data:image/png;base64,AAAA1234BBBB',isDeleted:false}),
    },'sheet1'),
    penNb('user',{op:'set',node:'pg1',field:'ink:bad',value:'{not valid json'},'sheet1'),
  );

  const nbSearch=(l:typeof log)=>organize(materialize(l),clock).groups.get('All items')!.find(i=>i.id==='nb1')!.search;
  const s1=nbSearch(log);
  assert.ok(s1.includes('glacier observations'));
  assert.ok(s1.includes('alpine survey'));
  assert.ok(s1.includes('moraine ridge measurements'));
  assert.ok(!s1.includes('deletedsecretword'));
  assert.ok(!s1.includes('cardlabelonly'));
  assert.ok(!s1.includes('freedraw'));
  assert.ok(!s1.includes('aaaa1234bbbb'));

  // Edit ink text -> parent notebook search updates
  log=append(log,penNb('user',{
    op:'set',node:'pg1',field:'ink:t1',
    value:JSON.stringify({id:'t1',type:'text',text:'Updated crevasse depth',isDeleted:false}),
  },'inkEdit'));
  const s2=nbSearch(log);
  assert.ok(s2.includes('updated crevasse depth'));
  assert.ok(!s2.includes('moraine ridge'));

  // Revert edit -> previous ink text restored
  log=append(log,penNb('user',{op:'revert',batch:'inkEdit'}));
  const s3=nbSearch(log);
  assert.ok(s3.includes('moraine ridge measurements'));
  assert.ok(!s3.includes('updated crevasse depth'));

  // Revert entire sheet -> sheet text disappears from parent notebook
  log=append(log,penNb('user',{op:'revert',batch:'sheet1'}),penNb('user',{op:'revert',batch:'inkAdd'}));
  const s4=nbSearch(log);
  assert.ok(!s4.includes('glacier observations'));
  assert.ok(!s4.includes('moraine ridge'));
});

test('preserves alias/subject/tag/topic/unit/chapter/links/reason/suggestion parity with library()',()=>{
  const penLib=pen('parity');
  const a:Node={
    id:'a',kind:'scan',title:'Original Title',
    text:'Unit 4 Chapter 9: titration and limiting reactant notes',
    meta:{name:'chem-lab-04.pdf',sender:'prof@school.test',location:'Lab 204',date:'2026-09-01'},
  };
  const b:Node={id:'b',kind:'handwriting',title:'Scratch',text:'Handwritten alias keyword zephyr',meta:{}};
  let log=append(
    new Map(),
    penLib('source',{op:'add',node:a}),
    penLib('source',{op:'add',node:b}),
    penLib('user',{op:'set',node:'a',field:'title',value:'Titration Lab'}),
    penLib('user',{op:'set',node:'a',field:'about',value:'Chemistry acid-base lab'}),
    penLib('user',{op:'set',node:'a',field:'added',value:String(clock-5000)}),
    penLib('user',{op:'set',node:'a',field:'due',value:String(clock+3600000)}),
    penLib('user',{op:'tag',node:'a',tag:'course/chemistry'}),
    penLib('user',{op:'tag',node:'a',tag:'topic/lab-safety'}),
    penLib('user',{op:'set',node:'b',field:'ask',value:'course/physics course/math'}),
    penLib('user',{op:'link',from:'a',label:'attached-to',to:'b'},'linkBatch'),
  );

  const st=materialize(log);
  const lib=library(st,undefined,clock);
  const org=organize(st,clock);
  const orgA=org.groups.get('All items')!.find(i=>i.id==='a')!;
  const orgB=org.groups.get('All items')!.find(i=>i.id==='b')!;
  const libA=lib.get('a')!;
  const libB=lib.get('b')!;

  assert.equal(orgA.title,libA.title);
  assert.deepEqual(orgA.subjects,libA.subjects);
  assert.deepEqual(orgA.topics,libA.topics);
  assert.equal(orgA.unit,libA.unit);
  assert.equal(orgA.chapter,libA.chapter);
  assert.equal(orgA.date,libA.date);
  assert.equal(orgA.source,libA.source);
  assert.equal(orgA.added,libA.added);
  assert.equal(orgA.due,libA.due);
  assert.equal(orgA.status,libA.status);
  assert.deepEqual(orgA.links,libA.links);
  assert.equal(orgA.reason,libA.reason);
  assert.equal(orgB.suggestion,libB.suggestion);
  assert.deepEqual(orgB.links,libB.links);

  // Alias / metadata / tag / subject / handwriting retrieval
  for(const token of ['titration lab','chem-lab-04.pdf','prof@school.test','lab 204','acid-base','course/chemistry','chemistry','lab safety']){
    assert.ok(orgA.search.includes(token),`expected search to include ${token}`);
  }
  assert.ok(orgB.search.includes('zephyr'));

  // Invalidate on untag (userUntagged) and link revert
  log=append(
    log,
    penLib('user',untagOp(log,'b','course/physics')),
    penLib('user',{op:'revert',batch:'linkBatch'}),
  );
  const st2=materialize(log);
  const org2=organize(st2,clock);
  const orgA2=org2.groups.get('All items')!.find(i=>i.id==='a')!;
  const orgB2=org2.groups.get('All items')!.find(i=>i.id==='b')!;
  assert.equal(orgB2.suggestion,'course/math');
  assert.deepEqual(orgA2.links,[]);
  assert.deepEqual(orgB2.links,[]);
});

test('clock invalidation across due timestamp and midnight (forward and backward) and project casing',()=>{
  const penClk=pen('clk');
  const dueToday=new Date(2026,8,20,16,0,0,0).getTime();
  const dueTomorrow=new Date(2026,8,21,10,0,0,0).getTime();
  let log=append(
    new Map(),
    ...capture('t1','Afternoon task',clock).map(op=>penClk('user',op,'b1')),
    penClk('user',{op:'set',node:'t1',field:'due',value:String(dueToday)},'b1'),
    ...membership(['t1'],'Vacation').map(op=>penClk('user',op,'b1')),
    ...capture('t2','Tomorrow task',clock).map(op=>penClk('user',op,'b2')),
    penClk('user',{op:'set',node:'t2',field:'due',value:String(dueTomorrow)},'b2'),
    ...membership(['t2'],'VACATION').map(op=>penClk('user',op,'b2')),
  );
  const st=materialize(log);

  // At 15:00: t1 is Today, t2 is This week; both share canonical 'Vacation'
  const r1=organize(st,clock);
  assert.equal(r1.groups.get('All items')!.find(i=>i.id==='t1')!.status,'Today');
  assert.equal(r1.groups.get('All items')!.find(i=>i.id==='t2')!.status,'This week');
  assert.deepEqual(r1.groups.get('Today')!.map(i=>i.id),['t1']);
  assert.ok(r1.groups.has('Project Vacation'));
  assert.deepEqual(r1.groups.get('Project Vacation')!.map(i=>i.id).sort(),['t1','t2']);

  // At 16:00:00.000 (exact due): still Today
  const rAtDue=organize(st,dueToday);
  assert.equal(rAtDue.groups.get('All items')!.find(i=>i.id==='t1')!.status,'Today');

  // At 16:00:00.001 (1ms past due): transitions to Overdue on SAME state object
  const rPastDue=organize(st,dueToday+1);
  assert.equal(rPastDue.groups.get('All items')!.find(i=>i.id==='t1')!.status,'Overdue');
  assert.ok(rPastDue.groups.get('All items')!.find(i=>i.id==='t1')!.search.includes('overdue'));

  // Backward clock jump back to 15:00 -> reverts to Today (no stale cache)
  const rBack=organize(st,clock);
  assert.equal(rBack.groups.get('All items')!.find(i=>i.id==='t1')!.status,'Today');

  // Cross midnight to next day 09:00 -> t2 becomes Today and enters Today group
  const nextMorning=new Date(2026,8,21,9,0,0,0).getTime();
  const rNextDay=organize(st,nextMorning);
  assert.equal(rNextDay.groups.get('All items')!.find(i=>i.id==='t2')!.status,'Today');
  assert.deepEqual(rNextDay.groups.get('Today')!.map(i=>i.id),['t1','t2']);

  // Revert t1 -> project canonical casing updates to 'VACATION' for t2
  log=append(log,penClk('user',{op:'revert',batch:'b1'}));
  const rRev=organize(materialize(log),clock);
  assert.equal(rRev.groups.has('Project Vacation'),false);
  assert.equal(rRev.groups.has('Project VACATION'),true);
  assert.deepEqual(rRev.groups.get('Project VACATION')!.map(i=>i.id),['t2']);
});
