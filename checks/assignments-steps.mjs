import assert from 'node:assert/strict';
export default async function(page,shot){
  page.setDefaultTimeout(5000);
  await page.evaluate(()=>{
    const m=window.moreganize;m.enableSemantic(false);
    const due=String(Date.now()+864000000);
    m.commit('source',[
      ...[['a','assignment','Vinegar titration'],['b','email','Vinegar titration moved'],['c','scan','Vinegar titration worksheet'],['d','file','Chemistry']].map(([id,kind,title])=>({op:'add',node:{id,title,kind,text:'',meta:id==='a'?{due,course:'Chemistry'}:{}}})),
      {op:'set',node:'a',field:'deadlineChange',value:JSON.stringify([String(Number(due)-86400000),due])}]);
  });
  const wait=async s=>page.waitForSelector(s,{visible:true});
  const tap=async s=>{await wait(s);await page.tap(s);};
  await tap('.nudge .say');await wait('.deadline-changes');
  assert.match(await page.$eval('.deadline-changes',e=>e.innerText),/Deadline changed/);
  await tap('.deadline-changes button:last-child');await page.waitForSelector('.deadline-changes',{hidden:true});
  await tap('.panel.due .row button');await tap('.library-trigger');await tap('.library nav button::-p-text(Assignments)');
  const suggestions='.assignment-materials [aria-label="Not this assignment"]';await wait(suggestions);
  assert.equal((await page.$$(suggestions)).length,2);await tap('.assignment-materials .btn');
  const txt=()=>page.$eval('.assignment-materials',e=>e.innerText);assert.match(await txt(),/Confirmed/);
  await tap(suggestions);assert.equal((await page.$$(suggestions)).length,0);
  await tap('.library-notice button');await wait(suggestions);await shot('assignment-set');
  await page.reload({waitUntil:'networkidle0'});await page.setViewport({width:375,height:820,hasTouch:true,deviceScaleFactor:1});
  await tap('.library-trigger');await tap('.library nav button::-p-text(Assignments)');await wait(suggestions);
  assert.match(await txt(),/Confirmed/);await shot('assignment-phone');
  await tap('.assignment-materials .btn::-p-text(Unlink)');assert.doesNotMatch(await txt(),/Confirmed/);
  assert.equal(await page.$('.nudge'),null);
  await page.tap('.library header button:last-child');
  await page.evaluate(()=>window.moreganize.commit('source',[{op:'add',node:{id:'new-post',kind:'announcement',title:'Vinegar titration',text:'The deadline has been extended to Monday.',meta:{course:'Chemistry'}}}]));
  await page.evaluate(()=>window.moreganize.whenFiled());
  await tap('.nudge .say');await wait('.deadline-changes');
  assert.match(await page.$eval('.deadline-changes',e=>e.innerText),/extended to Monday/);
  await tap('.deadline-changes .acts button:last-child');await page.waitForSelector('.deadline-changes',{hidden:true});
  console.log('PASS: deadline alert, acknowledge, assignment suggestions, link, dismiss, undo, reload, unlink and mobile');
}
