// Portable format: version, 16-byte salt, fresh 12-byte IV, authenticated ciphertext.
// The write capability is inside the encrypted payload; the Mac keeps only its hash.
const magic = new TextEncoder().encode('MGZ1');
const fresh = (size: number) => crypto.getRandomValues(new Uint8Array(size));
export type Vault = { salt: Uint8Array<ArrayBuffer>; key: CryptoKey; proof: string };

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const raw = await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({ name:'PBKDF2', salt, iterations:600_000, hash:'SHA-256' },raw,
    { name:'AES-GCM',length:256 },false,['encrypt','decrypt']);
}
export async function makeVault(password: string): Promise<Vault> {
  const salt = fresh(16);
  const proof = Array.from(fresh(32),n=>n.toString(16).padStart(2,'0')).join('');
  return {salt,key:await derive(password,salt),proof};
}
export async function seal(vault: Vault, database: Blob) {
  const iv = fresh(12);
  const payload = await new Blob([vault.proof,database]).arrayBuffer();
  const encrypted = await crypto.subtle.encrypt({ name:'AES-GCM',iv },vault.key,payload);
  return new Blob([magic,vault.salt,iv,encrypted],{type:'application/octet-stream'});
}
export async function unlock(file: Blob, password: string) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < 112 || !magic.every((v,i)=>v===bytes[i])) throw Error('Choose a Moreganize .mgz account file.');
  const salt = bytes.slice(4,20), key = await derive(password,salt);
  let payload;
  try {
    payload = new Uint8Array(await crypto.subtle.decrypt({ name:'AES-GCM',iv:bytes.slice(20,32) },key,bytes.subarray(32)));
  } catch { throw Error('Incorrect password or damaged account file. Nothing was imported.'); }
  const proof = new TextDecoder().decode(payload.subarray(0,64));
  return { vault:{ salt,key,proof }, database:payload.subarray(64) };
}

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
// Domain-separated from the randomly salted board key. Never persist the login token.
export async function syncToken(name: string, password: string) {
  const enc = new TextEncoder();
  const raw = await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode('moreganize/sync/v1/'+name),iterations:600_000,hash:'SHA-256'},raw,256));
}
export async function encryptBlock(vault: Vault, bytes: Uint8Array<ArrayBuffer>) {
  const iv = fresh(12);
  const encrypted = await crypto.subtle.encrypt({name:'AES-GCM',iv},vault.key,bytes);
  const data = new Blob([iv,encrypted]);
  return { name:hex(await crypto.subtle.digest('SHA-256',await data.arrayBuffer())),data };
}
export async function decryptBlock(vault: Vault, name: string, bytes: ArrayBuffer) {
  if (hex(await crypto.subtle.digest('SHA-256',bytes)) !== name) throw Error('Incomplete sync download. Retrying shortly.');
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},vault.key,bytes.slice(12)));
}
