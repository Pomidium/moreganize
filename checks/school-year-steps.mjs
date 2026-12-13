import assert from 'node:assert/strict';
export default async function(page){
 page.setDefaultTimeout(60000);
 const stats=await page.evaluate(async()=>{
  const m=window.moreganize;m.enableSemantic(false);
  const subjects=['Biology','Physics','English','Chemistry','History'];
  const rows=Array.from({length:5000},(_,i)=>({op:'add',node:{id:'sample:'+i,kind:'file',title:'Handout '+i,text:'Class notes and worksheet exercises. '+(i===4129?'sarsaparilla':'Lesson '+i),meta:{course:subjects[i%5]}}}));
  const start=performance.now();m.commit('source',rows);
  await m.whenFiled();const filing=Math.round(performance.now()-start);
  const timed=[];
  for(let i=0;i<50;i++){
   const t=performance.now();m.commit('user',[{op:'set',node:'board:test',field:'ink:stroke'+i,value:String(i)}]);timed.push(performance.now()-t);
  }
  timed.sort((a,b)=>a-b);
  return {count:m.now().state.nodes.size,filing,p95commit:timed[47],bytes:(await m.exportDatabase()).size};
 });
 console.log(stats);assert.equal(stats.count,5000);
 await page.reload({waitUntil:'networkidle0'});
 await page.waitForFunction(()=>window.moreganize?.now().state.nodes.size===5000);
 await page.type('.ask input','sarsaparilla');await page.keyboard.press('Enter');await page.waitForSelector('.matches button');
 assert.match(await page.$eval('.matches button',b=>b.textContent),/4129/);
 assert.equal(await page.evaluate(()=>window.moreganize.now().state.fields.get('board:test').size),50);
 console.log('PASS: 5000 synthetic document records, filing, 50 edits, database export, reload and retrieval');
}
