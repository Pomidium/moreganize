// Use delayed local replies: no handwriting leaves the browser.
import assert from 'node:assert/strict';
export default async function(page) {
  await page.evaluate(() => {
    const m = window.moreganize;
    m.saveSettings({...m.settings(),key:'simulated'});
    window.reads = [];
    m.world.complete = () => new Promise(resolve => window.reads.push(text => resolve({text})));
    document.addEventListener('pointerdown', e => { window.lastPointer = e.pointerId; }, true);
  });
  const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
  const cdp = await page.createCDPSession();
  const pen = (type,x,y) => cdp.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1,pointerType:'pen',force:0.6});
  // Use a non-request field: only those still open the transcription pad.
  await page.click('.main-menu-trigger');
  await page.waitForSelector('.dropdown-menu-item');
  await page.evaluate(()=>[...document.querySelectorAll('.dropdown-menu-item')].find(b=>b.textContent.includes('Settings')).click());
  const field = '[aria-label="Fast model"]';
  await page.waitForSelector(field);
  await page.$eval(field,el=>el.scrollIntoView({block:'center'}));
  const open = async () => {
    const [x,y] = await page.$eval(field, el => {const r=el.getBoundingClientRect(); return [r.x+50,r.y+20];});
    await pen('mousePressed',x,y); await pen('mouseReleased',x,y); await page.waitForSelector('.surface');
  };
  const count = () => page.evaluate(() => window.reads.length);
  const reply = async (index,text) => { await page.evaluate((i,t) => window.reads[i](t),index,text); await wait(80); };
  const value = () => page.$eval(field,e=>e.value);
  await open();
  const [x,y] = await page.$eval('.surface',el=>{const r=el.getBoundingClientRect(); return [r.x+80,r.y+80];});
  const down = () => pen('mousePressed',x,y);
  const write = async () => { await down(); await pen('mouseMoved',x+30,y+35); await pen('mouseReleased',x+30,y+35); };
  await down(); await wait(600); await pen('mouseMoved',x+2,y+1); await pen('mouseReleased',x+2,y+1);
  await wait(1450); assert.equal(await count(),0);
  await down(); await pen('mouseMoved',x+50,y);
  await page.evaluate(()=>document.querySelector('.surface').dispatchEvent(new PointerEvent('pointercancel',{pointerId:window.lastPointer,pointerType:'pen',bubbles:true})));
  await pen('mouseReleased',x+50,y); await wait(1450); assert.equal(await count(),0);
  await write(); await wait(1450); assert.equal(await count(),1);
  await down(); await reply(0,'stale'); assert.equal(await value(),''); assert.ok(await page.$('.surface'));
  await pen('mouseMoved',x+20,y+30); await pen('mouseReleased',x+20,y+30); await wait(1450);
  assert.equal(await count(),2); await reply(1,'real-words'); assert.equal(await value(),'real-words'); await page.click('.handpad button:last-child'); await wait(100);
  await open(); await write(); await wait(1450); await page.click('.handpad button:first-child'); await reply(2,'cleared');
  assert.equal(await value(),'real-words'); assert.ok(await page.$('.surface'));
  await write(); await wait(1450); await page.click('.handpad button:last-child'); await reply(3,'closed');
  assert.equal(await value(),'real-words'); assert.equal(await page.$('.surface'),null);
  console.log('PASS: hold, cancellation, delayed reply during writing, fresh reply, Clear and Close');
}
