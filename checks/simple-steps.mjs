import assert from 'node:assert/strict';
// Compare the same journey on the previous and current UI. Count actual controls,
// not pixels. Count a text entry as one action regardless of its length.
export default async function(page,shot){
  await page.setViewport({width:1180,height:820,deviceScaleFactor:1,hasTouch:true});
  await page.waitForSelector('canvas.interactive');
  const by=name=>`[aria-label="${name}"]`;
  const click=async selector=>{await page.waitForSelector(selector,{visible:true,timeout:4000});await page.click(selector);};
  const act=name=>click(by(name));
  await act('Organize');
  const controls=()=>page.$eval('.organizer',root=>[...root.querySelectorAll('input,button,select,textarea,summary,a[href],[role=button]')].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden').length);
  const empty=await controls();await shot('simple-empty');
  await page.evaluate(()=>{
    const m=window.moreganize;m.enableSemantic(false);
    m.commit('user',['Book train','Reserve hotel','Get receipts','Pack bags','Check tickets','Call Luis'].flatMap((title,i)=>[
      {op:'add',node:{id:'trip'+i,title,text:'',kind:'note',meta:{}}},
      {op:'set',node:'trip'+i,field:'project:travel',value:'Travel'}]));
  });
  await page.waitForFunction(()=>document.querySelectorAll('.org-item').length===6);
  const six=await controls();await shot('simple-list');
  const old=!!await page.$('input[aria-label="Quick capture"]');
  await act('Project Travel');
  let steps=0;
  const type=async (name,text)=>{steps++;await page.type(by(name),text);};
  const press=async key=>{steps++;await page.keyboard.press(key);};
  const tap=async name=>{steps++;await act(name);};
  const title='Renew passport';
  if(old){
    await type('Quick capture',title);await press('Enter');await tap('Organize '+title);
    await type('Project name','Travel');await press('Enter');await tap('Close editor');await tap('Project Travel');
  }else{
    assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Search everything');
    await type('Search everything',title);await tap('Add to Travel');
  }
  const ids=()=>page.$$eval('.org-item',els=>els.map(el=>el.dataset.id));
  assert.equal((await ids()).length,7);assert.equal(await page.$eval(by('Project Travel'),el=>el.getAttribute('aria-pressed')),'true');
  const [id]=(await ids()).filter(i=>!i.startsWith('trip'));assert.ok(id);
  await act('Inbox');assert.ok((await ids()).includes(id));
  await act('Complete '+title);assert.ok(!(await ids()).includes(id));await act('Undo organization');assert.ok((await ids()).includes(id));
  await act('Undo organization');await act('Project Travel');assert.equal((await ids()).length,6);
  if(!old){
    await act('All items');assert.equal((await ids()).length,6);
    await page.type(by('Search everything'),'Book train');await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>window.moreganize.now().state.nodes.size),6,'search must not duplicate an item');
    await page.setViewport({width:375,height:812,deviceScaleFactor:1,hasTouch:true});await act('All items');await shot('simple-mobile');
    assert.ok(await page.$eval('.organizer',e=>e.scrollWidth<=e.clientWidth));
  }
  console.log('SIMPLICITY',JSON.stringify({empty,six,steps}));
  console.log('SCORE',Math.min(1,6/empty,21/six,2/steps));
}
