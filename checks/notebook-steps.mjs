import { swipe } from './flip.mjs';
import assert from 'node:assert/strict';
export default async function(page,shot) {
  page.setDefaultTimeout(5500);
  const wait = ms=>new Promise(r=>setTimeout(r,ms));
  const paper = n=>page.waitForFunction(n=>document.querySelector('.pager .n')?.textContent.startsWith(n+' /') && document.querySelector('.notebook canvas.interactive'),{},n);
  const ids = ()=>page.evaluate(()=>window.moreganize.canvas.getSceneElements().map(e=>e.id));
  await page.setViewport({width:1180,height:820,hasTouch:true});
  await page.click('.tools-trigger'); await page.click('.tools .tool-actions button:nth-child(3)');
  await page.type('.tools form input','Lab board'); await page.click('.tools form .go');
  await page.waitForFunction(()=>document.querySelector('.board-heading .title')?.textContent==='Lab board');
  await page.click('.tools-trigger'); await page.click('.tools .tool-actions button:first-child');
  await page.type('.tools form input','Field notes'); await page.click('.tools form .go'); await paper(1);
  await wait(350);
  await page.mouse.move(490,333);await page.mouse.down();await page.mouse.move(530,400,{steps:8});await page.mouse.move(610,290,{steps:8});await page.mouse.up();
  const first=await ids();assert.equal(first.length,1);
  await page.click('[aria-label="next page"]');await paper(2);assert.deepEqual(await ids(),[]);
  await swipe(page,'.pager',-95);await paper(3);
  await page.keyboard.press('PageUp');await paper(2);
  await page.keyboard.press('PageDown');await paper(3);
  await page.keyboard.press('PageUp');await paper(2);
  await page.click('.back-board'); await page.waitForSelector('.cover-page',{visible:true});await wait(500);await shot('nb-cover');
  assert.equal(await page.$eval('.board-heading .title',e=>e.textContent),'Lab board');
  await page.click('.cover-turns button:first-child'); await page.waitForSelector('.cover-page canvas');await shot('nb-preview');
  await page.click('.cover-page'); await paper(1);await wait(400);assert.deepEqual(await ids(),first);
  await page.setViewport({width:375,height:820,hasTouch:true});await wait(500);await shot('nb-phone');
  const visible=await page.evaluate(()=>{
    const c=window.moreganize.canvas,s=c.getAppState(),e=c.getSceneElements()[0];
    const x=(e.x+s.scrollX)*s.zoom.value;
    return x>0 && x<s.width;
  });
  assert.ok(visible,'rotating the notebook lost sight of the ink');
  await page.tap('[aria-label="next page"]');await paper(2);assert.equal(await page.$eval('.pager .n',e=>e.textContent),'2 / 3');
  console.log('PASS: separate board, placed cover, automatic page growth, flip on board, reopen ink and existing next page');
}
