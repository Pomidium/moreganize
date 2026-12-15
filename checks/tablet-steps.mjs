// DEVICE=1 node checks/shot.mjs checks/tablet-steps.mjs
// Same cloud fixture as the account test. Device backups must not require the Mac launcher.
import {interceptSync} from './account-steps.mjs';
import assert from 'node:assert/strict';
export default async function(page,shot) {
  assert.equal(new URL(page.url()).hostname,'127.0.0.1');
  page.setDefaultTimeout(7500);
  const pause = () => new Promise(r=>setTimeout(r,350));
  const resize = async (width,height) => { await page.setViewport({width,height,hasTouch:true,deviceScaleFactor:2}); await pause(); };
  const tap = async sel => { await page.waitForSelector(sel,{visible:true}); await page.tap(sel); };
  const account = async () => { await tap('.tools-trigger'); await tap('.tools .row.spread .label + button'); };
  const copy = () => page.evaluate(()=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('moreganize-accounts-v1');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result, get=db.transaction('encrypted').objectStore('encrypted').get('study');
      get.onerror=()=>reject(get.error);
      get.onsuccess=()=>{db.close();resolve({revision:get.result.revision,data:[...new Uint8Array(get.result.data)]});};
    };
  }));
  await interceptSync(page,async()=>Buffer.from((await copy()).data));
  const saved = () => page.waitForFunction(()=>document.querySelector('.account [role=status]')?.textContent.startsWith('Synced'));
  const requests=[];
  page.on('request',req=>{if(req.url().includes('/__moreganize/')) requests.push(req.url());});
  await resize(820,1180); await account(); await shot('device-login');await tap('[data-mode=create]'); await shot('device-create');
  await page.type('[name=name]','study'); await page.type('[name=password]','example account'); await page.type('[name=repeat]','example account');
  assert.equal(await page.$('[name=setup]'),null);
  await tap('.account form .go'); await saved();
  assert.match(await page.$eval('.registration-ok',e=>e.innerText),/Account created.*study/s);
  assert.match(await page.$eval('.next-device',e=>e.innerText),/Your board is synced.*Sign in/s);
  const initial=await copy();
  await page.evaluate(()=>window.moreganize.commit('user',[{op:'set',node:'app',field:'tablet',value:'saved'}]));
  await pause(); await saved(); assert.notEqual((await copy()).revision,initial.revision); await shot('device-saved');
  await page.reload({waitUntil:'networkidle0'}); await tap('button[aria-label="Sign in"]');
  assert.match(await page.$eval('.registration-ok',e=>e.innerText),/Signed out/);
  assert.equal(await page.$eval('[name=name]',e=>e.value),'study');
  await page.type('[name=password]','example account'); await tap('.account form .go'); await saved();
  assert.equal(await page.$eval('.account h3',e=>e.innerText),'Signed in as study');
  assert.equal(await page.$('.registration-ok'),null);
  assert.deepEqual(requests,[]);
  await tap('.account .btn.plain'); await tap('.tools-trigger'); await tap('.tool-actions .go');
  await page.type('.tools form input','World history and geography'); await tap('.tools form .go');
  await page.waitForSelector('.pager');
  for(const [w,h] of [[1366,1024],[1024,768],[768,1024],[507,1024],[375,1024]]) {
    await resize(w,h);
    await tap('.tool-dock [aria-label="Due"]'); await pause();
    const bad=await page.evaluate(()=>{
      const errors=[];
      const bar=document.querySelector('.top.own').getBoundingClientRect();
      for(const button of document.querySelectorAll('.top.own button, .panel.due button, .ask form button')) {
        const r=button.getBoundingClientRect();
        if (button.matches(".append-page") && !button.getClientRects().length && innerWidth<=530) continue; // Next page also appends on compact screens.

        if (r.width<44 || r.height<44 || r.x<0 || r.right>innerWidth || r.bottom>innerHeight) errors.push([button.textContent,r.toJSON()]);
      }
      const panel=document.querySelector('.panel.due')?.getBoundingClientRect();
      if(!panel || panel.top<bar.bottom || panel.bottom>document.querySelector('.ask').getBoundingClientRect().top) errors.push(['panel',bar.toJSON(),panel?.toJSON()]);
      return errors;
    });
    assert.deepEqual(bad,[],`${w}x${h}: ${JSON.stringify(bad)}`);
    if(w===507 || w===1024) await shot(`device-${w}`);
    await tap('.panel.due button.plain');
  }
  await resize(1024,768); await account();
  // Simulate the separate Safari visual viewport when a software keyboard opens.
  await page.evaluate(()=>{
    Object.defineProperty(visualViewport,'height',{configurable:true,value:350});
    Object.defineProperty(visualViewport,'offsetTop',{configurable:true,value:72});
    visualViewport.dispatchEvent(new Event('resize'));
  });
  await pause();
  const rect = await page.$eval('.account .box',e=>e.getBoundingClientRect().toJSON());
  assert.ok(rect.y>=72 && rect.bottom<=422,JSON.stringify(rect));
  console.log('PASS: local tablet account, autosave, reload, sign-in, touch sizes and panel bounds at five widths, simulated keyboard viewport');
}
