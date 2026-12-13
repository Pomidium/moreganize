import {test} from 'node:test';
import assert from 'node:assert/strict';
import {searchPages,fileTitle,textPages} from './pages.ts';
const pages = Array<string>(560).fill('Ordinary text about a different subject. '.repeat(20));
pages[20]=''; pages[501]='The membrane contains complex proteins. Cellular respiration in plants.';
const book = {pages,pending:[21],labels:null};
test('finds pages beyond both original caps without collapsing blanks',()=>{
  const hits = searchPages(book,'a','Biology','Which page in my biology textbook shows cellular respiration?',true);
  assert.equal(hits[0].page,502);
  assert.match(hits[0].snippet,/respiration/);
  assert.deepEqual(searchPages(book,'a','Biology','nonsense text'),[]);
  assert.equal(searchPages(book,'a','Biology','page 21',true)[0].page,21);
  assert.equal(searchPages(book,'a','Biology','page 561',true).length,0);
  assert.equal(searchPages({...book,labels:['i','ii','1']},'a','Biology','page 1',true)[0].page,3);
});
test('prefer a heading over a camera name but keep meaningful file names',()=>{
  assert.equal(fileTitle('IMG_4821.jpg','Name: ______\nChapter 3 - Probability'), 'Chapter 3 - Probability');
  assert.equal(fileTitle('Lab_notes.pdf','Some random sentence'),'Lab notes');
  assert.equal(fileTitle('Scan_12.pdf',''),'Scan 12');
});

test('book pages preserve long unbroken lines, blank leaves and Unicode',()=>{
  const text = 'a'.repeat(1399)+'🌿'+' notes'.repeat(34000);
  const leaves = textPages(text);
  assert.equal(leaves.join(''),text);
  assert.ok(leaves.every(s=>s.length<=1400 && !/[\uD800-\uDBFF]$/.test(s)));
  assert.deepEqual(textPages('one\f\fthree'),['one','','three']);
});
