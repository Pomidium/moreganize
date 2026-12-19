import assert from 'node:assert/strict';
export default async function(page){
  page.setDefaultTimeout(9000);
  await page.waitForSelector('canvas.interactive');
  await page.evaluate(()=>{
    localStorage.setItem('mg.guide.v3',JSON.stringify({at:'review',skipped:['account']}));
    window.moreganize.commit('user',[{op:'set',node:'app',field:'keep-me',value:'here'}]);
  });
  await page.evaluate(async()=>{await window.moreganize.ensureSaved('Check');await navigator.serviceWorker.ready;});
  await page.goto(new URL('?setup=sync',page.url()).href);
  await page.waitForSelector('.guide[open] [data-line=account] [data-mode=login]');await page.click('[data-mode=login]');await page.waitForSelector('[name=password]');
  assert.equal(await page.title(),'Sync your work · Moreganize');
  assert.equal(await page.$('[name=setup]'),null);
  assert.equal(await page.evaluate(()=>window.moreganize.now().state.fields.get('app').get('keep-me')),'here');
  assert.equal(new URL(page.url()).search,'');
  await page.click('.guide header button');await page.reload();await page.waitForSelector('canvas.interactive');
  assert.equal(await page.$('.guide'),null);
  await page.goto(new URL('?setup=ai',page.url()).href);
  await page.waitForSelector('.guide[open] [data-line=key] [name=ai-key]');
  assert.equal(new URL(page.url()).search,'');
  assert.equal(await page.evaluate(()=>window.moreganize.now().state.fields.get('app').get('keep-me')),'here');
  const release=await page.$eval('html',el=>el.dataset.release);
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await page.evaluate(async()=>{
    localStorage.setItem('mg.settings',JSON.stringify({model:'gpt-6.3-astra',key:'fixture-only'}));
    const root=location.origin+'/';
    for(const name of await caches.keys()){
      const cache=await caches.open(name);
      if(await cache.match(root))await cache.put(root,new Response('<h1>Old cached build</h1>',{headers:{'Content-Type':'text/html'}}));
    }
  });
  // Even the ordinary bookmark must open the deployed app, not the stale shell.
  await page.goto(new URL('/',page.url()).href);
  await page.waitForSelector('canvas.interactive');
  assert.equal(await page.$eval('html',el=>el.dataset.release),release);
  await page.goto(new URL('/?setup=models',page.url()).href);
  await page.waitForSelector('.test-astra');
  assert.equal(await page.$eval('html',el=>el.dataset.release),release);
  assert.equal(await page.evaluate(()=>window.moreganize.now().state.fields.get('app').get('keep-me')),'here');
  assert.equal(new URL(page.url()).pathname,'/');
  console.log('PASS: direct setup, preserved work, fresh Astra test bypasses stale offline shell');
}
