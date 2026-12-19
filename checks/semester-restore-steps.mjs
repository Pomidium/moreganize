// 500-paper offline encrypted backup & empty-profile restore verification.
// Runs against current dist via: node checks/shot.mjs checks/semester-restore-steps.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { PDFDocument, rgb } from 'pdf-lib';

const TOTAL_PAPERS = 500;
const JPG_COUNT = 200;
const PNG_COUNT = 200;
const PDF_COUNT = 100;
const SUBJECTS = ['Biology', 'Chemistry', 'Algebra', 'History', 'Physics', 'Literature', 'Civics', 'Geometry'];
const LINK_LABELS = ['related', 'follows', 'about'];

async function makeSyntheticPdfs(count, startIndex) {
  const pdfs = [];
  for (let i = 0; i < count; i++) {
    const num = startIndex + i;
    const subject = SUBJECTS[num % SUBJECTS.length];
    const doc = await PDFDocument.create();
    const page = doc.addPage([240, 160]);
    page.drawRectangle({
      x: 12 + (i % 15),
      y: 12 + ((i * 3) % 20),
      width: 210,
      height: 120,
      color: rgb(((i * 37) % 255) / 255, ((i * 73) % 255) / 255, ((i * 113) % 255) / 255),
      opacity: 0.15,
    });
    page.drawText(`Semester Paper #${num} (${subject})`, { x: 20, y: 110, size: 12 });
    page.drawText(`Synthetic PDF fixture ${i + 1} of ${count}`, { x: 20, y: 86, size: 9 });
    const bytes = await doc.save();
    assert.equal(Buffer.from(bytes.subarray(0, 5)).toString('ascii'), '%PDF-', `PDF ${num} missing %PDF- header`);
    pdfs.push({
      num,
      subject,
      base64: Buffer.from(bytes).toString('base64'),
    });
  }
  return pdfs;
}

export default async function (page) {
  const t0 = Date.now();
  const dir = mkdtempSync(join(tmpdir(), 'mg-semester-restore-'));
  const password = 'semester-backup-pass-' + Date.now();
  const ctx = await page.browser().createBrowserContext();
  const errors = [];

  const startOffline = async (p) => {
    p.setDefaultTimeout(120_000);
    p.on('pageerror', (err) => errors.push('pageerror: ' + err.message));
    await p.waitForSelector('canvas.interactive');
    await p.evaluate(async () => {
      window.moreganize.enableSemantic(false);
      await navigator.serviceWorker.ready;
    });
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    await p.setOfflineMode(true);
  };

  const openAccount = async (p) => {
    await p.click('.setup-dock [aria-label=Account]');
    await p.waitForSelector('.account-entry');
  };

  const collectSnapshot = async (p) =>
    p.evaluate(async () => {
      const m = window.moreganize;
      const s = m.now().state;
      const keys = await m.blobKeys();
      const blobs = [];
      for (const id of keys) {
        const file = await m.getBlob(id);
        const buf = await file.arrayBuffer();
        const digest = await crypto.subtle.digest('SHA-256', buf);
        const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
        blobs.push({
          id,
          name: file.name,
          type: file.type,
          size: file.size,
          sha256,
        });
      }
      blobs.sort((a, b) => a.id.localeCompare(b.id));

      const papers = [];
      const annotations = [];
      for (const [id, node] of s.nodes) {
        if (!id.startsWith('paper-')) continue;
        papers.push({
          id,
          kind: node.kind,
          title: node.title,
          text: node.text,
          meta: node.meta,
        });
        const fields = s.fields.get(id);
        if (fields) {
          for (const [k, v] of fields) {
            if (k.startsWith('markup:1:')) {
              annotations.push({ id, field: k, value: v });
            }
          }
        }
      }
      papers.sort((a, b) => a.id.localeCompare(b.id));
      annotations.sort((a, b) => a.id.localeCompare(b.id) || a.field.localeCompare(b.field));

      const links = s.edges
        .filter((e) => e.from.startsWith('paper-') && e.to.startsWith('paper-'))
        .map((e) => ({ from: e.from, to: e.to, label: e.label }))
        .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.label.localeCompare(b.label));

      return { blobs, papers, annotations, links };
    });

  try {
    const pdfs = await makeSyntheticPdfs(PDF_COUNT, JPG_COUNT + PNG_COUNT + 1);
    await startOffline(page);

    const cdp = await page.createCDPSession();
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });

    // Generate 200 JPEGs + 200 PNGs on browser canvas + decode 100 PDFs, bulk seed via real store API.
    const seeded = await page.evaluate(
      async ({ total, jpgCount, pngCount, subjects, linkLabels, pdfs }) => {
        const m = window.moreganize;
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 120;
        const g = canvas.getContext('2d');
        if (!g) throw Error('2D canvas context unavailable');

        const toBlob = (mime, quality) =>
          new Promise((resolve, reject) => {
            canvas.toBlob((b) => (b ? resolve(b) : reject(Error('toBlob failed for ' + mime))), mime, quality);
          });

        const shaHex = async (buf) => {
          const digest = await crypto.subtle.digest('SHA-256', buf);
          return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
        };

        const decodeBase64 = (b64) => {
          const bin = atob(b64);
          const out = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
          return out;
        };

        const baseTime = 1760000000000;
        const expectedBlobs = [];
        const expectedAnnotations = [];
        const expectedLinks = [];
        let pendingOps = [];

        const flushOps = async () => {
          if (!pendingOps.length) return;
          m.commit('user', pendingOps);
          pendingOps = [];
          await m.ensureSaved();
        };

        for (let i = 1; i <= total; i++) {
          const id = 'paper-' + String(i).padStart(3, '0');
          const subject = subjects[i % subjects.length];
          const ts = baseTime + i * 3600_000;
          let file;
          let kind = 'scan';

          if (i <= jpgCount + pngCount) {
            const isJpg = i <= jpgCount;
            const mime = isJpg ? 'image/jpeg' : 'image/png';
            const ext = isJpg ? 'jpg' : 'png';
            g.fillStyle = `hsl(${(i * 47) % 360}, 35%, 94%)`;
            g.fillRect(0, 0, 160, 120);
            g.strokeStyle = `hsl(${(i * 83) % 360}, 65%, 35%)`;
            g.lineWidth = 2;
            g.strokeRect(6 + (i % 10), 6 + ((i * 3) % 10), 140 - (i % 12), 100 - ((i * 5) % 12));
            g.beginPath();
            g.moveTo(14, 24 + (i % 40));
            g.lineTo(146, 96 - ((i * 7) % 40));
            g.stroke();
            g.fillStyle = '#111111';
            g.font = '12px sans-serif';
            g.fillText(`${subject} #${i}`, 16, 48);
            g.font = '10px monospace';
            g.fillText(`${ext.toUpperCase()} ${id} t=${i * 13}`, 16, 72);
            const blob = await toBlob(mime, isJpg ? 0.72 : undefined);
            const bytes = new Uint8Array(await blob.arrayBuffer());
            if (isJpg && !(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) {
              throw Error(`Invalid JPEG header for ${id}`);
            }
            if (!isJpg && !(bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)) {
              throw Error(`Invalid PNG header for ${id}`);
            }
            file = new File([bytes], `${id}-${subject.toLowerCase()}.${ext}`, { type: mime, lastModified: ts });
          } else {
            const pdfEntry = pdfs[i - jpgCount - pngCount - 1];
            const bytes = decodeBase64(pdfEntry.base64);
            file = new File([bytes], `${id}-${subject.toLowerCase()}.pdf`, { type: 'application/pdf', lastModified: ts });
            kind = 'file';
          }

          const sha256 = await shaHex(await file.arrayBuffer());
          await m.putBlob(id, file);
          expectedBlobs.push({ id, name: file.name, type: file.type, size: file.size, sha256 });

          const annField = `markup:1:ann-${String(i).padStart(3, '0')}`;
          const annValue = JSON.stringify({
            color: i % 2 === 0 ? '#1d4ed8' : '#b91c1c',
            size: 2 + (i % 4),
            points: [
              [10 + (i % 50), 15 + (i % 40), 500],
              [40 + ((i * 3) % 80), 55 + ((i * 5) % 60), 480],
            ],
          });
          expectedAnnotations.push({ id, field: annField, value: annValue });

          const meta = {
            name: file.name,
            type: file.type,
            ...(kind === 'file' ? { pages: '1' } : { scanned: String(ts) }),
          };
          pendingOps.push(
            {
              op: 'add',
              node: {
                id,
                kind,
                title: `${subject} Sheet ${i}`,
                text: `Semester ${subject} worksheet ${i} (${file.name})`,
                meta,
              },
            },
            { op: 'set', node: id, field: annField, value: annValue },
            { op: 'set', node: id, field: 'added', value: String(ts) },
            { op: 'tag', node: id, tag: subject.toLowerCase() },
          );

          if (i % 50 === 0) await flushOps();
        }
        await flushOps();

        // Create 500 links across the 500 papers.
        for (let i = 1; i <= total; i++) {
          const from = 'paper-' + String(i).padStart(3, '0');
          const to = 'paper-' + String((i % total) + 1).padStart(3, '0');
          const label = linkLabels[i % linkLabels.length];
          expectedLinks.push({ from, to, label });
          pendingOps.push({ op: 'link', from, to, label });
          if (i % 100 === 0) await flushOps();
        }
        await flushOps();

        expectedBlobs.sort((a, b) => a.id.localeCompare(b.id));
        expectedAnnotations.sort((a, b) => a.id.localeCompare(b.id) || a.field.localeCompare(b.field));
        expectedLinks.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.label.localeCompare(b.label));

        return { expectedBlobs, expectedAnnotations, expectedLinks };
      },
      { total: TOTAL_PAPERS, jpgCount: JPG_COUNT, pngCount: PNG_COUNT, subjects: SUBJECTS, linkLabels: LINK_LABELS, pdfs },
    );

    // Sanity check the seeded ground truth.
    assert.equal(seeded.expectedBlobs.length, TOTAL_PAPERS);
    assert.equal(new Set(seeded.expectedBlobs.map((b) => b.sha256)).size, TOTAL_PAPERS, 'All 500 blobs must have distinct SHA-256 hashes');
    assert.equal(seeded.expectedAnnotations.length, TOTAL_PAPERS);
    assert.equal(seeded.expectedLinks.length, TOTAL_PAPERS);

    const preBackup = await collectSnapshot(page);
    assert.deepEqual(preBackup.blobs, seeded.expectedBlobs, 'Pre-backup blobs must match seeded ground truth');
    assert.deepEqual(preBackup.annotations, seeded.expectedAnnotations, 'Pre-backup annotations must match seeded ground truth');
    assert.deepEqual(preBackup.links, seeded.expectedLinks, 'Pre-backup links must match seeded ground truth');

    // Offline password-protected .mgz download via actual UI.
    await openAccount(page);
    await page.click('.local-copy');
    await page.type('[name=password]', password);
    await page.type('[name=repeat]', password);
    await page.click('.account-entry .go');
    await page.waitForSelector('.account [name=file]');

    let mgzName;
    for (let i = 0; i < 300 && !mgzName; i++) {
      mgzName = readdirSync(dir).find((f) => f.endsWith('.mgz'));
      if (!mgzName) await wait(100);
    }
    assert.ok(mgzName, 'Offline .mgz backup download did not appear');
    const mgzPath = join(dir, mgzName);
    const mgzBytes = readFileSync(mgzPath);
    assert.equal(mgzBytes.subarray(0, 4).toString('ascii'), 'MGZ1', 'Downloaded backup must have MGZ1 header');
    assert.ok(!mgzBytes.includes(Buffer.from('Semester Biology worksheet')), 'Backup payload must be encrypted');

    // Restore into a completely empty isolated browser profile (offline).
    const fresh = await ctx.newPage();
    await fresh.evaluateOnNewDocument(() => localStorage.setItem('mg.setup.seen', '2'));
    await fresh.goto(page.url(), { waitUntil: 'networkidle0' });
    await startOffline(fresh);

    const emptyState = await fresh.evaluate(async () => ({
      nodes: window.moreganize.now().state.nodes.size,
      blobs: (await window.moreganize.blobKeys()).length,
      owner: localStorage.getItem('mg.vault.owner'),
    }));
    assert.deepEqual(emptyState, { nodes: 0, blobs: 0, owner: null }, 'Restore target profile must start empty');

    await openAccount(fresh);
    await fresh.click('[data-mode=file]');
    await fresh.waitForSelector('[name=file]');
    await (await fresh.$('[name=file]')).uploadFile(mgzPath);
    await fresh.type('[name=password]', password);
    await fresh.click('.verify-copy');
    await fresh.waitForFunction(() => document.querySelector('.account [role=status]')?.textContent?.startsWith('Verified'));
    const verifyMsg = await fresh.$eval('.account [role=status]', (el) => el.textContent || '');
    assert.match(verifyMsg, /Attachments: 500 · Records: 3500/);

    await fresh.click('.account-entry .go');
    await fresh.waitForFunction(() => document.querySelector('.account h3')?.textContent?.trim() === 'Portable board');

    const verifyRestored = async (stage) => {
      const restored = await collectSnapshot(fresh);
      assert.equal(restored.blobs.length, TOTAL_PAPERS, `${stage}: expected ${TOTAL_PAPERS} blobs`);
      assert.equal(restored.papers.length, TOTAL_PAPERS, `${stage}: expected ${TOTAL_PAPERS} paper nodes`);
      assert.equal(restored.annotations.length, TOTAL_PAPERS, `${stage}: expected ${TOTAL_PAPERS} annotations`);
      assert.equal(restored.links.length, TOTAL_PAPERS, `${stage}: expected ${TOTAL_PAPERS} links`);
      assert.deepEqual(restored.blobs, seeded.expectedBlobs, `${stage}: blob hashes/metadata mismatch`);
      assert.deepEqual(restored.papers, preBackup.papers, `${stage}: paper nodes mismatch`);
      assert.deepEqual(restored.annotations, seeded.expectedAnnotations, `${stage}: annotations mismatch`);
      assert.deepEqual(restored.links, seeded.expectedLinks, `${stage}: links mismatch`);
    };

    await verifyRestored('after-import');

    // Reload the restored profile offline and verify everything persists intact.
    await fresh.reload({ waitUntil: 'domcontentloaded' });
    await fresh.waitForSelector('canvas.interactive');
    await fresh.waitForFunction((n) => window.moreganize.now().state.nodes.size >= n, {}, TOTAL_PAPERS);
    await verifyRestored('after-reload');

    assert.deepEqual(errors, [], 'Unexpected browser page errors');
    const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
    const totalBlobBytes = seeded.expectedBlobs.reduce((sum, b) => sum + b.size, 0);
    console.log(
      `PASS: 500-paper offline backup/restore (${JPG_COUNT} JPG, ${PNG_COUNT} PNG, ${PDF_COUNT} PDF; ` +
        `${totalBlobBytes} raw bytes -> ${mgzBytes.length} .mgz bytes; 500 distinct SHA-256 hashes, ` +
        `500 annotations, 500 links verified after import and after reload in ${elapsedSec}s)`,
    );
  } finally {
    await ctx.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
