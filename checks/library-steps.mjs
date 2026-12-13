import assert from 'node:assert/strict';
export default async function(page,shot){
  const open=async()=>{await page.tap('.library-trigger');await page.waitForSelector('.library');};
  const filed=()=>page.evaluate(()=>window.moreganize.whenFiled());
  const text=()=>page.$eval('.library',e=>e.innerText);
  const tab=async name=>{const b=await page.$(`.library nav button::-p-text(${name})`);await b.tap();await page.waitForFunction(name=>document.querySelector('.library nav [aria-pressed=true]')?.textContent===name,{},name);};
  await open();assert.match(await text(),/first file/);
  await page.evaluate(()=>{
    const m=window.moreganize;m.enableSemantic(false);
    m.commit('source',[
      ...[['a','Unit 2 Chapter 10','mitosis spindle anaphase'],['b','Workshop','parabola discriminant'],['c','Personal','current events'],['d','Project','mitosis spindle anaphase']].map(([id,title,text],i)=>({op:'add',node:{id,title,text,kind:'scan',meta:{date:`2025-02-0${i+1}`,...(i?{}:{due:String(Date.now()+3600000)})}}})),
      {op:'link',from:'c',to:'a',label:'about'}]);
  });
  await filed();await page.waitForSelector('[data-item=a]');
  assert.match(await text(),/Biology/);await shot('library');
  await page.select('.library [aria-label=Unit]','2');
  assert.equal((await page.$$('.library article')).length,1);
  await tab('Timeline');await page.select('[aria-label="Group dates by"]','day');assert.match(await text(),/Feb 1, 2025/);
  await tab('Topics');assert.match(await text(),/Cell division/);
  await tab('Deadlines');assert.equal((await page.$$('.library article')).length,1);
  await tab('Relationships');assert.match(await text(),/about/);
  await tab('Subjects');
  await page.click('[data-item=c] footer button');await page.type('.file-under input','History');await page.keyboard.press('Enter');await filed();
  assert.match(await text(),/History/);await page.click('.library-notice button');await filed();assert.doesNotMatch(await text(),/History/);
  for(const width of [820,375]){
    await page.setViewport({width,height:820,hasTouch:true,deviceScaleFactor:1});
    await tab('Timeline');await shot('library'+width);
    assert.ok(await page.$eval('.library-results',e=>e.scrollWidth===e.clientWidth&&e.clientHeight>200));
    if(width===375){await page.tap('.filter-trigger');await page.waitForSelector('[aria-label=\"Date source\"]',{visible:true});await page.tap('.filter-trigger');}
    await tab('Subjects');
  }
  await page.tap('.library header button:last-child');await page.waitForSelector('.library',{hidden:true});
  await page.reload({waitUntil:'networkidle0'});await open();await filed();assert.match(await text(),/Biology/);
  console.log('PASS: empty, live import, subject, unit, timeline, topics, deadlines, relationships, correction, Undo, tablet, phone and reload');
}
