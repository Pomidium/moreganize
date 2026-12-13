import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assignmentSets,deadlineChanges,sourceUpdate} from './assignments.ts';
import {append,pen,materialize,type Node,type Op} from './log.ts';
import {reminders} from './rules.ts';
const p=pen('assignments');
const make=(id:string,kind:string,title:string,text='',course=''):Node=>({id,kind,title,text,meta:{course}});
const task=make('task','assignment','Lab 3: Vinegar titration','Measure acidity with phenolphthalein','Chemistry');
const add=(...nodes:Node[])=>nodes.map(node=>p('source',{op:'add',node}));
const state=(...nodes:Node[])=>materialize(append(new Map(),...add(task,...nodes)));
test('assignment evidence: mail, worksheet and note, not same-subject noise, conflicts or a different lab',()=>{
  const s=state(make('e','email','Vinegar titration moved'),make('s','scan','Photo','Vinegar acidity phenolphthalein'),make('n','note','Titration of vinegar'),make('x','file','Chemistry lab report','','Chemistry'),make('y','announcement','Vinegar titration','','Biology'),make('z','email','Lab 4 Vinegar titration'));
  const m=assignmentSets(s).get('task')!;
  assert.deepEqual(m.map(x=>x.id).sort(),['e','n','s']);assert.ok(m.every(x=>x.suggested));assert.equal(s.edges.length,0);
});
test('ambiguous assignment titles abstain; explicit attachment beats guess; dismissal, confirmation and undo survive replay',()=>{
  const sheet=make('s','scan','Vinegar titration');
  const rival={...task,id:'other'};
  assert.deepEqual(assignmentSets(state(sheet,rival)).get('task'),[]);
  const base=append(new Map(),...add(task,sheet));
  const read=(...ops:Op[])=>assignmentSets(materialize(append(base,...ops.map(op=>p('user',op,'action'))))).get('task');
  const link:Op={op:'link',from:'s',to:'task',label:'for-assignment'};
  assert.deepEqual(read({op:'set',node:'s',field:'dismiss:task',value:'1'}),[]);
  assert.equal(read(link)?.[0].suggested,false);assert.equal(read({...link,label:'attached-to'})?.length,1);
  const log=append(base,p('user',link,'confirm'),p('user',{op:'revert',batch:'confirm'}));
  assert.equal(assignmentSets(materialize(log)).get('task')?.[0].suggested,true);
});
test('added, changed and removed dates create one acknowledgeable notice, keep local snooze and do not duplicate reminders',()=>{
  const dated={...task,meta:{...task.meta,due:'1800000000000'}};
  const later={...task,meta:{...task.meta,due:'1801000000000'}};
  let log=append(new Map(),...add(task),p('user',{op:'set',node:'task',field:'due',value:'1800500000000'}));
  for(const [from,to] of [[task,dated],[dated,later],[later,task]]){
    log=append(log,...sourceUpdate(from,to).map(op=>p('source',op)));
    const s=materialize(log),changes=deadlineChanges(s);
    assert.equal(changes.length,1);assert.equal(changes[0].after,to.meta.due??'');assert.equal(changes[0].local,'1800500000000');
    assert.equal(Object.values(reminders(s,1,100)).flat().length,1);
    log=append(log,p('user',{op:'set',node:'task',field:'deadlineChange',value:''}));assert.deepEqual(deadlineChanges(materialize(log)),[]);
  }
});
import {deadlineHints,pendingHints} from './assignments.ts';
test('a message about a changed deadline is evidence, never a date write, and old, denied or reviewed changes stay quiet',()=>{
  const s=state(make('e','email','Vinegar titration','The deadline has been extended to Friday.'),make('no','email','Vinegar titration','No new deadline.'));
  const hints=deadlineHints(s,assignmentSets(s));assert.equal(hints.length,1);
  assert.equal(pendingHints(s,hints).length,1);assert.equal(s.nodes.get('task')!.meta.due,undefined);
  s.fields.set('task',new Map([['seenUpdate:e',hints[0].quote]]));assert.deepEqual(pendingHints(s,hints),[]);
  s.fields.clear();s.nodes.get('e')!.meta.date='1000000000000';assert.deepEqual(pendingHints(s,hints),[]);
});
test('Classroom links identify the exact assignment across account prefixes but not similar IDs',()=>{
  const t={...task,meta:{link:'https://classroom.google.com/c/xyz/a/work12/details'}};
  const s=materialize(append(new Map(),...add(t,make('mail','email','Updated','See https://classroom.google.com/u/1/c/xyz/a/work12?authuser=1'),make('other','email','Updated','https://classroom.google.com/c/xyz/a/work123/details'))));
  assert.deepEqual(assignmentSets(s).get('task')?.map(m=>m.id),['mail']);
});
import {tomorrowAssignments} from './assignments.ts';
test('tomorrow starts at local midnight, without late, closed, snoozed or following-day work',()=>{
  const tasks=['evening','midnight','today','later','done','dismissed','snoozed'].map((id,i)=>({...task,id,meta:{due:String(new Date(2026,2,i===2?7:i===3?9:8,i===0?22:0).getTime())}}));
  const s=materialize(append(new Map(),...add(...tasks),...['done','dismissed','snoozed'].map(node=>p('user',{op:'set',node,field:node==='snoozed'?'due':node,value:'1'}))));
  assert.deepEqual(tomorrowAssignments(s,new Date(2026,2,7,18).getTime()),['midnight','evening']);
});
