import assert from 'node:assert/strict';
export default async function(page,shot){
  page.setDefaultTimeout(6000);
  const label=name=>`[aria-label="${name}"]`;
  const act=async name=>{await page.waitForSelector(label(name),{visible:true});await page.click(label(name));};
  const rows=()=>page.$$eval('.org-item',els=>els.map(e=>e.dataset.id));
  const search=async q=>{await page.$eval(label('Search everything'),e=>{e.focus();e.select();});await page.keyboard.sendCharacter(q);await page.evaluate(()=>new Promise(requestAnimationFrame));};
  const apply=async action=>{await page.select(label('Bulk action'),action);await act('Apply bulk action');};
  await page.setViewport({width:1080,height:780,deviceScaleFactor:1,hasTouch:true});
  await page.waitForSelector("canvas.interactive");
  await page.evaluate(()=>{
    const m=window.moreganize;m.enableSemantic(false);
    const ops=[];
    for(let i=0;i<75;i++){
      const id='case'+i;
      ops.push({op:'add',node:{id,kind:'note',title:i===0?'Café plan':'Memo '+i,text:i>0?'Café plan review':'',meta:{}}},
        {op:'set',node:id,field:'added',value:String(Date.now()+i)},
        {op:'set',node:id,field:'project:open house',value:'Open House'});
    }
    m.commit('user',ops);
  });
  await act('Organize');await page.waitForSelector('.org-item');await search('project:"Open House" "cafe plan"');assert.equal((await rows())[0],'case0');
  await search('"cafe plan" -review');assert.deepEqual(await rows(),['case0']);
  await act('Project Open House');await act('Select items');await act('Select Memo 74');
  await page.click('.org-bulk button::-p-text(Select all 75)');await apply('Waiting');
  await search('is:waiting project:"Open House"');assert.equal((await rows()).length,60);
  await page.click('.org-list button::-p-text(Show more)');assert.deepEqual((await rows()).sort(),Array.from({length:75},(_,i)=>'case'+i).sort());
  const pair=async()=>{await act('Select items');await act('Select Memo 74');await act('Select Memo 73');};
  await pair();await page.select(label('Bulk action'),'date');
  await page.$eval(label('Bulk due date'),e=>{e.value='2020-01-02T12:00';});await act('Apply bulk action');
  await search('is:waiting before:today');assert.deepEqual((await rows()).sort(),['case73','case74']);
  await pair();await apply('done');assert.deepEqual(await rows(),[]);
  await act('Undo organization');assert.equal((await rows()).length,2);await act('Undo organization');assert.deepEqual(await rows(),[]);
  await act('Waiting');await pair();await apply('remove:Open House');await search('is:waiting -project:"Open House"');assert.deepEqual((await rows()).sort(),['case73','case74']);
  await page.click('[aria-label="Save search"]');await page.reload({waitUntil:'networkidle0'});await act('Organize');await page.click('.organizer nav button:last-of-type');
  assert.deepEqual((await rows()).sort(),['case73','case74']);await pair();await page.select(label('Bulk action'),'Next');await shot('power-bulk');
  await page.setViewport({width:375,height:812,deviceScaleFactor:1,hasTouch:true});await shot('power-mobile');await act('Apply bulk action');await act('Next');assert.deepEqual((await rows()).sort(),['case73','case74']);
  console.log('PASS: live ranked search, phrase and exclusion, 75 across pagination, bulk waiting/date/done, double undo, membership removal, live saved search and mobile triage');
}
