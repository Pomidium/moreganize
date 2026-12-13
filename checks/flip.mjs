// A real touch drag through Chrome's input pipeline, not a click on the arrows.
export async function swipe(page,selector,dx) {
  const {x,y}=await page.$eval(selector,e=>{
    const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};
  });
  const touch=await page.touchscreen.touchStart(x,y);
  for(let i=1;i<=6;i++) await touch.move(x+i*dx/6,y);
  await touch.end();
}
