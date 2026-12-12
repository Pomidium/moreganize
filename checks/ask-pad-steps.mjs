import assert from 'node:assert/strict';
export default async function(page) {
  const cdp = await page.createCDPSession();
  const pen = (type,x,y) => cdp.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1,pointerType:'pen',force:0.6});
  const rect = sel => page.$eval(sel, e => e.getBoundingClientRect().toJSON());
  const wait = () => new Promise(resolve => setTimeout(resolve,160));
  const button = '[aria-label="write by hand"]';
  const tap = async sel => {
    const r = await rect(sel);
    for (const action of ['mousePressed','mouseReleased']) await pen(action,r.x+r.width/2,r.y+r.height/2);
    await wait();
  };
  const close = async () => { await page.click('.handpad button:last-child'); await wait(); };
  const check = async (base) => {
    const bar = await rect('.ask form'), pad = await rect('.handpad');
    console.log('Ask bar lift',base.bottom-bar.bottom,'pad',pad.width,pad.height,'gap',bar.top-pad.bottom);
    assert.equal(base.bottom-bar.bottom,24);
    assert.ok(pad.bottom < bar.top && pad.top > 100 && pad.height > 230 && pad.width > 680);
    await page.$eval('.handpad canvas', c => {
      if (Math.abs(c.width-c.clientWidth*devicePixelRatio)>1 || Math.abs(c.height-c.clientHeight*devicePixelRatio)>1) throw Error('canvas resolution');
    });
  };
  for (const [width,height] of [[1180,820],[820,1180]]) {
    await page.setViewport({width,height,deviceScaleFactor:2,hasTouch:true}); await wait();
    const base = await rect('.ask form');
    await tap('[aria-label="your request"]'); await check(base); await close();
    assert.equal((await rect('.ask form')).bottom,base.bottom);
    await tap(button); await check(base); await close();
    await page.tap(button); await wait();
    const pad = await rect('.handpad'); assert.equal(pad.height,132);
    await pen('mousePressed',pad.x+125,pad.y+55);
    await pen('mouseMoved',pad.x+175,pad.y+85);
    await pen('mouseReleased',pad.x+175,pad.y+85); await wait();
    await check(base);
    assert.ok(await page.$eval('.handpad canvas', c => c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v>0)));
    await close();
  }
}
