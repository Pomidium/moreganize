import assert from 'node:assert/strict';
export default async function(p){
  p.setDefaultTimeout(8000);
  await p.setRequestInterception(true);
  const calls=[];let status=400;
  p.on('request',r=>{
    const u=new URL(r.url());if(u.host!=='radius.pi.dev')return r.continue();
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'* , Authorization, Content-Type','access-control-allow-methods':'GET,POST,OPTIONS'};
    if(r.method()==='OPTIONS')return r.respond({headers,status:204});
    calls.push(u.pathname);
    if(r.headers().authorization!=='Bearer test-fixture')return r.respond({headers,status:401});
    if(u.pathname==='/v1/config')return r.respond({headers,contentType:'application/json',body:JSON.stringify({defaultModel:'team-model',models:[{id:'gpt-6.3-astra'},{id:'team-model'},{id:'disabled',enabled:false}]})});
    if(u.pathname==='/v1/providers'){
      assert.equal(r.method(),'GET');assert.equal(u.searchParams.get('model'),'gpt-6.3-astra');
      return r.respond({headers,contentType:'application/json',body:JSON.stringify({model:'gpt-6.3-astra',providers:[{id:'openai-subscription',enabled:true,configured:status===200}]})});
    }
    const body=JSON.parse(r.postData());assert.equal(body.model,calls.length>=5?'gpt-6.3-astra':'team-model');
    if(status===200)assert.ok(!('maxTokens' in body.options));else assert.ok(body.options.maxTokens>20);
    assert.deepEqual(Object.keys(body.context),['messages']);
    assert.deepEqual(body.context.messages.map(m=>m.role),['user']);
    assert.equal(body.options.reasoning,body.model==='gpt-6.3-astra'?'low':undefined);
    return r.respond({headers,status,contentType:'text/event-stream',body:status===200?'data: {"type":"text_end","contentIndex":0,"content":"ready"}\n\ndata: {"type":"done","reason":"stop"}\n\n':JSON.stringify({error:{code:body.model==='team-model'?'model_not_found':'unknown',message:'private message'}})});
  });
  await p.goto(new URL('?setup=ai',p.url()).href);await p.waitForSelector('[name=ai-key]');
  await p.type('[name=ai-key]','bad');await p.click('.find-models');await p.waitForSelector('[data-step=key][data-mark=trouble]');
  assert.equal(await p.evaluate(()=>window.moreganize.settings().key),'');
  await p.$eval('[name=ai-key]',e=>e.select());await p.keyboard.type('test-fixture');await p.click('.find-models');await p.waitForSelector('.test-models');
  assert.equal(await p.$eval('[aria-label="Strong model"]',e=>e.value),'team-model');
  await p.click('.test-models');await p.waitForFunction(()=>document.querySelector('.guide-body').innerText.includes('selected model is unavailable'));
  assert.doesNotMatch(await p.$eval('.guide-body',e=>e.innerText),/private message|Model default for thinking/);
  status=403;await p.click('.test-models');await p.waitForFunction(()=>document.querySelector('.guide-body').innerText.includes('Gateway'));
  assert.doesNotMatch(await p.$eval('.guide-body',e=>e.innerText),/private message/);
  await p.select('[aria-label="Strong model"]','gpt-6.3-astra');
  await p.select('[aria-label="Fast model"]','team-model');
  status=400;await p.click('.test-astra');await p.waitForFunction(()=>document.querySelector('.guide-body').innerText.includes('No enabled provider'));
  const message=await p.$eval('.guide-body',e=>e.innerText);
  assert.match(message,/Just tested gpt-6.3-astra: Radius rejected/);assert.doesNotMatch(message,/private message|cause is unclear/);
  assert.match(message,/Build [a-f0-9]{12}/);
  await p.select('[aria-label="Fast model"]','');
  status=200;await p.click('.test-models');await p.waitForSelector('[data-step=models][data-mark=done]');
  assert.deepEqual(calls,['/v1/config','/v1/config','/v1/messages','/v1/messages','/v1/providers','/v1/messages','/v1/providers','/v1/messages']);
  console.log('PASS Radius guide: refused key, account default, Gateway denial, successful retry, no duplicate charge');
}
