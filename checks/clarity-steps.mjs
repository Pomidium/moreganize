// Observe the first-use interface, not implementation state. FIRST=1 only.
import assert from 'node:assert/strict';
export default async function(page,shot){
  const mode=process.env.JOURNEY||'surface';
  page.setDefaultTimeout(6500);
  const shape=async(width,height)=>{await page.setViewport({width,height,hasTouch:true});await page.waitForSelector('.guide[open]');await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));};
  const inspect=()=>page.evaluate(()=>{
    const dialog=document.querySelector('.guide');
    const visible=[...dialog.querySelectorAll('button:not(:disabled),summary,a,input,select')].filter(e=>e.getClientRects().length);
    const controls=visible.map(el=>{const r=el.getBoundingClientRect();return [el.innerText.trim(),r.width,r.height,r.bottom<=innerHeight && r.top>=0 && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))]});
    return {controls:controls.length,small:controls.filter(([,w,h])=>w<44||h<44).length,hidden:controls.filter(c=>!c[3]).length,words:dialog.innerText.trim().split(/\s+/).length,wide:dialog.scrollWidth>dialog.clientWidth+1};
  });
  await shape(820,1180);
  if(mode==='surface'){
    let score=1;
    for(const [w,h] of [[820,1180],[1180,820],[375,700]]){
      await shape(w,h);const a=await inspect();await shot('clarity-'+w);
      console.log(w,JSON.stringify(a));score=Math.min(score,4/a.controls,80/a.words,a.wide||a.hidden||a.small?0:1);
    }
    console.log('CLARITY',score);return;
  }
  if(mode==='write'){
    const button=await page.$('.guide button.start-notebook');assert.ok(button,'No direct notebook action');
    await button.tap();await page.waitForSelector('.notebook canvas.interactive');
    assert.equal(await page.$('.guide'),null);
    const sample=()=>page.evaluate(()=>{
      const s=window.moreganize.now().state;
      return [[...s.nodes.values()].filter(n=>n.kind==='notebook').length,[...s.fields.values()].flatMap(f=>[...f.keys()]).filter(k=>k.startsWith('ink:')).length];
    });
    await page.waitForFunction(()=>window.moreganize.canvas?.getAppState().activeTool.type==='freedraw');
    await page.mouse.move(210,300);await page.mouse.down();await page.mouse.move(350,355,{steps:14});await page.mouse.up();
    await page.waitForFunction(()=>[...window.moreganize.now().state.fields.values()].some(f=>[...f.keys()].some(k=>k.startsWith('ink:'))));
    const stroke=()=>page.evaluate(()=>window.moreganize.canvas.getSceneElements().map(e=>[e.id,e.points]));
    const original=await stroke();assert.equal(original.length,1);assert.ok(original[0][1].length>1);
    await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('.notebook canvas.interactive');
    assert.deepEqual(await stroke(),original);
    assert.deepEqual(await sample(),[1,1]);assert.equal(await page.$('.guide'),null);
    await page.click('[aria-label=Setup]');await page.waitForSelector('.guide');
    assert.equal(await page.$('.guide .start-notebook'),null);
    await page.tap('.guide .advance');await page.tap('.guide .advance');await page.tap('.connect-ai');await page.waitForSelector('[name=ai-key]');
    console.log('PASS: one tap, real notebook, ink retained after reload, no duplicate prompt');return;
  }
  const view=async id=>{await page.waitForSelector(`.guide-body[data-line=${id}]`);return page.$eval('.guide-body',e=>e.innerText);};
  const advance=()=>page.tap('.guide .advance');
  await advance();let text=await view('account');
  assert.match(text,/only|this device/i);assert.equal(await page.$('.guide input'),null,'Asks for credentials before user chooses');
  await advance();text=await view('key');assert.doesNotMatch(text,/API key|Radius|OpenAI|Anthropic|model ID/i);
  assert.equal(await page.$('.guide input'),null);await advance();text=await view('google');
  assert.doesNotMatch(text,/Composio|pairing|Cloudflare|cp1\.|Google Cloud/i);await advance();await view('first');
  await advance();await page.waitForSelector('.guide-body:not([data-line])');
  const review=await page.$eval('.guide-body',e=>e.innerText);
  assert.doesNotMatch(review,/steps? (remain|left)|still need|not set up/i);assert.match(review,/this device/i);
  await advance();await page.waitForSelector('.guide',{hidden:true});await page.reload({waitUntil:'networkidle0'});assert.equal(await page.$('.guide'),null);
  console.log('PASS: choices before fields, no technical requirements, no false obligations');
}
