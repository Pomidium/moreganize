import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectPage,visualQuery,visualScore} from './visual.ts';

test('page words, ordinals and explicit numbers target physical pages',()=>{
  for(const fragment of ['page two','page 2','the second page','2nd page','pg. #2'])assert.equal(visualQuery('worksheet with a graph on '+fragment)?.page,2,fragment);
  assert.equal(visualQuery('the blue worksheet')?.page,0);
  assert.equal(visualQuery('the blue worksheet on page 0'),null);
  for(const q of ['open graph','tag the red worksheet','worksheet about graph theory','page about red blood cells','page with periodic table','PDF table of contents','notebook with a graph','draw a blue graph on page 2'])assert.equal(visualQuery(q),null,q);
});
test('time and subject improve rank without making a different pattern a match',()=>{
  const q=visualQuery('show the chemistry worksheet I scanned about two weeks ago with a blue graph on page two')!;
  const now=new Date(2026,3,15).getTime(),then=new Date(2026,3,1).getTime();
  assert.equal(q.daysAgo,14);assert.ok(q.added);
  const score=(at:number|null,text='')=>visualScore(q,['blue','axes'],text,at,now);
  assert.ok(score(then)>score(now));assert.ok(score(then,'Chemistry Lab')>score(then));assert.ok(score(null)>0);
  assert.equal(visualScore(q,['red','axes'],'chemistry',then,now),0);
  assert.equal(visualScore(q,['blue'],'chemistry',then,now),0);
});
test('blank, ruled, table and axes produce different evidence',()=>{
  const w=160,h=200,rgba=new Uint8ClampedArray(w*h*4).fill(255);
  const inspect=()=>inspectPage(w,h,rgba);
  const dot=(x:number,y:number)=>rgba.fill(0,(w*y+x)*4,(w*y+x)*4+3);
  const row=(y:number)=>{for(let x=20;x<=140;x++)dot(x,y);};
  const col=(x:number)=>{for(let y=20;y<=160;y++)dot(x,y);};
  assert.deepEqual(inspect(),['portrait']);
  [20,50,80,110,140,160].forEach(row);assert.deepEqual(inspect(),['portrait','ruled']);
  [20,80,140].forEach(col);assert.deepEqual(inspect(),['portrait','grid']);
  rgba.fill(255);row(160);col(20);assert.deepEqual(inspect(),['portrait','axes']);
});
