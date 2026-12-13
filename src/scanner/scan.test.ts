import { test } from "node:test";
import assert from "node:assert/strict";
import { detect, crop, pageSize, wholePicture, type Corners } from "./scan.ts";

/** A photo, made up: a light sheet with dark lines, tilted, on a darker desk. */
function photo(width: number, height: number, quad: Corners) {
  const data = new Uint8ClampedArray(width * height * 4);
  const inside = (x: number, y: number) => quad.every((a, i) => { const b = quad[(i + 1) % 4]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0; });
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, on = inside(x, y);
    const line = on && y % 40 < 5 && x % 300 > 30;
    const v = on ? (line ? [60, 60, 70] : [235, 232, 225]) : [70 + ((x * 7 + y * 3) % 9), 55, 45];
    data[i] = v[0]; data[i + 1] = v[1]; data[i + 2] = v[2]; data[i + 3] = 255;
  }
  return { data, width, height };
}

test("the scanner core finds the sheet, flattens it upright and cleans it", async () => {
  const quad: Corners = [[195, 165], [735, 225], [675, 1035], [135, 945]];
  const img = photo(900, 1200, quad);
  const t0 = performance.now();
  const found = await detect(img);
  const t1 = performance.now();
  assert.ok(found, "a sheet is found");
  const worst = Math.max(...found!.map((p, i) => Math.hypot(p[0] - quad[i][0], p[1] - quad[i][1])));
  assert.ok(worst <= 12, `corners within 12 px (worst ${worst.toFixed(1)})`);
  const size = pageSize(found!);
  assert.ok(size.height > size.width, "a tall sheet gives a tall page");
  const page = await crop(img, found!, true);
  const t2 = performance.now();
  assert.equal(page.data.length, page.width * page.height * 4);
  // upright and filled: a ring just inside the page's edge is paper, not desk
  let paper = 0, total = 0;
  for (let k = 0; k < 400; k++) {
    const x = Math.round(12 + (k / 400) * (page.width - 24)), y = k % 2 ? 26 : page.height - 26;
    const i = (y * page.width + x) * 4;
    total++; if (page.data[i] > 170 && page.data[i + 1] > 170 && page.data[i + 2] > 170) paper++;
  }
  assert.ok(paper / total > 0.85, `the page's edges are paper (${paper}/${total})`);
  // cleaned: paper is close to white and the lines are still dark
  let white = 0, dark = 0;
  for (let i = 0; i < page.data.length; i += 4 * 37) { if (page.data[i] > 235) white++; else if (page.data[i] < 120) dark++; }
  assert.ok(white > dark * 3 && dark > 0, `mostly white with dark lines (${white} white, ${dark} dark)`);
  console.log(`  900x1200: found in ${(t1 - t0).toFixed(0)} ms (first use, includes loading), flattened and cleaned in ${(t2 - t1).toFixed(0)} ms, corners within ${worst.toFixed(1)} px`);
});

test("with no sheet in the picture the whole picture is offered", async () => {
  const flat = { data: new Uint8ClampedArray(400 * 300 * 4).fill(128), width: 400, height: 300 };
  assert.equal(await detect(flat), null);
  assert.deepEqual(wholePicture(400, 300), [[12, 12], [388, 12], [388, 288], [12, 288]]);
});

import { usable,evenPaper } from './sheet.ts';
import { scanAsPdf } from '../../kernel/policy.generated.ts';
test('reject a crossed or collapsed outline, preserve a normal crop and keep a batch together',()=>{
  assert.ok(usable(wholePicture(500,800)));
  assert.ok(!usable([[0,0],[120,120],[120,0],[0,120]]));
  assert.ok(!usable([[10,10],[11,10],[500,600],[10,600]]));
  assert.equal(scanAsPdf(0,true),false);
  assert.equal(scanAsPdf(1,true),true);
  assert.equal(scanAsPdf(2,false),true);
});
test('sheet mode evens a shadow gradient without losing pencil strokes and blue ink',()=>{
  const width=960,height=384,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const v=Math.round(130+x*115/width), p=y===130?v*0.82:v;
    data.set(y===160?[20,45,130,255]:[p,p,p,255],(y*width+x)*4);
  }
  const spread=()=>Math.abs(data[(width*100+32)*4]-data[(width*100+928)*4]);
  const before=spread(); evenPaper({data,width,height});
  console.log(`Paper brightness gap: ${before} before, ${spread()} after`);
  assert.ok(before>100 && spread()<10);
  for (const x of [32,450,928]) {
    assert.ok(data[(width*100+x)*4]-data[(width*130+x)*4]>35);
    const k=(width*160+x)*4;
    assert.ok(data[k+2]-data[k]>80);
  }
});
