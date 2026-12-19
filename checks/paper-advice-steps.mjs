import assert from 'node:assert/strict';
export default async function(page){
  const calls=[], pending=[];
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
  await page.setRequestInterception(true);
  page.on('request',req=>{
    if(!req.url().startsWith('https://ai.test/'))return req.continue();
    if(req.method()==='OPTIONS')return req.respond({headers,status:204});
    const body=JSON.parse(req.postData());calls.push(body);
    pending.push(answer=>req.respond({headers,contentType:'application/json',body:JSON.stringify({choices:[{message:{content:JSON.stringify(answer)}}]})}));
  });
  const waitCall=async()=>{
    for(let i=0;i<120&&!pending.length;i++)await new Promise(r=>setTimeout(r,100));
    assert.ok(pending.length,'expected a second opinion');return pending.shift();
  };
  const ids=await page.evaluate(async()=>{
    const m=window.moreganize;
    m.saveSettings({...m.settings(),provider:'openai',baseUrl:'https://ai.test/v1',key:'test',model:'strong',fastModel:'fast',autoFileAI:true,recallAI:true});
    const ids=[];
    for(const [i,text] of ['Chemistry\nTitration practice','Chemistry\nAtomic structure','Biology\nPhotosynthesis notes','Notes on maritime impressment and how the Treaty of Ghent ended the conflict between Britain and America.'].entries()){
      const c=document.createElement('canvas');c.getContext('2d').fillText(text,10,20);
      const blob=await new Promise(r=>c.toBlob(r));
      ids.push(await m.bringScan(blob,[{text,by:'device'}],''));
    }
    return ids;
  });
  const file=await waitCall();assert.equal(calls.length,1);assert.equal(calls[0].model,'fast');
  assert.match(JSON.stringify(calls[0]),/paper-filing-v1/);
  await file({course:'course/us-history',confidence:'high',quote:'Treaty of Ghent'});
  await page.waitForFunction(id=>window.moreganize.now().state.modelTags.has(id+'\0course/us-history'),{},ids[3]);
  const ask=async q=>{await page.click('.ask input');await page.type('.ask input',q);await page.keyboard.press('Enter');await page.waitForFunction(()=>!document.querySelector('.ask input').value)};
  await ask('the biology sheet');await page.waitForSelector(`[data-paper-id="${ids[2]}"]`);
  assert.equal(calls.length,1,'clear retrieval stays local');
  await ask('the chemistry sheet');await page.waitForSelector('[data-choice]');
  const rank=await waitCall();assert.equal(calls.length,2);assert.equal(calls[1].model,'strong');
  const payload=JSON.parse(calls[1].messages.at(-1).content);
  assert.equal(payload.candidates.length,2);assert.doesNotMatch(JSON.stringify(payload),/Ghent|Photosynthesis/);
  const choices=()=>page.$$eval('[data-choice]',els=>els.map(e=>e.dataset.choice));
  const before=await choices();assert.equal(before.length,2);
  const answer={pick:2,quote:payload.candidates[1].excerpt.split('\n')[1]};
  await rank(answer);await page.waitForFunction(()=>document.querySelector('.status')?.textContent.includes('AI suggests'));
  assert.deepEqual(await choices(),before.reverse());
  await ask('the chemistry sheet');const late=await waitCall();
  await page.click('[data-choice]');await late(answer);await page.waitForFunction(()=>!document.querySelector('[data-choice]'));
  await new Promise(r=>setTimeout(r,350));assert.equal((await choices()).length,0);
  await page.evaluate(()=>{const m=window.moreganize;m.saveSettings({...m.settings(),dailyCalls:0})});
  await ask('the chemistry sheet');await page.waitForSelector('[data-choice]');
  await new Promise(r=>setTimeout(r,350));assert.equal(calls.length,3);
  console.log('PASS: clear imports and retrieval stayed local; one grounded background filing; two instant previews, strong rerank, stale response ignored, daily cap respected');
}
