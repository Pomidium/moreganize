import assert from 'node:assert/strict';

// Use the real photo input, OCR, focus, persistence and normal request bar.
export default async function(page,shot){
  page.setDefaultTimeout(20000);
  const request=async text=>{
    await page.click('.ask input');await page.type('.ask input',text);await page.keyboard.press('Enter');
    await page.waitForFunction(()=>!document.querySelector('.ask input').value&&!document.querySelector('.ask .spin'));
  };
  const ready=id=>page.waitForSelector(`.paper-desk-sheet[data-paper-id="${id}"][data-loaded="1"] .file-ink`);
  const choices=()=>page.$$eval('[data-choice]',els=>els.map(e=>e.dataset.choice));
  const choice=id=>`[data-choice="${id}"]`;
  const related=id=>`.paper-desk-sheet[data-paper-id="${id}"] .paper-desk-related`;
  await page.waitForSelector('.app > input[multiple]');
  await page.evaluate(async()=>{
    const dt=new DataTransfer();
    for(const [i,[title,topic,color]] of [['Chemistry','Titration practice','#2064a2'],['Biology','Photosynthesis notes','#3b794b'],['Chemistry','Atomic structure','#914136']].entries()){
      const c=document.createElement('canvas'); c.width=940;c.height=1180;
      const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.fillStyle=color;g.fillRect(0,0,940,36);
      g.font='bold 60px Arial';g.fillText(title,64,165);g.fillStyle='#18191c';g.font='48px Arial';g.fillText(topic,64,260);
      g.font='32px Arial';g.fillText('Record your observations and explain below.',64,346);
      const blob=await new Promise(resolve=>c.toBlob(resolve));dt.items.add(new File([blob],`IMG_${3401+i}.png`,{type:'image/png'}));
    }
    const input=document.querySelector('.app > input[multiple]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>document.querySelectorAll('.paper-desk-sheet').length===3);
  const [a,b,c]=await page.evaluate(()=>{
    const m=window.moreganize;const ids=[...m.now().state.nodes.values()].filter(n=>n.meta.name?.startsWith('IMG_')).sort((a,b)=>a.meta.name.localeCompare(b.meta.name)).map(n=>n.id);
    m.commit('user',ids.map(node=>({op:'set',node,field:'desk:board:home',value:''})));return ids;
  });
  const vague="Can I pull up the chemistry sheet? I forgot what it's called.";
  await request(vague);await page.waitForFunction(()=>document.querySelectorAll('.paper-choice img').length===2);
  assert.deepEqual((await choices()).sort(),[a,c].sort());
  assert.equal(await page.$('.paper-desk-sheet'),null,'ties should not open everything');
  assert.match(await page.$eval(choice(a),e=>e.innerText),/Titration practice/);
  assert.match(await page.$eval(choice(c),e=>e.innerText),/Atomic structure/);
  assert.ok(await page.$$eval('.paper-choice canvas',els=>els.every(e=>!e.offsetWidth)));
  await shot('recall-choices');
  await page.click(choice(a));await ready(a);
  await request('no, the other one');await ready(c);
  assert.equal(await page.$('.paper-choices'),null);
  await page.click(related(c));await page.waitForSelector(choice(a));
  assert.match(await page.$eval(choice(a),e=>e.innerText),/suggested|mixed|possible/i);
  await page.click(choice(a));
  const linked=()=>page.evaluate(()=>window.moreganize.now().state.edges.filter(e=>e.label==='used-together'));
  assert.equal((await linked()).length,1);
  await page.click('.status .btn');assert.equal((await linked()).length,0);
  await page.click(related(c));await page.waitForSelector(choice(a));await page.click(choice(a));
  await page.evaluate(()=>window.moreganize.ensureSaved('Recall'));
  await page.reload({waitUntil:'networkidle0'});await ready(c);
  await page.evaluate(()=>{
    window.moreganize.saveSettings({...window.moreganize.settings(),key:'simulated'});
    window.providerCalls=0;window.moreganize.world.complete=async()=>{window.providerCalls++;throw Error('Unexpected provider request');};
  });
  await page.setOfflineMode(true);
  await page.click(related(c));await page.waitForSelector(choice(a));assert.equal((await choices())[0],a);
  assert.match(await page.$eval(choice(a),e=>e.innerText),/used together/i);
  await page.click('[aria-label="dismiss"]');
  await page.setViewport({width:375,height:740,hasTouch:true});
  await request(vague);await page.waitForSelector(choice(c));
  assert.equal((await choices())[0],a,'deliberate choice ranks first after reload');
  await shot('recall-phone');
  assert.ok(await page.$$eval('.paper-choice',els=>els.every(e=>{const r=e.getBoundingClientRect();return r.height>=44&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;})));
  await request('the one with titration');await page.waitForFunction(()=>!document.querySelector('.paper-choices'));
  assert.equal(await page.$('.ask .status'),null);
  await request(vague);await page.waitForSelector(choice(c));
  await request('the blue one');await page.waitForSelector('.page-hits button');
  assert.equal(await page.evaluate(()=>document.querySelectorAll(".page-hits button").length),1);
  assert.equal(await page.evaluate(()=>window.providerCalls),0);
  console.log('PASS: real photo import, vague course request, alternatives, linked sheets, undo/reload, narrow view and follow-up');
}
