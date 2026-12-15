import assert from 'node:assert/strict';
export default async function(page,shot){
  page.setDefaultTimeout(4500);
  const label=name=>`[aria-label="${name}"]`;
  const click=async selector=>{await page.waitForSelector(selector,{visible:true});await page.click(selector);};
  const act=name=>click(label(name));
  const rows=()=>page.$$eval('.org-item',els=>els.map(e=>e.dataset.id));
  const save=async text=>{await page.type(label('Search everything'),text);await act('Add to Inbox');};
  const project=async name=>{await page.type(label('Project name'),name);await page.keyboard.press('Enter');};
  const search=async q=>{await page.$eval(label('Search everything'),e=>{e.focus();e.select();});await page.keyboard.press('Backspace');await page.type(label('Search everything'),q);};
  await act('Organize');await act('Inbox');await save('Renew passport');
  const [id]=await rows();assert.ok(id);
  await act('Organize Renew passport');await project('Travel');await project('Family');
  await page.select(label('Workflow'),'Next');await act('Close editor');await act('Next');assert.deepEqual(await rows(),[id]);
  await act('Project Travel');assert.deepEqual(await rows(),[id]);await act('Project Family');assert.deepEqual(await rows(),[id]);
  const file=await page.evaluate(()=>window.moreganize.bringFile(new File(['Gate code marigold'],'ticket.txt',{type:'text/plain'}),'Booking'));
  await act('All items');await act('Select items');await act('Select Booking');await act('Select Renew passport');await project('Summer');await act('Project Summer');assert.deepEqual((await rows()).sort(),[id,file].sort());
  await act('Undo organization');await act('All items');await search('summer');assert.deepEqual(await rows(),[]);
  await search('marigold');assert.deepEqual(await rows(),[file]);await search('travel passport');assert.deepEqual(await rows(),[id]);
  await act('Organize Renew passport');await act('Remove from Travel');await page.select(label('Workflow'),'Waiting');
  await page.$eval('[aria-label="Due date"]',e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'2020-02-01T12:00');e.dispatchEvent(new Event('input',{bubbles:true}));});
  await act('Save date');await act('Close editor');await search('family waiting');assert.deepEqual(await rows(),[id]);await click('[aria-label="Save search"]');await act('Today');assert.deepEqual(await rows(),[id]);await shot('organizer-today');
  await act('Complete Renew passport');assert.deepEqual(await rows(),[]);await act('Done');assert.deepEqual(await rows(),[id]);
  await page.reload({waitUntil:'networkidle0'});await act('Organize');await act('Project Family');assert.deepEqual(await rows(),[id]);
  await act('Saved search family waiting');assert.deepEqual(await rows(),[]);await act('Done');await act('Reopen Renew passport');await act('Saved search family waiting');assert.deepEqual(await rows(),[id]);await act('Waiting');assert.deepEqual(await rows(),[id]);await act('All items');await search('marigold');assert.deepEqual(await rows(),[file]);await search('travel');assert.deepEqual(await rows(),[]);
  await page.setViewport({width:375,height:812,hasTouch:true,deviceScaleFactor:1});await act('Today');await act('Organize Renew passport');await shot('organizer-phone');
  assert.ok(await page.$eval('.organizer',e=>e.scrollWidth<=e.clientWidth));
  console.log('PASS: undated capture, live projects, bulk undo, file contents, waiting, overdue, completion, reload and mobile');
}
