// Private loopback storage for the Mac launcher. The browser encrypts the board.
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = path => {
  try { return readFileSync(path); } catch (e) { if (e.code !== 'ENOENT') throw e; }
};
export function accounts() {
  const root = process.env.MOREGANIZE_ACCOUNTS_DIR || join(homedir(), 'Library', 'Application Support', 'Moreganize', 'Accounts');
  const attach = server => void server.middlewares.use('/__moreganize/account', async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Type','application/octet-stream');
    const end = (code, data) => { res.statusCode = code; res.end(data); };
    const host = req.headers.host;
    if (!/^localhost:\d+$/.test(host) || req.headers.origin !== `http://${host}` ||
        !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
        req.method !== 'POST' || req.headers['x-moreganize'] !== 'account') return end(403);
    res.setHeader('X-Moreganize-Accounts','1');
    if (req.headers['x-account'] === '?') return end(204);
    const name = req.headers['x-account'];
    if (typeof name !== 'string' || !/^[a-z0-9_-]{3,40}$/.test(name)) return end(400);
    const path = join(root, name + '.vault');
    try {
      const revision = req.headers['x-revision'];
      if (!revision) {
        const data = read(path);
        if (!data) return end(404);
        res.setHeader('X-Revision',hash(data));
        return end(200,data.subarray(64));
      }
      const proof = req.headers['x-write'];
      if (typeof proof !== 'string' || !/^[a-f0-9]{64}$/.test(proof)) return end(400);
      const parts = [Buffer.from(hash(proof))];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 256*1024*1024) return end(413);
        parts.push(chunk);
      }
      if (size < 64) return end(400);
      mkdirSync(root,{recursive:true,mode:0o700});
      const tmp = join(root,randomUUID()+'.tmp');
      const data = Buffer.concat(parts);
      try {
        writeFileSync(tmp,data,{flag:'wx',mode:0o600,flush:true});
        // Check and replace under an exclusive lock, also across two local preview servers.
        const lock = path + '.lock';
        try { mkdirSync(lock); } catch (e) { if (e.code==='EEXIST') return end(409); throw e; }
        try {
          const previous = read(path);
          if (previous ? revision !== hash(previous) || previous.toString('ascii',0,64) !== hash(proof) : revision !== 'new') return end(409);
          renameSync(tmp,path);
        } finally { rmSync(lock,{recursive:true}); }
      } finally { rmSync(tmp,{force:true}); }
      res.setHeader('X-Revision',hash(data));
      return end(204);
    } catch (e) { return end(e.code === 'ENOSPC' ? 507 : 500); }
  });
  return { name:'moreganize-accounts', configurePreviewServer:attach, configureServer:attach };
}
