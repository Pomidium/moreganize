import assert from 'node:assert/strict';
export default async function(page){
  page.setDefaultTimeout(7000);
  const tap=async s=>{await page.waitForSelector(s,{visible:true});await page.tap(s);};
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  await page.evaluate(()=>{
    const m=window.moreganize;m.saveSettings({...m.settings(),key:'simulated',model:'test'});
    window.reads=[];m.world.complete=ask=>new Promise(resolve=>window.reads.push({ask,reply:text=>resolve({text})}));
    const delay=window.setTimeout;window.setTimeout=(fn,ms,...args)=>delay(fn,ms===15000?900:ms,...args);
  });
  const write=async x=>{
    await page.mouse.move(x,350);await page.mouse.down();await page.mouse.move(x+35,400,{steps:8});await page.mouse.move(x+90,300,{steps:10});await page.mouse.up();await wait(180);
  };
  const toggle=async()=>{await tap('.tools-trigger');await tap('.auto-writing input');await tap('.tools .row.spread button');};
  const count=()=>page.evaluate(()=>window.reads.length);
  const reply=async(i,text)=>{await page.evaluate((i,text)=>window.reads[i].reply(text),i,text);await wait(220);};
  const notes=()=>page.evaluate(()=>[...window.moreganize.now().state.nodes.values()].filter(n=>n.kind==='handwriting').map(n=>[n.text,n.meta.location]));
  await tap('.tools-trigger');await tap('.tools .tool-actions button:first-child');
  await page.type('.tools form input','Lab notes');await tap('.tools form .go');await page.waitForSelector('.notebook canvas.interactive');await wait(450);
  await write(420);await wait(1500);assert.equal(await count(),0);
  await toggle();await write(550);await write(700);
  await page.waitForFunction(()=>window.reads.length===1);
  await write(630);await reply(0,'Old text');assert.deepEqual(await notes(),[]);
  await tap('[aria-label="next page"]');await page.waitForFunction(()=>window.reads.length===2);
  await reply(1,'Vinegar titration');assert.deepEqual(await notes(),[['Vinegar titration','Lab notes · Page 1']]);
  await write(430);await page.waitForFunction(()=>window.reads.length===3);
  await toggle();await reply(2,'Cancelled');assert.equal((await notes()).length,1);
  await write(540);await wait(1500);assert.equal(await count(),3);
  await tap('[aria-label="previous page"]');await wait(500);await toggle();await write(475);
  await page.waitForFunction(()=>window.reads.length===4);await reply(3,'Revised notes');
  assert.deepEqual(await notes(),[['Revised notes','Lab notes · Page 1']]);
  await page.reload({waitUntil:'networkidle0'});assert.equal((await notes()).length,1);
  console.log('PASS: opt-in, coalesced edits, stale reply ignored, page turn, disabling cancels in-flight save, reload');
}
