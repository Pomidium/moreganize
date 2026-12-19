import assert from 'node:assert/strict';

// Compare the same photos in a clean profile and after a correction. No
// fabricated nodes, OCR output or private school data.
export default async function(page, shot){
  const ctx=await page.browser().createBrowserContext();
  const control=await ctx.newPage();
  try{
    await control.evaluateOnNewDocument(()=>localStorage.setItem('mg.setup.seen','2'));
    await control.goto(page.url(),{waitUntil:'networkidle0'});
    const upload=async(p,lines,start)=>{
      await p.waitForSelector('.app > input[multiple]');
      await p.evaluate(async(lines,start)=>{
        const batch=new DataTransfer();
        for(const [i,line] of lines.entries()){
          const c=document.createElement('canvas'); c.width=1060;c.height=1250;
          const g=c.getContext('2d');g.fillStyle='#ffffff';g.fillRect(0,0,c.width,c.height);
          g.fillStyle='#131313';g.font='bold 56px Arial';g.fillText('Algebra 2 Daily Warmup',65,160);
          g.font='38px Arial';g.fillText(line,65,255);
          const blob=await new Promise(resolve=>c.toBlob(resolve));
          batch.items.add(new File([blob],`IMG_${start+i}.png`,{type:'image/png'}));
        }
        const input=document.querySelector('.app > input[multiple]');input.files=batch.files;input.dispatchEvent(new Event('change',{bubbles:true}));
      },lines,start);
      await p.waitForFunction(start=>{
        const s=window.moreganize.now().state;
        return [...s.nodes.values()].filter(n=>[start,start+1].some(i=>n.meta.name===`IMG_${i}.png`)&&s.fields.get(n.id)?.get('desk:board:home')==='1').length===2;
      },{},start);
      return p.evaluate(start=>{
        const s=window.moreganize.now().state;
        return [...s.nodes.values()].filter(n=>[start,start+1].some(i=>n.meta.name===`IMG_${i}.png`)).map(n=>JSON.parse(s.fields.get(n.id)?.get('packet')||'[]').length);
      },start);
    };
    const later=['Simplify the expression below.','Find the slope between two points.'];
    const [baseline,first]=await Promise.all([
      upload(control,later,2000),upload(page,['Solve for x and check your answer.','Evaluate the function shown below.'],1000),
    ]);
    assert.deepEqual(first,[2,2]);assert.deepEqual(baseline,[2,2]);
    await page.click('.paper-desk-split');
    await page.waitForFunction(()=>!document.querySelector('.paper-desk-split'));
    await page.evaluate(()=>window.moreganize.ensureSaved('Test'));
    await page.reload({waitUntil:'networkidle0'});
    const after=await upload(page,later,2000);
    assert.deepEqual(after,[0,0],'after learning these are two different daily warmups');
    await shot('paper-learning');
    console.log('PASS: identical second batch joined before learning; separate after one split and a reload');
  }finally{await ctx.close();}
}
