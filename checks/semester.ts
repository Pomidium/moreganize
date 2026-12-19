// Run: node checks/semester.ts [--holdout|--validation] [--strokes-only] [--misses]. No answer IDs enter search.
import assert from 'node:assert/strict';
import {append,materialize,pen} from '../kernel/log.ts';
import {buildIndex,find} from '../kernel/find.ts';
import {recallPapers} from '../kernel/paperRecall.ts';
import {review} from '../kernel/learn.ts';
import {isPaper} from '../kernel/library.ts';
import {visualQuery} from '../kernel/visual.ts';
const validation=process.argv.includes('--validation');
const blind=process.argv.includes('--holdout')||validation;
const {semester}=await import(validation?'./semester-validation.ts':blind?'./semester-holdout.ts':'./semester-practice.ts') as typeof import('./semester-practice.ts');
const {events,cases,now,board}=semester();
const input=process.argv.includes("--strokes-only")?events.map(e=>e.op==="set"&&e.field.startsWith("markup:")&&e.value?{...e,value:JSON.stringify({points:[[1,1,0.5]],size:2,color:"#000000"})}:e):events;
const log=append(new Map(),...input),initial=materialize(log);
const associations=review(initial), emit=pen('filing',events.length+1);
const state=materialize(append(log,...associations.ops.map(op=>emit('agent',op))));
const ix=buildIndex(state);
const papers=[...state.nodes.values()].filter(isPaper);
assert.ok(papers.length>=500);assert.equal(cases.length,100);
assert.equal(new Set(cases.map(c=>c.target)).size,100);
const stats=new Map<string,number[]>();const times:number[]=[];
for(const {q,anchor,previous,target,group} of cases){
  const n=state.nodes.get(target);assert.ok(n&&isPaper(n));
  const start=performance.now();
  const visual=visualQuery(previous?.length&&/^(?:no[, ]+)?(?:the|that) .{0,40}\bone\b/i.test(q)?'sheet '+q:q);
  const r=recallPapers(state,q,{board,now,anchor,previous,associations});
  // Cannot score pixel-only routes on text fixtures; count as misses, not exclusions.
  const ids=visual?[]:r?r.choices.map(c=>c.id):find(state,ix,{words:q.replace(/^(?:please )?(?:pull up|bring up|show me|retrieve|open|find)(?: my| the)?\s+/i,''),limit:6}).map(c=>c.id);
  times.push(performance.now()-start);
  const rank=ids.indexOf(target)+1,direct=!!r?.direct&&!visual;
  for(const key of [group,'ALL']){
    const a=stats.get(key)??[0,0,0,0,0,0];a[0]++;if(rank===1)a[1]++;if(rank&&rank<=3&&(!direct||rank===1))a[2]++;if(direct)a[3]++;if(direct&&rank!==1)a[4]++;if(visual)a[5]++;stats.set(key,a);
  }
  if(!blind&&process.argv.includes('--misses')&&(!rank||rank>3||direct&&rank!==1))console.log(`${group} ${visual?'visual':!r?'fallback':direct?'wrong':rank} ${q} | ${n.title} ${n.text.slice(0,80).replace(/\n/g,' ')} | ${state.nodes.get(ids[0])?.title??'-'} ${anchor?state.nodes.get(anchor)?.title:''}`);
}
times.sort((a,b)=>a-b);
console.log(validation?'validation':blind?'holdout':'practice',papers.length,'p95 ms',Math.ceil(times[94]),'group: total, first, visible top 3, direct, wrong direct, visual');
for(const [key,a] of stats)console.log(key,...a);
