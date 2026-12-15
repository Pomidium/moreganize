// Compare the visible strokes with stored events, including across a canvas teardown.
import assert from 'node:assert/strict';
export default async function(page) {
  // Undo/redo first changes Excalidraw, then the debounced journal. Wait for
  // agreement, not an arbitrary sleep. Keep the immediate teardown cases below.
  const saved = expected => page.waitForFunction(ids => {
    const fields = window.moreganize.now().state.fields.get('board:home');
    const ink = [...fields ?? []].filter(([k,v]) => k.startsWith('ink:') && v).map(([k]) => k.slice(4)).sort();
    return JSON.stringify(ink) === JSON.stringify(ids);
  }, {timeout:5000}, expected);
  const stroke = async () => {
    await page.evaluate(() => window.moreganize.canvas.setActiveTool({type:'freedraw'}));
    await page.mouse.move(450,360);
    await page.mouse.down();
    await page.mouse.move(510,405,{steps:8});
    await page.mouse.up();
  };
  const ink = () => page.evaluate(() => {
    const fields = window.moreganize.now().state.fields.get('board:home');
    return [...fields ?? []].filter(([k,v]) => k.startsWith('ink:') && v).map(([k]) => k.slice(4)).sort();
  });
  const scene = () => page.evaluate(() => window.moreganize.canvas.getSceneElements().map(e => e.id).sort());
  await stroke();
  const first = await scene();
  assert.equal(first.length,1);
  await saved(first);
  assert.deepEqual(await ink(),first);
  const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
  for (const redo of [false,true]) {
    await page.keyboard.down(modifier);
    if (redo) await page.keyboard.down('Shift');
    await page.keyboard.press('z');
    if (redo) await page.keyboard.up('Shift');
    await page.keyboard.up(modifier);
    const expected = redo ? first : [];
    await saved(expected);
    assert.deepEqual(await scene(),expected);
    assert.deepEqual(await ink(),expected);
  }
  await stroke();
  const last = await scene();
  await page.evaluate(() => document.querySelector('[aria-label=Graph]').click());
  await saved(last);
  assert.equal(last.length,2);
  assert.deepEqual(await ink(),last);
  await page.reload({waitUntil:'networkidle0'});
  assert.deepEqual(await scene(),last);

  await page.click('.tools-trigger');
  await page.click('.tools .tool-actions button:first-child');
  await page.type('.tools input','Ink pages');
  await page.click('.tools form .go');
  await page.waitForSelector('.paper-lined canvas.interactive');
  await stroke();
  const one = await scene();
  assert.equal(one.length,1);
  await page.evaluate(() => document.querySelector('.pager button:last-child').click());
  await page.waitForFunction(() => document.querySelector('.pager .n')?.textContent==='2 / 2' && document.querySelector('canvas.interactive'));
  assert.deepEqual(await scene(),[]);
  await page.click('[aria-label="previous page"]');
  await page.waitForFunction(() => document.querySelector('.pager .n')?.textContent==='1 / 2' && document.querySelector('canvas.interactive'));
  assert.deepEqual(await scene(),one);
  assert.deepEqual(await ink(),last);
  const original = await page.evaluate(async () => {
    const m = window.moreganize, key = 'ink:' + m.now().state.fields.get('app').get('board');
    await m.putBlob(key,'{broken');
    return key;
  });
  await page.reload({waitUntil:'networkidle0'});
  assert.deepEqual(await scene(),one);
  assert.equal(await page.evaluate(key => window.moreganize.getBlob(key), original),'{broken');
  console.log('PASS: undo, redo, immediate Graph and notebook switches, reload, unreadable original preserved');
}
