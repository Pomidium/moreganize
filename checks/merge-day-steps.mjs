// node checks/shot.mjs checks/merge-day-steps.mjs — two-device offline sync, multi-block file, interrupted pull retry, convergence & reload idempotence.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST',
  'access-control-allow-headers': 'Authorization,Content-Type,X-Setup',
  'cache-control': 'no-store',
};

/** In-memory opaque block & change store matching cloud/worker.js semantics. */
function createCloudStore(setupCode = 'trial') {
  const accounts = new Map(); // owner -> { header: Buffer }
  const blocks = new Map();   // owner -> Map<name, { seq, change, body }>
  let nextSeq = 1;
  const stats = { blockPosts: 0, changePosts: 0, blockGets: 0 };

  function handle(method, url, headers, body) {
    if (method === 'OPTIONS') return { status: 204, headers: CORS, body: '' };
    const auth = headers['authorization'] || '';
    if (!/^Bearer [0-9a-f]{64}$/.test(auth)) return { status: 401, headers: CORS, body: '' };
    const path = url.pathname;
    if (path === '/create' && headers['x-setup'] !== setupCode) return { status: 403, headers: CORS, body: '' };
    const owner = sha256(Buffer.from(auth));
    const post = method === 'POST';
    if (post) {
      if (!body || body.byteLength > 900000 || body.byteLength < 28) {
        return { status: body && body.byteLength > 900000 ? 413 : 400, headers: CORS, body: '' };
      }
    } else if (method !== 'GET') {
      return { status: 405, headers: CORS, body: '' };
    }

    const account = accounts.get(owner);
    if (path === '/create' && post) {
      if (account) return { status: 409, headers: CORS, body: '' };
      if (body.byteLength !== 112) return { status: 413, headers: CORS, body: '' };
      accounts.set(owner, { header: Buffer.from(body) });
      blocks.set(owner, new Map());
      return { status: 201, headers: CORS, body: '' };
    }
    if (!account) return { status: 404, headers: CORS, body: '' };
    if (path === '/header' && !post) {
      return { status: 200, headers: { ...CORS, 'content-type': 'application/octet-stream' }, body: account.header };
    }
    if (path === '/changes' && !post) {
      const after = Number(url.searchParams.get('after'));
      if (!Number.isSafeInteger(after) || after < 0) return { status: 400, headers: CORS, body: '' };
      const ownerBlocks = blocks.get(owner);
      const list = [...ownerBlocks.entries()]
        .filter(([, b]) => b.change && b.seq > after)
        .sort((a, b) => a[1].seq - b[1].seq)
        .slice(0, 128)
        .map(([name, b]) => ({ seq: b.seq, name }));
      return { status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(list) };
    }
    const match = /^\/(block|change)\/([a-f0-9]{64})$/.exec(path);
    if (!match) return { status: 404, headers: CORS, body: '' };
    const [, kind, name] = match;
    const ownerBlocks = blocks.get(owner);
    if (post) {
      if (!ownerBlocks.has(name)) {
        ownerBlocks.set(name, { seq: nextSeq++, change: kind === 'change', body: Buffer.from(body) });
      }
      if (kind === 'change') stats.changePosts++; else stats.blockPosts++;
      return { status: 204, headers: CORS, body: '' };
    }
    stats.blockGets++;
    const entry = ownerBlocks.get(name);
    if (!entry) return { status: 404, headers: CORS, body: '' };
    return { status: 200, headers: { ...CORS, 'content-type': 'application/octet-stream' }, body: entry.body };
  }

  function changeCount() {
    let n = 0;
    for (const m of blocks.values()) for (const b of m.values()) if (b.change) n++;
    return n;
  }

  function blockCount() {
    let n = 0;
    for (const m of blocks.values()) for (const b of m.values()) if (!b.change) n++;
    return n;
  }

  function assertOpaque(needles) {
    const buffers = [];
    for (const a of accounts.values()) buffers.push(a.header);
    for (const m of blocks.values()) for (const b of m.values()) buffers.push(b.body);
    assert.ok(buffers.length > 0, 'expected encrypted cloud blocks to exist');
    for (const needle of needles) {
      const target = Buffer.from(needle, 'utf8');
      for (const buf of buffers) {
        assert.equal(buf.indexOf(target), -1, `plaintext "${needle}" leaked into cloud storage`);
      }
    }
  }

  function maxBlockSizeSince(startIndex) {
    let max = 0;
    for (const m of blocks.values()) {
      for (const b of m.values()) {
        if (b.seq > startIndex && b.body.byteLength > max) max = b.body.byteLength;
      }
    }
    return max;
  }

  function lastSeq() {
    return nextSeq - 1;
  }

  return { handle, stats, changeCount, blockCount, maxBlockSizeSince, lastSeq, assertOpaque };
}

/** Per-device isolated in-memory /__moreganize/account store matching scripts/accounts.mjs. */
function createLocalAccountStore() {
  const vaults = new Map(); // name -> Buffer(64-byte proofHash + ciphertext)
  return function handle(headers, body) {
    const base = { 'cache-control': 'no-store', 'content-type': 'application/octet-stream', 'x-moreganize-accounts': '1' };
    if (headers['x-moreganize'] !== 'account') return { status: 403, headers: base, body: '' };
    const name = headers['x-account'];
    if (name === '?') return { status: 204, headers: base, body: '' };
    if (!name || !/^[a-z0-9_-]{3,40}$/.test(name)) return { status: 400, headers: base, body: '' };
    const revision = headers['x-revision'];
    if (!revision) {
      const existing = vaults.get(name);
      if (!existing) return { status: 404, headers: base, body: '' };
      return { status: 200, headers: { ...base, 'x-revision': sha256(existing) }, body: existing.subarray(64) };
    }
    const proof = headers['x-write'];
    if (!proof || !/^[a-f0-9]{64}$/.test(proof)) return { status: 400, headers: base, body: '' };
    if (!body || body.byteLength < 64) return { status: 400, headers: base, body: '' };
    const proofHash = sha256(Buffer.from(proof));
    const data = Buffer.concat([Buffer.from(proofHash), Buffer.from(body)]);
    const prev = vaults.get(name);
    if (prev ? revision !== sha256(prev) || prev.toString('ascii', 0, 64) !== proofHash : revision !== 'new') {
      return { status: 409, headers: base, body: '' };
    }
    vaults.set(name, data);
    return { status: 204, headers: { ...base, 'x-revision': sha256(data) }, body: '' };
  };
}

/** Attach per-device request interception for both cloud sync and isolated local account storage. */
async function attachDeviceTransport(page, cloud) {
  const localAccount = createLocalAccountStore();
  const state = { offline: false, fault: null, blockGetsSeen: 0 };
  await page.setRequestInterception(true);
  page.on('request', async (req) => {
    const url = new URL(req.url());
    if (url.pathname === '/__moreganize/account') {
      const body = req.hasPostData() ? await req.content() : undefined;
      const res = localAccount(req.headers(), body);
      return req.respond(res);
    }
    if (url.host.startsWith('moreganize-board-sync-')) {
      if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: CORS, body: '' });
      if (state.offline) return req.abort('internetdisconnected');
      if (req.method() === 'GET' && url.pathname.startsWith('/block/')) {
        state.blockGetsSeen++;
        if (state.fault && state.blockGetsSeen === state.fault.at) {
          const kind = state.fault.kind;
          state.fault = null;
          if (kind === 'http503') {
            return req.respond({ status: 503, headers: CORS, body: 'interrupted' });
          }
          if (kind === 'corrupt') {
            const real = cloud.handle('GET', url, req.headers(), undefined);
            const truncated = Buffer.isBuffer(real.body) ? real.body.subarray(0, Math.max(28, real.body.length - 64)) : Buffer.alloc(32);
            return req.respond({ status: 200, headers: real.headers, body: truncated });
          }
        }
      }
      const body = req.hasPostData() ? await req.content() : undefined;
      const res = cloud.handle(req.method(), url, req.headers(), body);
      return req.respond(res);
    }
    return req.continue();
  });
  return state;
}

async function openAccount(page) {
  if (await page.$('.account')) return;
  await page.click('.main-menu-trigger');
  await page.waitForSelector('.dropdown-menu-item', { visible: true });
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.dropdown-menu-item')].find((b) => b.textContent.includes('Account ·'));
    if (!btn) throw new Error('Account menu item not found');
    btn.click();
  });
  await page.waitForSelector('.account', { visible: true });
}

async function closeAccount(page) {
  if (!(await page.$('.account'))) return;
  await page.waitForFunction(() => !document.querySelector('.account .row.spread button')?.disabled);
  await page.click('.account .row.spread button');
  await page.waitForFunction(() => !document.querySelector('.account'));
}

async function waitSynced(page, timeout = 25000) {
  await openAccount(page);
  try {
    await page.waitForFunction(() => {
      const status = document.querySelector('.account [role=status]')?.textContent || '';
      const alert = document.querySelector('.account [role=alert]')?.textContent || '';
      return status.startsWith('Synced') && !alert;
    }, { timeout });
  } catch (err) {
    const diag = await page.evaluate(() => ({
      status: document.querySelector('.account [role=status]')?.textContent || '',
      alert: document.querySelector('.account [role=alert]')?.textContent || '',
    }));
    throw new Error(`waitSynced timed out (${JSON.stringify(diag)}): ${err.message}`);
  }
}

async function clickSyncNow(page) {
  await openAccount(page);
  await page.waitForFunction(() => {
    const btn = [...document.querySelectorAll('.account button')].find((b) => b.textContent?.trim() === 'Sync now');
    return Boolean(btn && !btn.disabled);
  });
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.account button')].find((b) => b.textContent?.trim() === 'Sync now');
    btn.click();
  });
}

async function waitSyncAlert(page, pattern, timeout = 15000) {
  await page.waitForFunction((src, flags) => {
    const alert = document.querySelector('.account [role=alert]')?.textContent || '';
    const btn = [...document.querySelectorAll('.account button')].find((b) => b.textContent?.trim() === 'Sync now');
    return Boolean(btn && !btn.disabled && new RegExp(src, flags).test(alert));
  }, { timeout }, pattern.source, pattern.flags);
  return page.$eval('.account [role=alert]', (e) => e.textContent || '');
}

async function drawStroke(page, points) {
  const beforeCount = await page.evaluate(() => {
    const s = window.moreganize.now().state;
    const board = s.fields.get('app')?.get('board');
    const pf = s.fields.get(board) || new Map();
    return [...pf.entries()].filter(([k, v]) => k.startsWith('ink:') && v).length;
  });
  const [first, ...rest] = points;
  await page.mouse.move(first[0], first[1]);
  await page.mouse.down();
  for (const [x, y] of rest) await page.mouse.move(x, y, { steps: 6 });
  await page.mouse.up();
  await page.waitForFunction((n) => {
    const s = window.moreganize.now().state;
    const board = s.fields.get('app')?.get('board');
    const pf = s.fields.get(board) || new Map();
    return [...pf.entries()].filter(([k, v]) => k.startsWith('ink:') && v).length > n;
  }, {}, beforeCount);
}

async function addProjectTask(page, taskTitle, projectName) {
  const clickLabel = async (name) => {
    const sel = `[aria-label="${name}"]`;
    await page.waitForSelector(sel, { visible: true });
    await page.click(sel);
  };
  await clickLabel('Organize');
  await clickLabel('Inbox');
  await page.waitForSelector('[aria-label="Search everything"]', { visible: true });
  await page.$eval('[aria-label="Search everything"]', (e) => { e.focus(); e.select(); });
  await page.keyboard.press('Backspace');
  await page.type('[aria-label="Search everything"]', taskTitle);
  await clickLabel('Add to Inbox');
  await clickLabel(`Organize ${taskTitle}`);
  await page.waitForSelector('[aria-label="Project name"]', { visible: true });
  await page.type('[aria-label="Project name"]', projectName);
  await page.keyboard.press('Enter');
  await clickLabel('Close editor');
  await page.click('.organizer header button');
  await page.waitForFunction(() => !document.querySelector('.organizer'));
}

async function readStateSummary(page, notebookTitle, fileName) {
  return page.evaluate(async ({ notebookTitle, fileName }) => {
    const m = window.moreganize;
    const s = m.now().state;
    const nodes = [...s.nodes.values()];
    const nb = nodes.find((n) => n.kind === 'notebook' && (s.fields.get(n.id)?.get('title') || n.title || n.meta?.title) === notebookTitle);
    let page1Id = null;
    let strokeIds = [];
    if (nb) {
      const pages = nodes
        .filter((n) => n.kind === 'board' && n.meta?.notebook === nb.id)
        .sort((x, y) => Number(x.meta?.page) - Number(y.meta?.page))
        .map((n) => n.id);
      page1Id = pages[0] || null;
      if (page1Id) {
        const pf = s.fields.get(page1Id) || new Map();
        strokeIds = [...pf.entries()]
          .filter(([k, v]) => k.startsWith('ink:') && typeof v === 'string' && v.length > 0 && !JSON.parse(v).isDeleted)
          .map(([k]) => k)
          .sort();
      }
    }
    const projects = {};
    for (const [id, fmap] of s.fields.entries()) {
      for (const [k, v] of fmap.entries()) {
        if (k.startsWith('project:') && v) {
          const itemTitle = s.fields.get(id)?.get('title') || s.nodes.get(id)?.title || s.nodes.get(id)?.meta?.name || id;
          (projects[String(v)] ??= []).push(itemTitle);
        }
      }
    }
    for (const k of Object.keys(projects)) projects[k].sort();

    const fileNode = nodes.find((n) => n.meta?.name === fileName);
    let fileInfo = null;
    if (fileNode) {
      const blob = await m.getBlob(fileNode.id);
      if (blob) {
        const buf = await blob.arrayBuffer();
        const digest = await crypto.subtle.digest('SHA-256', buf);
        const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
        fileInfo = { id: fileNode.id, name: blob.name || fileNode.meta?.name, type: blob.type, size: blob.size, sha256: hash };
      }
    }
    const sharedNote = s.fields.get('app')?.get('shared-note') ?? null;
    return { nbId: nb?.id ?? null, page1Id, strokeIds, projects, fileInfo, sharedNote };
  }, { notebookTitle, fileName });
}

export default async function (devAPage, shot) {
  devAPage.setDefaultTimeout(12000);
  const cloud = createCloudStore('trial');
  const devA = await attachDeviceTransport(devAPage, cloud);

  const username = 'syncday';
  const password = 'example only 123';
  const notebookTitle = 'Shared Lab';
  const multiBlockFileName = 'dataset.bin';
  const multiBlockSize = 1_600_000; // > 2 * 768 KiB => 3 encrypted cloud blocks

  // --- Phase 1: Device A creates notebook + baseline stroke, then signs up via Account UI ---
  await devAPage.click('.tools-trigger');
  await devAPage.click('.tools .tool-actions button:first-child');
  await devAPage.type('.tools form input', notebookTitle);
  await devAPage.click('.tools form .go');
  await devAPage.waitForFunction(
    () => document.querySelector('.pager .n')?.textContent?.startsWith('1 /') && document.querySelector('.notebook canvas.interactive')
  );
  await wait(350);
  await drawStroke(devAPage, [[360, 260], [420, 310], [480, 250]]);
  const baselineA = await readStateSummary(devAPage, notebookTitle, multiBlockFileName);
  assert.equal(baselineA.strokeIds.length, 1, 'Device A should have 1 baseline stroke');

  await openAccount(devAPage);
  await devAPage.click('[data-mode=create]');
  await devAPage.type('.account [name=setup]', 'trial');
  await devAPage.type('.account [name=name]', username);
  await devAPage.type('.account [name=password]', password);
  await devAPage.type('.account [name=repeat]', password);
  await devAPage.click('.account form .go');
  await waitSynced(devAPage);
  await closeAccount(devAPage);

  // --- Phase 2: Device B (isolated browser context) signs in via Account UI ---
  const devBContext = await devAPage.browser().createBrowserContext();
  const devBPage = await devBContext.newPage();
  const devBErrors = [];
  devBPage.on('pageerror', (e) => devBErrors.push('pageerror: ' + e.message));
  await devBPage.setViewport({ width: 1180, height: 820, deviceScaleFactor: 2, hasTouch: true });
  devBPage.setDefaultTimeout(12000);
  await devBPage.evaluateOnNewDocument(() => {
    try { localStorage.setItem('mg.setup.seen', '1'); } catch {}
  });
  const devB = await attachDeviceTransport(devBPage, cloud);
  await devBPage.goto(devAPage.url(), { waitUntil: 'networkidle0' });

  await openAccount(devBPage);
  await devBPage.click('[data-mode=login]'); // Sign in tab
  await devBPage.type('.account [name=name]', username);
  await devBPage.type('.account [name=password]', password);
  await devBPage.click('.account form .go');
  await waitSynced(devBPage);
  await closeAccount(devBPage);

  // Ensure the synced notebook page 1 is open on Device B (app.board may already point to it after sync)
  const alreadyInNotebook = await devBPage.evaluate(() => Boolean(document.querySelector('.notebook canvas.interactive')));
  if (!alreadyInNotebook) {
    await devBPage.waitForSelector('.cover-page', { visible: true });
    await devBPage.click('.cover-page');
  }
  await devBPage.waitForFunction(
    () => document.querySelector('.pager .n')?.textContent?.startsWith('1 /') && document.querySelector('.notebook canvas.interactive')
  );
  await wait(350);
  const baselineB = await readStateSummary(devBPage, notebookTitle, multiBlockFileName);
  assert.deepEqual(baselineB.strokeIds, baselineA.strokeIds, 'Device B should receive baseline stroke');

  // --- Phase 3: Both devices go OFFLINE and perform independent edits ---
  devA.offline = true;
  devB.offline = true;

  // Device A offline edits: stroke S_A, project "Physics", multi-block file (1.6 MB), shared-note
  await devAPage.bringToFront();
  await drawStroke(devAPage, [[360, 420], [450, 470], [520, 410]]);
  await addProjectTask(devAPage, 'Draft lab report', 'Physics');

  const expectedFileSha256 = await devAPage.evaluate(async ({ name, size }) => {
    const bytes = new Uint8Array(size);
    for (let i = 0; i < size; i++) bytes[i] = (i * 131 + (i >> 8) * 17) & 0xff;
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    await window.moreganize.bringFile(new File([bytes], name, { type: 'application/octet-stream' }));
    window.moreganize.commit('user', [{ op: 'set', node: 'app', field: 'shared-note', value: 'from-a' }]);
    return hash;
  }, { name: multiBlockFileName, size: multiBlockSize });

  // Device B offline edits: stroke S_B on same notebook page 1, project "Chemistry", shared-note
  await devBPage.bringToFront();
  await drawStroke(devBPage, [[600, 260], [670, 340], [740, 280]]);
  await addProjectTask(devBPage, 'Order lab supplies', 'Chemistry');
  await devBPage.evaluate(() => {
    window.moreganize.commit('user', [{ op: 'set', node: 'app', field: 'shared-note', value: 'from-b' }]);
  });

  // Verify offline isolation before reconnect
  const offlineA = await readStateSummary(devAPage, notebookTitle, multiBlockFileName);
  const offlineB = await readStateSummary(devBPage, notebookTitle, multiBlockFileName);
  assert.equal(offlineA.strokeIds.length, 2, 'Device A offline should have baseline + S_A');
  assert.equal(offlineB.strokeIds.length, 2, 'Device B offline should have baseline + S_B');
  assert.notDeepEqual(offlineA.strokeIds, offlineB.strokeIds, 'Offline strokes on A and B must be distinct');
  assert.equal(offlineA.fileInfo?.size, multiBlockSize);
  assert.equal(offlineA.fileInfo?.sha256, expectedFileSha256);
  assert.equal(offlineB.fileInfo, null, 'Device B should not have multi-block file while offline');

  // Verify sync attempt while offline surfaces error without losing local data
  await clickSyncNow(devBPage);
  await waitSyncAlert(devBPage, /Couldn’t reach Moreganize|Offline|Sync returned/i);

  // --- Phase 4: Reconnect Device A and push multi-block file + edits ---
  const blocksBeforeA = cloud.blockCount();
  devA.offline = false;
  await devAPage.bringToFront();
  await clickSyncNow(devAPage);
  await waitSynced(devAPage);
  await closeAccount(devAPage);
  const blocksAddedByA = cloud.blockCount() - blocksBeforeA;
  assert.ok(blocksAddedByA >= 4, `Expected >= 4 blocks (delta + 3 file chunks), got ${blocksAddedByA}`);

  // --- Phase 5: Reconnect Device B with INTERRUPTED PULL (HTTP 503 then corrupted block) -> retry ---
  devB.offline = false;
  await devBPage.bringToFront();

  // Attempt 1: fail the 4th GET /block/... (mid-way through downloading the 3-chunk multi-block file) with HTTP 503
  devB.blockGetsSeen = 0;
  devB.fault = { at: 4, kind: 'http503' };
  await clickSyncNow(devBPage);
  await waitSyncAlert(devBPage, /Sync returned 503/i);
  const afterFail1 = await readStateSummary(devBPage, notebookTitle, multiBlockFileName);
  assert.equal(afterFail1.fileInfo, null, 'Interrupted multi-block file download must not leave partial blob');

  // Attempt 2: fail the 4th GET /block/... with truncated/corrupted bytes (SHA-256 mismatch)
  devB.blockGetsSeen = 0;
  devB.fault = { at: 4, kind: 'corrupt' };
  await clickSyncNow(devBPage);
  await waitSyncAlert(devBPage, /Incomplete sync download/i);
  const afterFail2 = await readStateSummary(devBPage, notebookTitle, multiBlockFileName);
  assert.equal(afterFail2.fileInfo, null, 'Corrupted multi-block file download must be rejected before storing');

  // Attempt 3: clean retry succeeds and pushes Device B's offline edits
  await clickSyncNow(devBPage);
  await waitSynced(devBPage);
  await closeAccount(devBPage);

  // --- Phase 6: Device A pulls Device B's edits -> verify two-way convergence ---
  await devAPage.bringToFront();
  await clickSyncNow(devAPage);
  await waitSynced(devAPage);
  await closeAccount(devAPage);

  // Wait for background filing worker to settle on both devices and do one final sync if filing added ops
  await Promise.all([
    devAPage.evaluate(() => window.moreganize.whenFiled()),
    devBPage.evaluate(() => window.moreganize.whenFiled()),
  ]);
  await clickSyncNow(devAPage);
  await waitSynced(devAPage);
  await closeAccount(devAPage);
  await devBPage.bringToFront();
  await clickSyncNow(devBPage);
  await waitSynced(devBPage);
  await closeAccount(devBPage);
  await devAPage.bringToFront();
  await clickSyncNow(devAPage);
  await waitSynced(devAPage);
  await closeAccount(devAPage);

  const convA = await readStateSummary(devAPage, notebookTitle, multiBlockFileName);
  const convB = await readStateSummary(devBPage, notebookTitle, multiBlockFileName);

  assert.equal(convA.strokeIds.length, 3, 'Device A should have all 3 merged strokes');
  assert.deepEqual(convA.strokeIds, convB.strokeIds, 'Both devices must converge on identical notebook strokes');
  assert.deepEqual(convA.projects, convB.projects, 'Both devices must converge on identical projects');
  assert.deepEqual(convA.projects['Physics'], ['Draft lab report']);
  assert.deepEqual(convA.projects['Chemistry'], ['Order lab supplies']);
  assert.equal(convA.fileInfo?.size, multiBlockSize);
  assert.equal(convA.fileInfo?.sha256, expectedFileSha256);
  assert.deepEqual(convA.fileInfo, convB.fileInfo, 'Both devices must have identical multi-block file');
  assert.ok(['from-a', 'from-b'].includes(convA.sharedNote), 'shared-note must resolve to one of the concurrent values');
  assert.equal(convA.sharedNote, convB.sharedNote, 'Both devices must converge on identical concurrent same-field value');

  // Verify canvas on both devices renders all 3 merged strokes
  const expectedCanvasIds = convA.strokeIds.map((k) => k.slice('ink:'.length)).sort();
  for (const [label, page] of [['A', devAPage], ['B', devBPage]]) {
    const renderedIds = await page.evaluate((wanted) => {
      const present = new Set(window.moreganize.canvas.getSceneElements().filter((e) => !e.isDeleted).map((e) => e.id));
      return wanted.filter((id) => present.has(id)).sort();
    }, expectedCanvasIds);
    assert.deepEqual(renderedIds, expectedCanvasIds, `Device ${label} notebook canvas should render all 3 merged strokes`);
  }
  await devAPage.bringToFront();
  await shot('merge-day-converged');

  // Verify cloud store holds only opaque ciphertext
  cloud.assertOpaque([
    notebookTitle,
    'Draft lab report',
    'Order lab supplies',
    'Physics',
    'Chemistry',
    multiBlockFileName,
    'from-a',
    'from-b',
  ]);

  // --- Phase 7: Reload idempotence on BOTH devices ---
  const seqBeforeReload = cloud.lastSeq();

  for (const [label, page] of [['A', devAPage], ['B', devBPage]]) {
    await page.bringToFront();
    await page.reload({ waitUntil: 'networkidle0' });
    await openAccount(page);
    await page.type('.account [name=password]', password);
    await page.click('.account form .go');
    await waitSynced(page);
    // Verify idle resync after reload publishes zero additional cloud changes or blocks
    const changesAfterLogin = cloud.changeCount();
    const blocksAfterLogin = cloud.blockCount();
    await clickSyncNow(page);
    await waitSynced(page);
    assert.equal(cloud.changeCount(), changesAfterLogin, `Device ${label} idle resync after reload must not publish extra changes`);
    assert.equal(cloud.blockCount(), blocksAfterLogin, `Device ${label} idle resync after reload must not upload extra blocks`);
    await closeAccount(page);
    const afterReload = await readStateSummary(page, notebookTitle, multiBlockFileName);
    assert.deepEqual(afterReload, convA, `Device ${label} state drifted after reload + resync`);
  }

  // Multi-block file (768 KiB chunks) must never be re-uploaded on reload
  assert.ok(
    cloud.maxBlockSizeSince(seqBeforeReload) < 100_000,
    `Reload unexpectedly re-uploaded large block (${cloud.maxBlockSizeSince(seqBeforeReload)} bytes)`
  );

  // Second reload on Device A must be completely silent (0 new changes, 0 new blocks)
  const changesBeforeSecondReload = cloud.changeCount();
  const blocksBeforeSecondReload = cloud.blockCount();
  await devAPage.bringToFront();
  await devAPage.reload({ waitUntil: 'networkidle0' });
  await openAccount(devAPage);
  await devAPage.type('.account [name=password]', password);
  await devAPage.click('.account form .go');
  await waitSynced(devAPage);
  await closeAccount(devAPage);
  assert.equal(cloud.changeCount(), changesBeforeSecondReload, 'Second reload + resync must not publish any cloud changes');
  assert.equal(cloud.blockCount(), blocksBeforeSecondReload, 'Second reload + resync must not upload any cloud blocks');
  const afterSecondReload = await readStateSummary(devAPage, notebookTitle, multiBlockFileName);
  assert.deepEqual(afterSecondReload, convA, 'Device A state drifted after second reload');

  assert.deepEqual(devBErrors, [], `Device B pageerrors: ${devBErrors.join('; ')}`);

  await devBContext.close();
  console.log('PASS: two-device offline edits (same notebook strokes, projects, 3-block file), interrupted pull retries (503 + corrupt block), two-way convergence, opaque ciphertext, and reload idempotence');
}
