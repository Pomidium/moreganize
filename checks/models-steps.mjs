import assert from 'node:assert/strict';
export default async function(page) {
  page.setDefaultTimeout(6000);
  const sent=[];
  await page.setRequestInterception(true);
  page.on('request',req=>{
    if(!req.url().startsWith('https://ai.test/')) return req.continue();
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
    if(req.method()==='OPTIONS') return req.respond({status:204,headers});
    if(req.url().endsWith('/models')) return req.respond({headers,body:JSON.stringify({data:[{id:'deep'},{id:'cheap'}]})});
    const body=JSON.parse(req.postData()); sent.push([body.model,body.reasoning_effort]);
    return req.respond({headers,body:JSON.stringify({choices:[{message:{content:'ready'}}]})});
  });
  await page.evaluate(()=>window.moreganize.saveSettings({...window.moreganize.settings(),provider:'openai',baseUrl:'https://ai.test/v1',key:'test',model:'old'}));
  await page.click('.main-menu-trigger');
  await page.waitForSelector('.dropdown-menu-item');
  await page.evaluate(()=>[...document.querySelectorAll('.dropdown-menu-item')].find(b=>b.textContent.includes('Settings')).click());
  const press=async name=>{await page.waitForSelector('.model-row');await page.evaluate(name=>[...document.querySelectorAll('.sheet button')].find(b=>b.textContent===name).click(),name)};
  await press('Load models'); await page.waitForSelector('[aria-label="Strong choices"]');
  await page.select('[aria-label="Strong choices"]','deep'); await page.select('[aria-label="Fast choices"]','cheap');
  await page.select('[aria-label="Thinking level"]','high'); await page.select('[aria-label="Fast thinking level"]','low');
  await press('Test Fast'); await page.waitForFunction(()=>document.querySelector('.sheet').textContent.includes('Reply: ready'));
  await press('Close'); await page.reload({waitUntil:'networkidle0'});
  await page.setViewport({width:375,height:820,hasTouch:true});
  await page.waitForSelector('.ask .tier');
  assert.ok(await page.$eval('.ask form',el=>el.scrollWidth<=el.clientWidth+1));
  await page.select('.ask .tier','fast');
  for(const text of ['find a card','make a planner']) {
    await page.type('.ask input',text);await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.querySelector('.ask input').value==='' && document.querySelector('.tier').value==='strong');
  }
  assert.deepEqual(sent,[['cheap','low'],['cheap','low'],['deep','high'],['deep','high'],['deep','high']]);
  console.log('PASS model list, settings persistence, Fast test, narrow layout, one-shot override, Strong default and checks');
}
