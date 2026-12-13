import assert from 'node:assert/strict';
export default async function(page,shot){
  page.setDefaultTimeout(6000);
  const tap=async s=>{await page.waitForSelector(s,{visible:true});await page.tap(s);};
  await page.evaluate(async()=>{
    const m=window.moreganize;m.enableSemantic(false);
    const id=await m.bringFile(new File(['Vinegar titration observations'],'Vinegar titration.txt',{type:'text/plain'}));
    const date=new Date();date.setDate(date.getDate()+1);date.setHours(11,0,0,0);
    m.commit('source',[{op:'add',node:{id:'a',kind:'assignment',title:'Vinegar titration',text:'',meta:{due:String(+date)}}},{op:'link',from:id,to:'a',label:'attached-to'}]);
    await m.whenFiled();
  });
  assert.match(await page.$eval('.nudge .say',e=>e.innerText),/1 due tomorrow/i);
  await tap('.nudge .say');await tap('.due-materials summary');
  assert.equal((await page.$$('.due .tick')).length,1);
  assert.match(await page.$eval('.due-materials',e=>e.innerText),/Attachment/);await shot('due-material');
  await tap('.due-materials button');await page.waitForSelector('.book-reader');await page.keyboard.press('Escape');
  await page.waitForSelector('.book-reader',{hidden:true});await tap('.due .item .acts button:nth-child(2)');
  await page.waitForSelector('.source-date');assert.match(await page.$eval('.source-date',e=>e.innerText),/School deadline/);
  await tap('.ask .status button:first-child');await page.waitForSelector('.source-date',{hidden:true});
  await tap('.due .tick');await page.waitForSelector('.due-materials',{hidden:true});
  await tap('.panel.due .row button');assert.equal(await page.$('.nudge'),null);
  console.log('PASS: tomorrow nudge, attachment opens from Due, snooze preserves deadline, Undo and completion');
}
