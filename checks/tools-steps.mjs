// node checks/shot.mjs checks/tools-steps.mjs
import assert from 'node:assert/strict';
export default async function(page,shot) {
  page.setDefaultTimeout(5000);
  const click = async selector => { await page.waitForSelector(selector); await page.click(selector); };
  const tools = () => click('.tools-trigger');
  await tools(); await shot('tools');
  await click('.tools .tool-actions button:first-child');
  await page.type('.tools input','Math');
  await click('.papers button:first-child'); await click('.tools form .go');
  await page.waitForSelector('.paper-grid .excalidraw');
  await click('.pager button:last-child');
  await page.waitForFunction(()=>document.querySelector('.pager .n')?.textContent==='2 / 2');
  await tools(); await click('.papers button:nth-child(2)'); await click('.tools button.plain');
  await page.waitForSelector('.paper-lined .excalidraw'); await shot('lined');
  await tools(); await click('.tools .tool-actions button:nth-child(2)');
  await page.type('.calc input','6*7'); await page.keyboard.press('Enter');
  assert.equal(await page.$eval('.calc input',e=>e.value),'42');
  await click('.calc .row button:last-child');
  await tools(); await click('.tools .tool-actions button:last-child');
  await page.type('.tools input','Study tracker');
  await page.type('.part input','Review');
  await click('.tools form > button');
  await page.select('.part + .part select','count');
  await page.type('.part + .part input','Chapters');
  await shot('builder'); await click('.tools form .go');
  await click('.custom-tool input'); await click('[aria-label="Increase Chapters"]');
  await page.reload({ waitUntil:'networkidle0' });
  await page.waitForSelector('.paper-lined .excalidraw');
  await tools(); await click('.tools .library-item:last-child');
  await page.waitForSelector('.custom-tool');
  assert.ok(await page.$eval('.custom-tool input',e=>e.checked));
  assert.equal(await page.$eval('.custom-tool output',e=>e.value),'1');
  await page.evaluate(()=>window.moreganize.world.ui('settings'));
  await page.waitForSelector('[aria-label="Thinking level"]');
  await page.select('[aria-label="Thinking level"]','high');
  assert.equal(await page.evaluate(()=>window.moreganize.settings().thinking),'high');
  console.log('PASS: graph and lined paper, page navigation, calculator, custom tool, persistence and thinking level');
}
