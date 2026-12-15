import assert from 'node:assert/strict';
export default async function(page){
  page.setDefaultTimeout(5000);
  await page.setViewport({width:375,height:700,hasTouch:true});
  await page.click('.guide .advance');await page.click('[data-mode=create]');await page.waitForSelector('.guide .account-entry');
  const submit=async name=>{
    await page.click('.account-entry .go');
    await page.waitForSelector('.account-entry [role=alert]');
    assert.equal(await page.evaluate(()=>document.activeElement.name),name);
  };
  assert.equal(await page.$('[name=setup]'),null);
  assert.equal(await page.$eval('[data-mode=create]',e=>e.getAttribute('aria-pressed')),'true');
  await page.tap('[data-mode=create]');
  await page.type('[name=name]','bad name');await submit('name');
  await page.$eval('[name=name]',e=>e.value='study');await submit('password');
  await page.type('[name=password]','long example');await submit('repeat');
  await page.type('[name=repeat]','long example');
  assert.doesNotMatch(await page.$eval('.guide',e=>e.innerText),/invitation|code|owner|Mac/i);
  await page.click('.account-entry [type=checkbox]');
  assert.equal(await page.$eval('[name=password]',e=>e.type),'text');
  await page.click('[data-mode=login]');
  assert.equal(await page.$('.account [name=setup]'),null);
  console.log('PASS welcome to signup, inline errors, password visibility and code-free sign-in');
}
