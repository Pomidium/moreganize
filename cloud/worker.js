// A three-account store for ciphertext. Passwords, names and board keys stay on devices.
const origins = new Set(['https://pomidium.github.io','http://localhost:4173']);
const reply = status => new Response(null,{status});
export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin');
    if (origin && !origins.has(origin)) return reply(403);
    const headers = { 'Access-Control-Allow-Origin':origin || 'https://pomidium.github.io', 'Vary':'Origin',
      'Access-Control-Allow-Headers':'Authorization,Content-Type,X-Board-Name', 'Access-Control-Allow-Methods':'GET,POST',
      'Access-Control-Max-Age':'3600','Content-Type':'application/octet-stream','Cache-Control':'no-store' };
    if (req.method === 'OPTIONS') return new Response(null,{status:204,headers});
    const auth = req.headers.get('authorization') || '';
    if (!/^Bearer [0-9a-f]{64}$/.test(auth)) return new Response(null,{status:401,headers});
    const r = await env.BOARDS.getByName('boards-v1').fetch(req);
    return new Response(r.body,{status:r.status,headers});
  }
};
export class BoardStorage {
  constructor(state) {
    this.db = state.storage.sql;
    this.db.exec('CREATE TABLE IF NOT EXISTS accounts (owner TEXT PRIMARY KEY, header BLOB NOT NULL, trial INTEGER NOT NULL)');
    this.db.exec('CREATE TABLE IF NOT EXISTS names (id TEXT PRIMARY KEY, owner TEXT UNIQUE NOT NULL)');
    this.db.exec('CREATE TABLE IF NOT EXISTS blocks (seq INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, name TEXT NOT NULL, change INTEGER NOT NULL, body BLOB NOT NULL, UNIQUE(owner,name))');
    this.db.exec('CREATE INDEX IF NOT EXISTS changes ON blocks(owner,change,seq)');
  }
  async fetch(req) {
    const url = new URL(req.url), path = url.pathname;
    const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(req.headers.get('authorization')));
    const owner = Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    const sql = (query,...args) => this.db.exec(query,...args).toArray();
    const post = req.method === 'POST';
    let body;
    if (post) {
      const size = Number(req.headers.get('content-length'));
      if (!size || size > 900000) return reply(413);
      body = await req.arrayBuffer();
      if (body.byteLength > 900000 || body.byteLength < 28) return reply(400);
    } else if (req.method !== 'GET') return reply(405);
    const account = sql('SELECT header,trial FROM accounts WHERE owner=?',owner)[0];
    if (path === '/create' && post) {
      // One object serves all devices. No await between the count and insert.
      // Old accounts still count and sign in with their original login details.
      const id = req.headers.get('x-board-name');
      if (!id || !/^[a-f0-9]{64}$/.test(id)) return reply(426);
      if (body.byteLength !== 112) return reply(400);
      if (account || sql('SELECT 1 FROM names WHERE id=?',id).length) return reply(409);
      if (sql('SELECT count(*) AS n FROM accounts')[0].n >= 3) return reply(429);
      sql('INSERT INTO accounts VALUES (?,?,?)',owner,body,0);
      sql('INSERT INTO names VALUES (?,?)',id,owner);
      return reply(201);
    }
    if (!account) return reply(404);
    // Require the authenticated account's exact current header. A delayed
    // confirmation cannot remove a newly registered board with the same login.
    if (path === '/delete-account' && post) {
      if (!sql('SELECT 1 FROM accounts WHERE owner=? AND header=?',owner,body).length) return reply(409);
      sql('DELETE FROM names WHERE owner=?',owner);
      sql('DELETE FROM blocks WHERE owner=?',owner);
      sql('DELETE FROM accounts WHERE owner=?',owner);
      return reply(204);
    }
    if (path === '/header' && !post) return new Response(account.header);
    if (path === '/changes' && !post) {
      const after = Number(url.searchParams.get('after'));
      if (!Number.isSafeInteger(after) || after < 0) return reply(400);
      return Response.json(sql('SELECT seq,name FROM blocks WHERE owner=? AND change=1 AND seq>? ORDER BY seq LIMIT 128',owner,after));
    }
    const match = /^\/(block|change)\/([a-f0-9]{64})$/.exec(path);
    if (!match) return reply(404);
    const name = match[2];
    if (post) {
      if (this.db.databaseSize > 850*1024*1024) return reply(507);
      sql('INSERT OR IGNORE INTO blocks(owner,name,change,body) VALUES (?,?,?,?)',owner,name,Number(match[1]==='change'),body);
      return reply(204);
    }
    const b=sql('SELECT body FROM blocks WHERE owner=? AND name=?',owner,name)[0];
    return b ? new Response(b.body) : reply(404);
  }
}
