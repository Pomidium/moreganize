import { test } from 'node:test';
import assert from 'node:assert/strict';
import { complete, modelList, PRESETS, readRadius, thinkingLevels, type Settings, type Ask } from './providers.ts';
import { keySig } from './setup.ts';

const ask: Ask = { system:'test', tools:[], messages:[{role:'user',text:'hello'}], maxTokens:20 };
for (const provider of ['radius','openai','anthropic'] as const) {
  test(`${provider}: level reaches the provider, model default omits it, test signature changes`,async () => {
    const s:Settings = { provider, key:'test', model:'sample', baseUrl:'https://example.invalid', googleClientId:'' };
    for (const thinking of [undefined,...thinkingLevels(provider)]) {
      const config = {...s,thinking};
      assert.equal(keySig(config) === keySig(s), !thinking);
      await complete(ask,config,async (_,init) => {
        const body = JSON.parse(String(init?.body));
        const level = provider === 'radius' ? body.options.reasoning : provider === 'openai' ? body.reasoning_effort : body.output_config?.effort;
        assert.equal(level,thinking);
        const limit = body.options?.maxTokens ?? body.max_completion_tokens ?? body.max_tokens;
        assert.equal(thinking ? limit > 20 : limit === 20,true);
        if (provider === 'anthropic') assert.equal(body.thinking?.type,thinking ? 'adaptive' : undefined);
        return new Response('{}');
      });
    }
  });
}

for (const provider of ['radius','openai','anthropic'] as const) {
  test(`${provider}: automatic routing isolates effort and never retries a failed Fast job on Strong`, async () => {
    const s: Settings = {provider,baseUrl:'https://example.invalid',googleClientId:'',key:'test',model:'deep',thinking:'high',fastModel:'cheap',fastThinking:'low'};
    const seen: unknown[] = [];
    const request = async (_:string,init?:RequestInit) => {
      const b = JSON.parse(String(init?.body));
      seen.push([b.model,b.options?.reasoning ?? b.reasoning_effort ?? b.output_config?.effort]);
      return new Response('{}',{status:400});
    };
    for (const tier of ['strong','fast'] as const) await assert.rejects(complete({...ask,tier},s,request),/400/);
    await assert.rejects(complete({...ask,tier:'fast'},{...s,fastThinking:undefined},request),/400/);
    await assert.rejects(complete({...ask,tier:'fast'},{...s,fastModel:''},request),/400/);
    assert.deepEqual(seen,[['deep','high'],['cheap','low'],['cheap',undefined],['deep','high']]);
  });
}

const radiusConfig:Settings={provider:'radius',baseUrl:PRESETS.radius.baseUrl,key:'fixture',model:'old',googleClientId:''};
test('Radius chooses the enabled account default, filtering out non-chat and disabled models',async()=>{
  const ids=await modelList(radiusConfig,async(url,init)=>{
    assert.equal(url,'https://radius.pi.dev/v1/config');assert.equal(init?.cache,'no-store');
    return Response.json({defaultModel:'work',models:[{id:'alpha'},{id:'hidden',enabled:false},{id:'work',type:'chat'},{id:'draw',type:'image'}]});
  });
  assert.deepEqual(ids,['work','alpha']);
});
test('Radius never treats a refused key as a missing list or reveals the response body',async()=>{
  for(const status of [400,401,402,403,429]){
    let calls=0;
    await assert.rejects(modelList(radiusConfig,async()=>{calls++;return new Response('private text',{status})}),e=>e instanceof Error && !e.message.includes('private text') && /Key not accepted|credit|Gateway|limiting requests/.test(e.message));
    assert.equal(calls,1);
  }
});
test('Radius accepts final and delta responses without duplicating text',()=>{
  const event=(obj:object)=>'data: '+JSON.stringify(obj)+'\r\n\r\n';
  const delta=event({type:'text_delta',contentIndex:0,delta:'ready'});
  assert.throws(()=>readRadius(delta,'work'),/before the response was complete/);
  for(const stream of [delta+event({type:'done'}),delta+event({type:'text_end',contentIndex:0,content:'ready'})+event({type:'done'}),event({type:'done',message:{content:[{type:'text',text:'ready'}]}})])assert.equal(readRadius(stream,'work').text,'ready');
});

test('Radius sends the public context shape and omits empty tool declarations', async()=>{
  const tool={name:'find',description:'Find an item',parameters:{type:'object'}};
  for(const tools of [[],[tool]])await complete({...ask,tools},radiusConfig,async(_,init)=>{
    const {context}=JSON.parse(String(init?.body));
    assert.equal(context.systemPrompt,ask.system);
    assert.deepEqual(context.tools,tools.length?tools:undefined);
    assert.deepEqual(context.messages.map((m:{role:string})=>m.role),['user']);
    return new Response('data: {"type":"text_end","contentIndex":0,"content":"ok"}\n\ndata: {"type":"done"}\n\n');
  });
});

test('Radius 400/422 diagnostics distinguish the failure without leaking any returned text',async()=>{
  for(const [code,expected] of [['invalid_model',/model is unavailable/],['bad_messages',/format problem/],['invalid_reasoning',/default setting/],['unknown',/recognized cause/],['max_tokens',/token limit/]] as const){
    const response=async()=>Response.json({error:{code,message:'private-text'}},{status:422});
    await assert.rejects(complete(ask,radiusConfig,response),e=>{
      assert.ok(e instanceof Error);assert.match(e.message,expected);assert.doesNotMatch(e.message,/private-text|set Thinking level/);return true;
    });
  }
});

test('Radius GPT 6.3 Astra uses supported reasoning and budgeting on either tier, with one call',async()=>{
  const model='gpt-6.3-astra';
  assert.equal(thinkingLevels('radius',model).includes('minimal'),false);
  for(const tier of ['strong','fast'] as const)for(const thinking of [undefined,'minimal','high'] as const){
    let calls=0;
    const config=tier==='strong'?{...radiusConfig,model,thinking}:{...radiusConfig,fastModel:model,fastThinking:thinking};
    await complete({...ask,tier},config,async(_,init)=>{
      if(!init?.method)return Response.json({model,providers:[{id:'openrouter',enabled:true,configured:true}]});
      calls++;
      const b=JSON.parse(String(init?.body));assert.equal(b.model,model);
      assert.equal(b.options.reasoning,thinking==='high'?'high':'low');
      assert.ok(b.options.maxTokens>=1044);
      return new Response('data: {"type":"done","message":{"content":[{"type":"text","text":"ready"}]}}\n\n');
    });
    assert.equal(calls,1);
  }
});

test('Radius diagnoses nested and plain text errors without exposing returned details',async()=>{
  const s={...radiusConfig,model:'gpt-6.3-astra'};
  for(const [body,pattern] of [[JSON.stringify({error:{details:{cause:'unsupported reasoning secret'}}}),/lowest supported/],['invalid bearer secret',/Key not accepted/],['secret',/recognized cause/],['Unsupported parameter max_output_tokens on reasoning model secret',/does not accept an output-token limit/],['ChatGPT subscription does not support this model, not available secret',/plan restriction/]] as const){
    await assert.rejects(complete(ask,s,async()=>new Response(body,{status:400})),e=>{
      assert.ok(e instanceof Error);assert.match(e.message,pattern);assert.doesNotMatch(e.message,/secret/);return true;
    });
  }
});

test('Astra only omits the cap for a sole automatic ChatGPT route; mixed, unavailable and metered routes stay capped',async()=>{
  const model='gpt-6.3-astra';
  const signIn={id:'openai-subscription',enabled:true,configured:true};
  const paid={...signIn,id:'openrouter'};
  for(const [providers,omit] of [
    [[signIn],true],[[signIn,{...paid,configured:false}],true],[[paid],false],[[signIn,paid],false],
    [[{...signIn,explicitRoutingOnly:true}],false],[[{...signIn,enabled:false}],false],
    [[signIn,{}],false],[[],false],[null,false],
  ] as const){
    const methods:string[]=[];
    await complete(ask,{...radiusConfig,model},async(url,init)=>{
      methods.push(init?.method??'GET');
      if(!init?.method){
        assert.equal(url,PRESETS.radius.baseUrl+'/providers?model='+model);
        assert.equal(init?.body,undefined);assert.equal(init?.redirect,'error');
        if(!providers)throw new TypeError('unreachable');
        return Response.json({model,providers});
      }
      const body=JSON.parse(String(init.body));
      assert.equal(body.model,model);assert.equal(body.options.reasoning,'low');
      assert.equal(body.options.maxTokens,omit?undefined:1044);
      return new Response('data: {"type":"done","message":{"content":[{"type":"text","text":"ready"}]}}\n\n');
    });
    assert.deepEqual(methods,['GET','POST']);
  }
});

test('Astra custom gateways are never looked up at Radius; failure details never reflect arbitrary provider names',async()=>{
  const model='gpt-6.3-astra';
  for(const baseUrl of [PRESETS.radius.baseUrl,'https://example.invalid']){
    const calls:string[]=[];
    await assert.rejects(complete(ask,{...radiusConfig,model,baseUrl},async(url,init)=>{
      calls.push(url);assert.ok(url.startsWith(baseUrl+'/'));
      if(!init?.method)return Response.json({model,providers:[{id:'private-provider',enabled:true,configured:true}]});
      return Response.json({error:{code:'unknown',message:'private-error'}},{status:400});
    }),e=>{
      assert.ok(e instanceof Error);assert.doesNotMatch(e.message,/private-/);
      if(baseUrl===PRESETS.radius.baseUrl)assert.match(e.message,/limit 1044/);
      return true;
    });
    assert.equal(calls.length,baseUrl===PRESETS.radius.baseUrl?2:1);
  }
});
