import assert from 'node:assert/strict';
export default async function(page) {
  await page.evaluate(()=>{
    const m = window.moreganize;
    m.enableSemantic(false);
    m.commit('source',[
      ...['root','leaf','middle','manual'].map(id=>({op:'add',node:{id,kind:'scan',title:'Paper '+id,meta:{},text:''}})),
      {op:'link',from:'middle',label:'attached-to',to:'root'},
      {op:'link',from:'leaf',label:'page-of',to:'middle'},
      {op:'link',from:'manual',label:'attached-to',to:'middle'}
    ]);
    m.commit('user',[{op:'tag',node:'manual',tag:'course/chemistry'}]);
    m.world.ui('detail','root');
  });
  const field = '[aria-label="what it is"]';
  await page.waitForSelector(field);
  await page.type(field,'Biology'); await page.keyboard.press('Enter');
  await page.evaluate(()=>window.moreganize.whenFiled());
  const tags = () => page.evaluate(()=>Object.fromEntries([...window.moreganize.now().state.tags].map(([id,ts])=>[id,[...ts].filter(t=>t.startsWith('course/'))])));
  let t=await tags(); console.log(t);
  assert.deepEqual(t.manual,['course/chemistry']);
  await page.evaluate(()=>window.moreganize.world.ui('detail','leaf'));
  await page.waitForSelector('.panel.right');
  const why = await page.$eval('.panel.right',e=>e.innerText);
  assert.match(why,/Linked to Biology/);
  await page.click('.ask .status button:first-child');
  await page.evaluate(()=>window.moreganize.whenFiled());
  t=await tags(); console.log(t);
  assert.ok(!t.leaf.includes('course/biology')); assert.deepEqual(t.manual,['course/chemistry']);
  console.log('PASS: correction, explanation, protected tag and undo');
}
