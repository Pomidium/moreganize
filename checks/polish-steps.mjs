// FIRST=1 node checks/shot.mjs checks/polish-steps.mjs
import assert from 'node:assert/strict';
export default async function(page, shot) {
  page.setDefaultTimeout(6000);
  await shot('first-board');
  await page.click('.guide .advance');
  await page.click('[data-step=first]');
  const [chooser] = await Promise.all([page.waitForFileChooser(), page.click('.guide [data-line=first] button')]);
  await chooser.cancel();await page.click('.guide header button');
  await page.evaluate(() => {
    const dt = new DataTransfer();
    for (const name of ['one','bad','two']) {
      const f = new File([name + ' biology'], name+'.txt', {type:'text/plain'});
      dt.items.add(f);
    }
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function() { return this.name === 'bad.txt' ? Promise.reject(Error('Read failed')) : read.call(this); };
    document.querySelector('canvas.interactive').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));
  });
  await page.waitForSelector('.status.err');
  assert.match(await page.$eval('.status',e=>e.textContent),/2 cards.*bad.txt/);
  const positions = () => page.evaluate(() => {
    const s=window.moreganize.now().state;
    return [...s.nodes.keys()].map(id=>s.fields.get(id)?.get('at:board:home'));
  });
  const before = await positions();
  assert.equal(new Set(before).size,2);
  await page.type('.ask input','#kind/file'); await page.keyboard.press('Enter');
  await page.waitForSelector('.matches button:nth-child(2)');
  assert.deepEqual(await positions(),before);
  await page.click('.matches button');
  await page.waitForSelector('.panel a[download]');
  await page.click('.panel.right button.plain');
  await page.setViewport({width:390,height:844,hasTouch:true});
  await page.waitForSelector('.top.own');
  await page.click('.tool-dock [aria-label="Due"]');
  await page.click('.due > button');
  await page.type('.new-reminder input','Read chapter 3');
  await shot('reminder-small');
  await page.click('.new-reminder .go');
  await page.waitForSelector('.due .tick input');
  await page.click('.due .tick input');
  await page.waitForSelector('.due .empty');
  await page.click('.status button:first-child');
  await page.waitForSelector('.due .tick input');
  await page.reload({waitUntil:'networkidle0'});
  assert.equal(await page.evaluate(()=>[...window.moreganize.now().state.nodes.values()].filter(n=>n.title==='Read chapter 3').length),1);
  console.log('PASS welcome picker, partial import, tag search, preserved layout, download link, reminder, done, undo, reload');
}
