import test from 'node:test';
import assert from 'node:assert/strict';
import { makeVault, seal, unlock } from './vault.ts';

const password = 'example password only';
test('an account backup round-trips arbitrary bytes, never reusing the encryption IV',async () => {
  const vault = await makeVault(password);
  const data = new Blob([new Uint8Array([0,42,255,0,1])]);
  const a = await seal(vault,data), b = await seal(vault,data);
  assert.notDeepEqual(await a.arrayBuffer(),await b.arrayBuffer());
  const opened = await unlock(a,password);
  assert.equal(opened.vault.proof,vault.proof);
  assert.deepEqual(opened.database,new Uint8Array(await data.arrayBuffer()));
});
test('wrong password, malformed input and damaged encrypted backup fail before import',async () => {
  const blob = await seal(await makeVault(password),new Blob(['board']));
  await assert.rejects(unlock(blob,'not the password'),/Incorrect password/);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  bytes[bytes.length-1] ^= 1;
  await assert.rejects(unlock(new Blob([bytes]),password),/damaged/);
  await assert.rejects(unlock(new Blob(['bad']),password),/\.mgz/);
});

test('sync keys are account-specific and network blocks reject corruption or substitution',async () => {
  const {syncToken,encryptBlock,decryptBlock} = await import('./vault.ts');
  assert.notEqual(await syncToken('first',password),await syncToken('second',password));
  const vault = await makeVault(password);
  const input = new TextEncoder().encode('example board content');
  const {name,data} = await encryptBlock(vault,input);
  const bytes = await data.arrayBuffer();
  assert.deepEqual(await decryptBlock(vault,name,bytes),input);
  await assert.rejects(decryptBlock(await makeVault(password),name,bytes));
  new Uint8Array(bytes)[14] ^= 1;
  await assert.rejects(decryptBlock(vault,name,bytes),/Incomplete/);
});
