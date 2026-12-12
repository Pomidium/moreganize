import assert from 'node:assert/strict';
export default async function(page) {
  const ready = async () => page.waitForFunction(()=>window.moreganize.now().associations, {timeout:8000});
  await page.evaluate(async()=>{
    const m=window.moreganize;
    await m.take({id:'mail',kind:'email',title:'Room change',text:'Meet tomorrow',meta:{sender:'ms.lee@example.org'}});
    await m.take({id:'fact',kind:'fact',title:'My teacher',text:'Ms. Lee teaches biology',meta:{}});
  });
  await ready();
  const courses = () => page.evaluate(()=>[...window.moreganize.now().state.tags.get('mail')].filter(t=>t.startsWith('course/')));
  assert.deepEqual(await courses(),['course/biology']);
  await page.evaluate(()=>window.moreganize.world.ui('detail','fact'));
  const input = '[aria-label="what it is"]';
  await page.waitForSelector(input);
  await page.type(input,'Ms. Lee teaches chemistry, not biology');
  await page.keyboard.press('Enter');
  await ready();
  assert.deepEqual(await courses(),['course/chemistry']);
  await page.waitForFunction(()=>document.querySelector('.panel')?.textContent.includes('Possibly related'));
  await page.waitForFunction(()=>window.moreganize.now().neural==='ready');
  await page.reload({waitUntil:'networkidle0'});
  await ready();
  assert.deepEqual(await courses(),['course/chemistry']);
  console.log('PASS: late fact → email, correction through detail panel, related items and reload');
}
