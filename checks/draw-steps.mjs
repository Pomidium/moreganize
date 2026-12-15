import assert from 'node:assert/strict';
export default async function(page, shot) {
  const pause = () => new Promise(r=>setTimeout(r,300));
  for (const width of [1366,1180,1024,820,768,507,375]) {
    await page.setViewport({width,height:820,deviceScaleFactor:1,hasTouch:true}); await pause();
    assert.ok(await page.evaluate(()=>{
      const bounds = selector => document.querySelector(selector).getBoundingClientRect();
      const left=bounds('.setup-dock'), right=bounds('.tool-dock');
      return left.left <= 20 && innerWidth-right.right <= 20 && [left,right].every(r=>
        r.height>r.width && Math.abs(r.top+r.height/2-innerHeight/2)<1);
    }),`Side menus not centered at ${width}`);
    await shot('split'+width);
    await page.tap('.draw-trigger'); await pause(); await shot('clear'+width);
    assert.equal(await page.evaluate(()=>document.querySelectorAll('.drawing-only').length===1 && ![...document.querySelectorAll('.top.own,.ask,.layer-ui__wrapper,.App-top-bar,.App-bottom-bar')].some(e=>e.getClientRects().length)),true);
    const count=()=>page.evaluate(()=>window.moreganize.canvas.getSceneElements().length);
    const n=await count();
    await page.mouse.move(155,300); await page.mouse.down(); await page.mouse.move(270,410,{steps:12}); await page.mouse.up(); await pause();
    assert.equal(await count(),n+1);
    if(width===375) {
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.show-controls')).opacity==='0',{timeout:4000});
    }
    if(width===820) await page.keyboard.press('Escape'); else await page.tap('.show-controls');
    await pause(); await shot('back'+width);
    assert.equal(await count(),n+1);
    assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.top.own button')].filter(e=>{const r=e.getBoundingClientRect();return !e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}).map(e=>e.title)),[]);
    assert.ok(await page.evaluate(()=>{const panel=document.querySelector(".App-menu__left,.mobile-misc-tools-container");return !panel || panel.getBoundingClientRect().top>=document.querySelector(".top.own").getBoundingClientRect().bottom}));
  }
  await page.tap('.setup-dock [aria-label=Settings]');
  await page.waitForSelector('.setup');
  console.log('PASS: controls, drawing, restore, pen palette at seven widths; Settings opens');
}
