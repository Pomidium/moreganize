import {world} from './world.ts';
import {useState} from 'react';
import {catalogText, guideTestStatus, isTesting} from './connectionState.ts';
import type {Connections} from './useConnections.ts';
import {astra, MODEL_PAIRS, PRESETS, type Settings} from './providers.ts';
import {commit, now} from './store.ts';
import {HOME,notebookId,workspaceOps} from './agent.ts';
import {slug} from '../kernel/sort.ts';

const sources = {
  radius: {name:'Radius', url:'', help:'Use a Radius API key with Gateway access. Signing in to another app doesn’t sign you in here. Paste just the key, without “Bearer”.'},
  anthropic: {name:'Anthropic (Claude)', url:'https://platform.claude.com/keys/api-keys', help:'Sign in to the Claude Console, choose Create Key and copy it here.'},
  openai: {name:'OpenAI', url:'https://platform.openai.com/api-keys', help:'Sign in to the OpenAI Platform, choose Create new secret key and copy it here. A ChatGPT subscription is separate.'},
};

export function ProviderStep({c,choose}:{c:Connections;choose():void}) {
  const {s,up,loadModels,catalog}=c;
  // A draft never replaces a working connection or sends a key just because
  // the user browsed the other providers and then skipped this step.
  const [provider,setProvider]=useState(s.provider);
  const [address,setAddress]=useState(s.baseUrl);
  const [key,setKey]=useState(s.key);
  const [problem,setProblem]=useState('');
  const [attempted,setAttempted]=useState(false);
  const info=sources[provider];
  const custom=address!==PRESETS[provider].baseUrl;
  const saving=catalog.status==='pending';
  const catalogMessage=catalogText(catalog);
  async function save(manual=false){
    try{
      const url=new URL(address);
      if(url.protocol!=='https:' && !(url.protocol==='http:' && ['localhost','127.0.0.1'].includes(url.hostname)))throw Error();
      if(url.username||url.password||url.search||url.hash)throw Error();
    }catch{return setProblem('Use the secure web address provided by your AI service.');}
    const changed=provider!==s.provider || address!==s.baseUrl;
    const patch:Partial<Settings>=changed?{provider,baseUrl:address,model:'',fastModel:undefined,thinking:undefined,fastThinking:undefined}:{};
    if(changed||key!==s.key)patch.key=key;
    const config={...s,...patch};
    if(manual){up(patch);choose();return;}
    setAttempted(true);
    const list=await loadModels(config,patch);
    if(!list)return;
    if(provider==='radius' && !custom){
      // A team may expose only its own models. Never force a public model ID.
      const fresh=!s.key || changed;
      const replace=fresh || !list.includes(config.model);
      const dropFast=!!config.fastModel && !list.includes(config.fastModel);
      if(replace || dropFast)up({
        ...(replace?{model:list[0],thinking:undefined}:{}),
        ...(dropFast?{fastModel:undefined,fastThinking:undefined}:{}),
      });
      choose();return;
    }
    const [strong,fast]=MODEL_PAIRS[provider];
    if((!config.model || (!s.key && !s.fastModel && config.model===PRESETS[provider].model)) && !custom && list.includes(strong))up({model:strong,fastModel:list.includes(fast)?fast:undefined});
    else if(!config.model && list.length===1)up({model:list[0]});
    choose();
  }
  return <>
    <p>Choose the AI service you use. You’ll need a private code called an API key, not your password. If you don’t have an AI account, skip this step.</p>
    <fieldset disabled={saving} className="guide-fields">
      <label>AI service<select className="field" aria-label="AI service" value={provider} onChange={e=>{
        const p=e.target.value as Settings['provider'];setProvider(p);setAddress(p===s.provider?s.baseUrl:PRESETS[p].baseUrl);setKey(p===s.provider?s.key:'');setProblem('');setAttempted(false);
      }}>{Object.entries(sources).map(([id,x])=><option key={id} value={id}>{x.name}</option>)}</select></label>
      {provider==='openai' && <details open={custom}><summary>Using another service?</summary><label>Service address<input className="field" value={address} autoCapitalize="none" onChange={e=>{setAddress(e.target.value.trim());setKey('');setAttempted(false);setProblem('');}}/></label></details>}
      {!custom && <><p className="hint">{info.help}</p>{info.url && <a className="key-link" target="_blank" rel="noreferrer" href={info.url}>Get a key from {info.name} ↗</a>}</>}
      <label>API key<input className="field" name="ai-key" type="password" placeholder="Paste your key here" autoComplete="off" autoCapitalize="none" spellCheck={false} value={key} onChange={e=>{setKey(e.target.value.trim());setProblem('');setAttempted(false);}}/></label>
      <p className="hint">This key lets Moreganize use your AI account. It stays on this device and goes only to {custom?address:info.name}. Add it separately on each device. Your provider may charge for AI use.</p>
      <button className="btn primary find-models" disabled={!key || !address} onClick={()=>void save()}>{saving?'Looking for models…':'Save key and continue'}</button>
    </fieldset>
    <p role="status">{problem || (attempted && catalogMessage) || (key && key===s.key && address===s.baseUrl && 'Key saved. Test your models next.')}</p>
    {attempted && catalog.status==='manual' && <button className="btn" onClick={()=>void save(true)}>Save key and enter models myself</button>}
  </>;
}

export function ModelStep({c,back}:{c:Connections;back():void}){
  const {s,up,models,loadModels,catalog,test,tests,tierStatus}=c;
  if(!s.key)return <><p>You can skip this step. To turn on AI, add a key first.</p><button className="btn primary" onClick={back}>Add AI key</button></>;
  const waiting=isTesting(tests);
  const catalogPending=catalog.status==='pending';
  const catalogMessage=catalogText(catalog);
  const [strong,fast]=MODEL_PAIRS[s.provider];
  const recommended=s.provider!=='radius' && models.includes(strong) && s.baseUrl===PRESETS[s.provider].baseUrl;
  return <>
    <p>A model is the part of the AI service that answers you. {s.model ? <>Keep the choices below and tap <b>Test AI</b>. You can change them later.</> : <>Choose one for questions. You can leave the second choice blank.</>}</p>
    <fieldset disabled={waiting || catalogPending} className="guide-fields">
      {s.provider==='radius' && models.length>0 && <button className="btn" onClick={()=>up({model:models[0],fastModel:undefined,thinking:undefined,fastThinking:undefined})}>Use one Radius model for both tasks</button>}
      {recommended && <button className="btn" onClick={()=>up({model:strong, fastModel:models.includes(fast)?fast:undefined,thinking:undefined,fastThinking:undefined})}>Use recommended choices</button>}
      {!models.length && <button className="btn" disabled={catalogPending} onClick={()=>void loadModels()}>Find available models</button>}
      {catalogMessage && <p className="hint">{catalogMessage}</p>}
      {(['strong','fast'] as const).map(tier=>{
        const quick=tier==='fast', name=quick?'Fast':'Strong', value=(quick?s.fastModel:s.model)||'';
        const change=(v:string)=>up(quick?{fastModel:v.trim(),fastThinking:undefined}:{model:v.trim(),thinking:undefined});
        const mark=tierStatus(tier);
        return <div className="guide-tier" key={tier}>
          <label>{name} · {quick?'Filing and scans':'Questions and handwriting'}
            {models.length ? <select className="field" aria-label={name+' model'} value={value} onChange={e=>change(e.target.value)}>
              <option value="">{quick?'Use Strong for both':'Choose a model'}</option>
              {value&&!models.includes(value)&&<option value={value}>{value} (saved)</option>}
              {models.map(id=><option key={id} value={id}>{id}</option>)}
            </select>:<input className="field" aria-label={name+' model'} placeholder={quick?'Leave blank to use Strong':'Model name from your provider'} autoCapitalize="none" spellCheck={false} value={value} onChange={e=>change(e.target.value)}/>}
          </label>
          {astra(s.provider,value) && <button type="button" className="btn test-astra" onClick={()=>void test(tier)}>Test {value} only</button>}
          {value && <span className="hint" role="status">{guideTestStatus(s.provider,mark,tests[tier])}</span>}
        </div>;
      })}
      {s.provider==='radius' && <p className="hint">Build {document.documentElement.dataset.release ?? 'dev'} · For Astra, Moreganize checks the Radius route before sending one prompt. ChatGPT sign-in uses the provider’s output limit.</p>}
      <p className="hint">Testing sends a short question, not your files. Your provider may charge for {s.fastModel?'two requests':'one request'}.</p>
      <button className="btn primary test-models" disabled={!s.model} onClick={async()=>{await test('strong');if(s.fastModel)await test('fast');}}>{waiting?'Testing…':'Test AI'}</button>
      <button className="btn plain" onClick={back}>Change key</button>
    </fieldset>
  </>;
}

export function WorkspaceStep({opened,add,busy}:{opened(id:string):void;add():void;busy:boolean}){
  const [kind,select]=useState<'notebook'|'board'>('notebook');
  const [name,rename]=useState('');
  const [created,show]=useState('');
  const title=name.trim(), id=kind==='board'?'board:'+slug(title):notebookId(title);
  const duplicate=now().state.nodes.has(id)||id===HOME;
  return <>
    <p>For writing, leave Lined notebook selected. Type a name and tap Create notebook. Or bring in a file you already have.</p>
    <button className="btn choose-file" disabled={busy} onClick={add}>Import a file</button>
    <form onSubmit={e=>{
      e.preventDefault();if(!slug(title)||duplicate||busy)return;
      commit('user',workspaceOps(kind,id,title,kind==='board'?'plain':'lined',world));
      opened(id);show(title);rename('');
    }}>
      <label>Create a<select className="field" value={kind} onChange={e=>select(e.target.value==='board'?'board':'notebook')}><option value="notebook">Lined notebook</option><option value="board">Blank board</option></select></label>
      <label>Name<input className="field" name="workspace" value={name} onChange={e=>rename(e.target.value)} maxLength={60} placeholder="e.g. Biology"/></label>
      {duplicate && title && <p className="hint">That name is in use. Choose another.</p>}
      <button className="btn primary" disabled={!slug(title)||duplicate||busy}>Create {kind}</button>
      {created && <p role="status" className="guide-success">Created {created}. It’s open behind this guide.</p>}
    </form>
  </>;
}
