// Chrome can generate Pencil events and insert native text, not run iPadOS Scribble.
import assert from 'node:assert/strict';
export default async function(page) {
  page.setDefaultTimeout(5000);
  const cdp=await page.createCDPSession();
  const input='.ask input[aria-label="your request"]';
  const rect=sel=>page.$eval(sel,e=>e.getBoundingClientRect().toJSON());
  const pause=()=>new Promise(r=>setTimeout(r,160));
  const clear=()=>page.$eval(input,el=>{el.focus();el.select();document.execCommand('delete');el.blur();});
  await page.evaluate(()=>{
    window.cancelled=false;
    document.addEventListener('pointerdown',e=>{if(e.target.closest('.ask input')) window.cancelled ||= e.defaultPrevented;});
  });
  for (const [width,height] of [[1180,820],[820,1180],[507,820],[375,820]]) {
    await page.setViewport({width,height,deviceScaleFactor:2,hasTouch:true});await pause();
    const original=await rect(input), button=await rect('.ask .go');
    assert.equal(original.height,44);
    await page.$eval(input,el=>{window.original=el;});
    for(const type of ['mousePressed','mouseReleased']) await cdp.send('Input.dispatchMouseEvent',{
      type, x:original.left+42,y:original.top+22,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1,pointerType:'pen',force:0.6});
    await pause();
    const grown=await rect(input);
    assert.ok(grown.height>=90 && grown.bottom===original.bottom,JSON.stringify(grown));
    assert.equal(await page.$('.handpad,[aria-label="write by hand"]'),null);
    assert.ok(await page.$eval(input,el=>!window.cancelled && document.activeElement===el && el===window.original && el.type==='text'));
    await cdp.send('Input.insertText',{text:'biology'});
    assert.equal(await page.$eval(input,e=>e.value),'biology');
    assert.equal((await rect('.ask .go')).top,button.top);
    assert.ok(await page.$eval('.ask form',el=>el.scrollWidth<=el.clientWidth+1));
    await page.$eval(input,el=>el.blur());assert.equal((await rect(input)).height,44);
    assert.equal(await page.$eval(input,e=>e.value),'biology');
    await clear(); await page.type(input,'cells');
    assert.equal((await rect(input)).height,grown.height);
    await page.keyboard.press('Enter');await page.waitForSelector('.ask .status');
    await page.click('.ask [aria-label="dismiss"]');await clear();
    console.log('PASS',width,height,'native field',original.height,'→',grown.height,'→ 44; no pad, native insertion and keyboard submit');
  }
  await page.type(input,'chemistry');
  await page.evaluate(()=>{
    Object.defineProperty(visualViewport,'height',{configurable:true,value:340});
    Object.defineProperty(visualViewport,'offsetTop',{configurable:true,value:32});
    visualViewport.dispatchEvent(new Event('resize'));
  });
  await pause();const bar=await rect('.ask form');assert.ok(bar.bottom<=372 && bar.top>=32);
  await page.click('.ask .go');await page.waitForSelector('.ask .status');
  console.log('PASS software keyboard bounds and submit button');
}
