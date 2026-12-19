// FIRST=1 node checks/shot.mjs checks/guide-steps.mjs
import assert from 'node:assert/strict';
export default async function(page,shot){
  page.setDefaultTimeout(7500);
  await page.setUserAgent('Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1');
  await page.setViewport({width:820,height:1180,hasTouch:true});
  await page.evaluateOnNewDocument(()=>Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5}));
  const reload=()=>page.reload({waitUntil:'networkidle0'});
  await reload();
  const tap=async sel=>{await page.waitForSelector(sel,{visible:true});await page.tap(sel);};
  const advance=()=>tap('.guide .advance');
  const step=async id=>{
    await page.waitForSelector(`.guide[open] [data-line=${id}]`);
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.app')).getPropertyValue('--visible-height')===`${innerHeight}px`);
    assert.equal(await page.$eval('[aria-current=step]',e=>e.dataset.step),id);
    assert.equal(await page.$('.setup'),null);
    assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.guide-frame,.guide footer button,.guide-body')].every(e=>{
      const b=e.getBoundingClientRect();return b.left>=0 && b.right<=innerWidth+1 && b.top>=0 && b.bottom<=innerHeight+1 && e.scrollWidth<=e.clientWidth+1;
    })));
  };
  await step('home');await shot('guide-ipad');await advance();await step('account');
  await shot('sync-start');await tap('[data-mode=login]');await tap('[data-mode=create]');await step('account');
  await advance();await step('key');await shot('guide-ai');await advance();await step('google');await tap('.guide footer .plain');await step('key');await advance();await step('google');await advance();await step('first');await tap('.guide header button');await reload();
  assert.equal(await page.$('.guide'),null);
  await tap('[aria-label=Settings]');await page.waitForSelector('.setup');assert.equal(await page.$('.guide'),null);
  await tap('.sheet .row button.plain');await tap('[aria-label=Setup]');await step('first');
  assert.equal(await page.$$eval('.guide nav [data-mark=skipped]',els=>els.length),4);
  const [chooser]=await Promise.all([page.waitForFileChooser(),tap('.guide-body button')]);await chooser.cancel();await step('first');
  await page.evaluate(()=>{const dt=new DataTransfer();dt.items.add(new File(['Study notes'],'Notes.txt',{type:'text/plain'}));const el=document.querySelector('input[multiple]');el.files=dt.files;el.dispatchEvent(new Event('change',{bubbles:true}));});
  assert.equal(await page.$('form.box'),null,'imports should not ask for a description');await page.waitForSelector('.guide [data-line=first][data-mark=done]');
  await tap('.guide footer .plain');await step('google');await advance();await step('first');
  await page.setViewport({width:1180,height:820,hasTouch:true});await step('first');await advance();
  await page.waitForSelector('.guide-review');assert.equal(await page.$$eval('.guide-review',els=>els.length),3);
  await shot('guide-review');await advance();await reload();assert.equal(await page.$('.guide'),null);
  await tap('[aria-label=Setup]');await tap('.guide-review');await step('account');
  await page.setViewport({width:375,height:700,hasTouch:true});await step('account');await tap('[data-step=key]');await step('key');
  console.log('PASS: iPad Home Screen, account return, skip, resume after reload, separate settings, cancel, actual file import, back, review and small screen');
}
