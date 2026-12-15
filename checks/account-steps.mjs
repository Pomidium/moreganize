// node checks/shot.mjs checks/account-steps.mjs — real local storage, isolated account directory.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
export default async function(first,shot) {
  const dir = process.env.MOREGANIZE_ACCOUNTS_DIR;
  assert.ok(dir, 'Run through checks/shot.mjs with an isolated account directory');
  const open = async page => {
    await interceptSync(page, () => stored().subarray(64),page===first);
    page.setDefaultTimeout(7000);
    await page.click('.main-menu-trigger'); await page.waitForSelector('.dropdown-menu-item');
    await page.evaluate(()=>[...document.querySelectorAll('.dropdown-menu-item')].find(b=>b.textContent.includes('Account ·')).click());
    await page.waitForSelector('.account');
  };
  const saved = page => page.waitForFunction(()=>document.querySelector('.account [role=status]')?.textContent.startsWith('Synced'));
  const login = async (page,password) => {
    await page.type('.account [name=password]',password);
    await page.click('.account form .go');
  };
  const newProfile = async () => {
    const context=await first.browser().createBrowserContext();
    const page=await context.newPage();
    await page.evaluateOnNewDocument(()=>localStorage.setItem('mg.setup.seen','2'));
    await page.goto(first.url(),{waitUntil:'networkidle0'});
    await open(page);
    return page;
  };
  const verify = async page => assert.deepEqual(await page.evaluate(async()=>{
    const m=window.moreganize,s=m.now().state, f=[...s.nodes.values()].find(n=>n.meta.name==='Calculus.txt');
    return [s.fields.get('app').get('test-edit'),s.fields.get('app').get('resume-test'),await (await m.getBlob(f.id)).text()];
  }),['edited','offline','slope and tangent']);
  await first.evaluate(()=>window.moreganize.bringFile(new File(['slope and tangent'],'Calculus.txt',{type:'text/plain'})));
  await open(first); await first.click('[data-mode=create]'); await shot('local-account');
  await first.type('.account [name=name]','student');
  await first.type('.account [name=repeat]','example only 123');
  assert.equal(await first.$('[name=school]'),null);
  assert.equal(await first.$('[name=setup]'),null);
  await login(first,'example only 123');await first.waitForSelector('.account [role=alert]');
  assert.equal(await first.evaluate(()=>localStorage.getItem('mg.vault.owner')),null);
  assert.match(await first.$eval('.account [role=alert]',e=>e.innerText),/All three accounts/);
  await first.click('.account form .go');
  await saved(first);
  const stored = () => readFileSync(join(dir,'student.vault'));
  assert.ok(!stored().includes('Calculus.txt'));
  await first.evaluate(()=>window.moreganize.commit('user',[{op:'set',node:'app',field:'test-edit',value:'edited'}]));
  await first.waitForFunction(()=>document.querySelector('.account [role=status]').textContent.startsWith('Save pending'));
  await saved(first);
  // Losing access to the launcher must not permanently disable sync.
  await first.setOfflineMode(true);
  try {
    await first.evaluate(()=>window.moreganize.commit('user',[{op:'set',node:'app',field:'resume-test',value:'offline'}]));
    await first.waitForSelector('.account [role=alert]');
    assert.match(await first.$eval('.account [role=alert]',el=>el.textContent),/launcher/i);
  } finally { await first.setOfflineMode(false); }
  await saved(first);
  console.log('PASS: automatic save and sync resumed after losing the Mac launcher');
  const second=await newProfile();
  await second.click('[data-mode=login]');
  await second.type('.account [name=name]','student');
  await login(second,'incorrect password'); await second.waitForSelector('.account [role=alert]');
  assert.equal(await second.evaluate(()=>window.moreganize.now().state.nodes.size),0);
  await second.$eval('[name=password]',e=>e.value='');
  await login(second,'example only 123'); await saved(second); await verify(second);
  await second.click('.account .row:nth-of-type(2) button:first-child'); await saved(second);
  await second.click('.account .row:nth-of-type(2) button:last-child');
  await second.waitForSelector('.account form');
  await second.browserContext().close();
  const third=await newProfile();
  await third.click('[data-mode=file]');
  await third.$eval('[name=file]',(input,bytes)=>{
    const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(bytes)],'backup.mgz')); input.files=data.files;
  },[...stored().subarray(64)]);
  await login(third,'example only 123'); await third.waitForSelector('.account [role=status]'); await verify(third);
  await third.browserContext().close();
  await first.bringToFront();
  await first.click('.account .row:nth-of-type(2) button:first-child');
  await first.waitForSelector('.account [role=alert]');
  assert.match(await first.$eval('.account [role=alert]',e=>e.textContent),/Another window/);
  console.log('PASS: cloud signup refusal, no school signup prompt, Mac cache, autosave, wrong password, new profile file and edit restore, sign-out, portable import and concurrent save protection');
}

export async function interceptSync(page,header,full=false) {
  await page.setRequestInterception(true);
  page.on('request',async req=>{
    const url=new URL(req.url());
    if(!url.host.startsWith('moreganize-board-sync-')) return req.continue();
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST','access-control-allow-headers':'Authorization,Content-Type,X-Board-Name'};
    if(req.method()==='OPTIONS')return req.respond({status:204,headers});
    if(url.pathname==='/header')return req.respond({status:200,headers,body:await header()});
    if(url.pathname==='/create' && full){full=false;return req.respond({status:429,headers});}
    return req.respond({status:200,headers,body:url.pathname==='/changes'?'[]':''});
  });
}
