import assert from 'node:assert/strict';
export default async function check(page) {
  const cdp = await page.createCDPSession();
  const wait = ms => new Promise(r => setTimeout(r,ms));
  const pen = (type,x,y) => cdp.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1,pointerType:'pen',force:0.6});
  const press = (x,y) => pen('mousePressed',x,y), move = (x,y) => pen('mouseMoved',x,y), lift = (x,y) => pen('mouseReleased',x,y);
  await page.evaluate(()=> (window.moreganize ?? window.__lh).canvas.setActiveTool({type:'freedraw'}));
  await wait(120);
  // Inspect actual ink (not just the points supplied to the renderer).
  const bounds = async (x,y,w,h) => {
    await wait(90);
    return page.evaluate(([x,y,w,h]) => {
      let left=Infinity, top=Infinity, right=-Infinity, bottom=-Infinity;
      for (const canvas of document.querySelectorAll('.dots canvas')) {
        const box=canvas.getBoundingClientRect(), k=canvas.width/box.width;
        if(!k || !Number.isFinite(k))continue;
        const {data,width}=canvas.getContext('2d').getImageData((x-box.left)*k,(y-box.top)*k,w*k,h*k);
        for(let i=3;i<data.length;i+=4)if(data[i]>64){
          const px=x+((i>>2)%width)/k, py=y+Math.floor((i>>2)/width)/k;
          left=Math.min(left,px);right=Math.max(right,px);top=Math.min(top,py);bottom=Math.max(bottom,py);
        }
      }
      return [left,top,right,bottom];
    },[x,y,w,h]);
  };
  const line = () => bounds(340,300,580,65);
  await press(380,330);
  for(let x=390;x<=780;x+=10)await move(x,330+Math.round(3*Math.sin(x)));
  console.log('before',await line());await wait(500);
  const held=await line();console.log('held',held);
  await move(570,330); const shorter=await line(); console.log('shorter',shorter);
  await move(850,330); const longer=await line(); console.log('longer',longer);
  await lift(854,335); const released=await line();console.log('released',released);
  await press(380,440);
  for(const [x,y] of [[720,440],[720,640],[380,640],[380,440]]) await move(x,y);
  await wait(550);
  const corners = async () => {
    for (const x of [380,720]) for (const y of [440,640]) {
      const pixels = await bounds(x-3,y-3,6,6);
      assert.ok(pixels.every(Number.isFinite), `missing rectangle corner at ${x},${y}`);
    }
  };
  await corners();
  await lift(385,444);
  await corners();
  const scene = () => page.evaluate(() => (window.moreganize ?? window.__lh).canvas.getSceneElements().map(e=>e.points));
  const final = await scene();
  assert.equal(final.length,2);
  assert.deepEqual(final[1].at(-1),final[1][0]);
  assert.deepEqual(held.slice(0,2),released.slice(0,2));
  assert.deepEqual(longer,released,'lifting the pen must not change the visible extent');
  for(const [actual,want] of [[held,780],[shorter,570],[longer,850],[released,850]]) {
    assert.ok(Math.abs(actual[2]-want)<=4,`expected ink to end at ${want}, saw ${actual[2]}`);
  }
  await wait(600);
  await page.reload({waitUntil:'networkidle2'});
  await page.waitForFunction(() => (window.moreganize ?? window.__lh)?.canvas?.getSceneElements().length === 2);
  assert.deepEqual(await scene(),final,'reload must not resurrect a raw lift point');
}
