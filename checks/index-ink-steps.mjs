import assert from 'node:assert/strict';
export default async function(page,shot){
  page.setDefaultTimeout(6500);
  const tap=async s=>{await page.waitForSelector(s,{visible:true});await page.tap(s);};
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  await tap('.tools-trigger');await tap('.tools .tool-actions button:first-child');
  await page.type('.tools form input','Chemistry journal');await tap('.tools form .go');await page.waitForSelector('.notebook canvas.interactive');await wait(450);
  for(const x of [460,680]){
    await page.mouse.move(x,350);await page.mouse.down();await page.mouse.move(x+35,400,{steps:8});await page.mouse.move(x+90,300,{steps:10});await page.mouse.up();
  }
  await wait(450);
  await shot("ink-original");const original=await page.evaluate(()=>window.moreganize.canvas.getSceneElements().map(e=>e.id));assert.equal(original.length,2);
  await tap('.tools-trigger');await tap('.index-writing');await page.waitForSelector('.index-ink img');
  await page.waitForFunction(()=>document.querySelector('.index-ink img').naturalWidth>0);await shot('index-preview');
  await page.type('.index-ink textarea','Vinegar titration lab observations, phenolphthalein at the endpoint, including equivalence curves');await tap('.index-ink .go');
  await page.waitForSelector('.index-ink',{hidden:true});await tap('[aria-label="next page"]');await wait(500);
  await page.reload({waitUntil:'networkidle0'});await tap('.library-trigger');await page.type('.library input[type=search]','equivalence');await tap('.library-title');await tap('.original-writing');
  await page.waitForFunction(()=>document.querySelector('.pager .n')?.textContent.startsWith('1 / 2'));
  await wait(600);assert.deepEqual(await page.evaluate(()=>window.moreganize.canvas.getSceneElements().map(e=>e.id)),original);
  await page.evaluate(()=>{
    const m=window.moreganize;m.saveSettings({...m.settings(),key:'simulated'});
    window.images=[];m.world.complete=async ask=>{window.images.push(ask.messages[0].image.data);return {text:'Vinegar titration'};};
  });
  await tap('.tools-trigger');await tap('.index-writing');await page.waitForSelector('.index-ink img');
  assert.equal(await page.evaluate(()=>window.images.length),0);
  await tap('.index-ink button::-p-text(Transcribe with AI)');
  await page.waitForFunction(()=>document.querySelector('.index-ink textarea').value==='Vinegar titration');
  assert.ok(await page.evaluate(()=>window.images.length===1&&document.querySelector('.index-ink img').src.split(',')[1]===window.images[0]));
  await tap('.index-ink .plain');
  assert.equal(await page.evaluate(()=>[...window.moreganize.now().state.nodes.values()].filter(n=>n.kind==='handwriting').length),1);
  console.log('PASS: notebook writing preview, local description, full-text search, reload, jump to original page and exact strokes');
}
