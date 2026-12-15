import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import worker,{BoardStorage} from '../cloud/worker.js';

// Run the deployed request handler against a fresh SQL database, never fill live slots.
test('three shared slots, no invitation, sign-in unaffected, deletion frees a slot',async()=>{
  const db=new DatabaseSync(':memory:');
  const storage=new BoardStorage({storage:{sql:{exec(query,...args){const rows=db.prepare(query).all(...args);return {toArray:()=>rows};}}}});
  const env={BOARDS:{getByName:()=>storage}};
  const request=async (n,path='/create',username=n)=>{
    const headers={Authorization:'Bearer '+String(n).repeat(64),Origin:'https://pomidium.github.io','X-Board-Name':String(username).repeat(64)};
    const post=path!=='/header';
    if(post)headers['Content-Length']='112';
    return (await worker.fetch(new Request('https://sync.example'+path,{headers,method:post?'POST':'GET',body:post?new Uint8Array(112).fill(n):undefined}),env)).status;
  };
  assert.equal(await request(1),201);
  assert.equal(await request(2,'/create',1),409);
  const results=await Promise.all([2,3,4,5].map(n=>request(n)));
  assert.deepEqual(results.sort(),[201,201,429,429]);
  assert.equal(await request(1,'/header'),200);
  assert.equal(await request(1,'/delete-account'),204);
  assert.equal(await request(6,'/create',1),201);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM accounts').get().n,3);
  db.close();
});
