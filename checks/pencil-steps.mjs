import assert from 'node:assert/strict';
export default async function(page) {
  const wait = ms => new Promise(r => setTimeout(r,ms));
  const cdp = await page.createCDPSession();
  const pen = (type,x,y) => cdp.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1,pointerType:'pen',force:0.6});
  const tap = async x => { await pen('mousePressed',x,430); await pen('mouseReleased',x,430); };
  const scene = () => page.evaluate(() => {
    const c=window.moreganize.canvas;
    return {tool:c.getAppState().activeTool.type,strokes:c.getSceneElements().filter(e=>e.type==='freedraw').map(e=>[e.points.length,e.pressures.length])};
  });
  await page.evaluate(()=>window.moreganize.canvas.setActiveTool({type:'freedraw'}));
  await wait(100);
  await pen('mousePressed',400,400);
  // Supply two hardware samples per event, even on a desktop without a stylus.
  await page.evaluate(() => {
    PointerEvent.prototype.getCoalescedEvents = function () {
      return [{ clientX: this.clientX - 5, clientY: this.clientY, pressure: 0.4 }, this];
    };
  });
  for(let i=1;i<=16;i++) await pen('mouseMoved',400+10*i,400+12*Math.sin(i/2));
  await wait(100);
  const visible = await page.evaluate(()=>Array.from(document.querySelectorAll('.dots canvas')).some(c=>{
    const r=c.getBoundingClientRect(), k=c.width/r.width;
    return c.getContext('2d').getImageData((460-r.x)*k,(380-r.y)*k,50*k,40*k).data.some((v,i)=>i%4===3&&v>0);
  }));
  console.log({visible},await scene());
  await pen('mouseReleased',560,392); await wait(100);
  await page.evaluate(() => { delete PointerEvent.prototype.getCoalescedEvents; });
  await tap(620); await wait(90); await tap(625); await wait(600);
  const after=await scene(); console.log(after);
  assert.ok(visible);
  assert.equal(after.tool,'eraser'); assert.equal(after.strokes.length,1);
  const [n,p]=after.strokes[0]; assert.ok(n>=33 && p===n);
  await page.reload({waitUntil:'networkidle2'});
  assert.deepEqual((await scene()).strokes,after.strokes);
  await page.evaluate(()=>window.moreganize.canvas.setActiveTool({type:"freedraw"}));
  await wait(100);
  await tap(460); await tap(520); await wait(400); await tap(520); await wait(100);
  const dots = await scene();
  assert.equal(dots.tool,"freedraw"); assert.equal(dots.strokes.length,4);
  const last = () => page.evaluate(() => window.moreganize.canvas.getSceneElements().at(-1).points);
  await pen('mousePressed',400,500);
  for(let i=1;i<=15;i++) await pen('mouseMoved',400+i*10,500+4*Math.sin(i));
  await wait(220);
  assert.ok((await last()).length > 3);
  await pen('mouseMoved',551,503); // small tremor should not restart the timer
  await wait(340);
  const level = await last(); console.log('held line', level);
  assert.equal(level.length,3); assert.equal(level.at(-1)[1],0);
  await pen('mouseMoved',600,577); await wait(50);
  const adjusted = await last();
  assert.notEqual(adjusted.at(-1)[1],0);
  await pen('mouseReleased',600,577); await wait(100);
  assert.deepEqual(await last(),adjusted);
  await pen('mousePressed',400,400);
  for (const [x,y] of [[500,402],[501,480],[401,479],[402,403]]) await pen('mouseMoved',x,y);
  await wait(580);
  const box = await last(); console.log('box points',box.length);
  assert.equal(box.length,49); assert.deepEqual(box[0],box.at(-1));
  await pen('mouseMoved',375,375); await wait(50);
  const resized = await last(); assert.notDeepEqual(resized,box);
  await pen('mouseReleased',375,375); await wait(650);
  assert.deepEqual(await last(),resized);
  await page.reload({waitUntil:'networkidle2'});
  assert.deepEqual(await last(),resized);
  await page.evaluate(()=>window.moreganize.canvas.setActiveTool({type:'freedraw'}));
  await wait(100);
  await pen('mousePressed',400,400);
  await pen('mouseMoved',500,402); await pen('mouseMoved',560,398);
  await pen('mouseReleased',560,398); await wait(100);
  const quick = await last(); await wait(520); assert.deepEqual(await last(),quick);
  await pen('mousePressed',400,400);
  await pen('mouseMoved',405,407); await pen('mouseMoved',407,412);
  const small = await last(); await wait(600); assert.deepEqual(await last(),small);
  await pen('mouseReleased',407,412);
}
