import assert from 'node:assert/strict';
export default async function(page){
  page.setDefaultTimeout(5000);
  await page.setViewport({width:375,height:700,hasTouch:true});
  await page.click('.guide-body[data-line=account] button');
  const submit=async name=>{
    await page.click('.account-entry .go');
    await page.waitForSelector('.account-entry [role=alert]');
    assert.equal(await page.evaluate(()=>document.activeElement.name),name);
  };
  assert.equal(await page.$('[name=setup]'),null);
  assert.equal(await page.$eval('[data-mode=login]',e=>e.getAttribute('aria-pressed')),'true');
  await page.tap('[data-mode=create]');
  await page.type('[name=name]','bad name');await submit('name');
  await page.$eval('[name=name]',e=>e.value='study');await submit('password');
  await page.type('[name=password]','long example');await submit('repeat');
  await page.type('[name=repeat]','long example');await submit('setup');
  await page.tap('.setup-code summary');
  assert.match(await page.$eval('.setup-code',e=>e.innerText),/Moreganize Sync Setup.command/);
  await page.type('[name=setup]','cp1.school');await submit('setup');
  assert.match(await page.$eval('.account-entry [role=alert]',e=>e.innerText),/school imports/);
  await page.click('.account-entry [type=checkbox]');
  assert.equal(await page.$eval('[name=password]',e=>e.type),'text');
  assert.equal(await page.$eval('[name=setup]',e=>e.type),'password');
  await page.click('[data-mode=login]');
  assert.equal(await page.$('.account [name=setup]'),null);
  console.log('PASS welcome to signup, inline errors, password visibility and code-free sign-in');
}
