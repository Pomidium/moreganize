import { test } from 'node:test';
import assert from 'node:assert/strict';
import { complete, thinkingLevels, type Settings, type Ask } from './providers.ts';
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
