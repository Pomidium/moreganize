import {PDFDocument} from 'pdf-lib';
// PaperDesk: upload 2 synthetic images directly to desk side by side, write across both without intermediate clicks, verify per-id markup survives reload.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default async function (page, shot) {
  const dir = mkdtempSync(join(tmpdir(), 'paper-desk-'));
  page.setDefaultTimeout(20000);

  const makeSheet = async (filename, title, accent) => {
    const b64 = await page.evaluate(
      (label, color) => {
        const c = document.createElement('canvas');
        c.width = 600;
        c.height = 800;
        const g = c.getContext('2d');
        g.fillStyle = '#f8f7f2';
        g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = color;
        g.fillRect(0, 0, c.width, 28);
        g.fillStyle = '#18222f';
        g.font = 'bold 36px Helvetica, Arial, sans-serif';
        g.fillText(label, 48, 110);
        g.font = '24px Helvetica, Arial, sans-serif';
        g.fillText('Synthetic test worksheet for PaperDesk.', 48, 180);
        return c.toDataURL('image/png').split(',')[1];
      },
      title,
      accent,
    );
    const filePath = join(dir, filename);
    writeFileSync(filePath, Buffer.from(b64, 'base64'));
    return filePath;
  };

  try {
    const file1 = await makeSheet('desk-sheet-1.png', 'Physics Lab Sheet 1', '#2b6cb0');
    const file2 = await makeSheet('desk-sheet-2.png', 'Physics Lab Sheet 2', '#2f855a');

    const input = await page.waitForSelector('.app > input[type=file][multiple]');
    await input.uploadFile(file1, file2);

    // Wait for both sheets to unfold and finish loading their writable FileInk layers.
    await page.waitForFunction(
      () => document.querySelectorAll('.paper-desk-sheet[data-loaded="1"] .file-ink').length >= 2,
      { timeout: 30000 },
    );

    const sheets = await page.evaluate(() => {
      const list = [...document.querySelectorAll('.paper-desk-sheet[data-loaded="1"]')].map((el) => {
        const ink = el.querySelector('.file-ink');
        const r = ink.getBoundingClientRect();
        return {
          id: el.dataset.paperId,
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
        };
      });
      return list.sort((a, b) => a.x - b.x);
    });

    assert.equal(sheets.length, 2, 'expected 2 unfolded sheets on PaperDesk');
    assert.notEqual(sheets[0].id, sheets[1].id, 'expected 2 distinct paper node ids');
    for (const s of sheets) {
      assert.ok(s.width > 40 && s.height > 40, `sheet ${s.id} has non-visible ink rect`);
    }
    assert.ok(
      sheets[0].x + sheets[0].width <= sheets[1].x + 2,
      'expected unfolded sheets side by side without overlapping',
    );

    // Write one mouse stroke on sheet 1, then immediately one on sheet 2 with zero intermediate clicks.
    const drawStroke = async (rect, dyRatio) => {
      const x0 = rect.x + rect.width * 0.2;
      const y0 = rect.y + rect.height * dyRatio;
      const x1 = rect.x + rect.width * 0.78;
      const y1 = rect.y + rect.height * (dyRatio + 0.14);
      await page.mouse.move(x0, y0);
      await page.mouse.down();
      await page.mouse.move(x1, y1, { steps: 10 });
      await page.mouse.up();
    };

    await drawStroke(sheets[0], 0.3);
    await drawStroke(sheets[1], 0.48);

    const readMarkup = () =>
      page.evaluate((ids) => {
        const fields = window.moreganize.now().state.fields;
        const out = {};
        for (const id of ids) {
          const map = fields.get(id);
          const keys = [...(map ?? [])]
            .filter(([k, v]) => k.startsWith('markup:1:') && v)
            .map(([k]) => k)
            .sort();
          const domCount = document.querySelectorAll(
            `.paper-desk-sheet[data-paper-id="${id}"] .file-ink path[data-field]`,
          ).length;
          out[id] = { keys, domCount };
        }
        return out;
      }, sheets.map((s) => s.id));

    await page.waitForFunction(
      (ids) =>
        ids.every(
          (id) =>
            document.querySelectorAll(
              `.paper-desk-sheet[data-paper-id="${id}"] .file-ink path[data-field]`,
            ).length >= 1,
        ),
      { timeout: 5000 },
      sheets.map((s) => s.id),
    );

    const beforeReload = await readMarkup();
    for (const s of sheets) {
      assert.equal(beforeReload[s.id].keys.length, 1, `expected 1 markup entry for ${s.id} before reload`);
      assert.equal(beforeReload[s.id].domCount, 1, `expected 1 rendered path for ${s.id} before reload`);
    }
    assert.notEqual(
      beforeReload[sheets[0].id].keys[0],
      beforeReload[sheets[1].id].keys[0],
      'markup keys should be distinct per sheet',
    );

    assert.equal(await page.$$eval('[data-packet-size="2"]',els=>els.length),2,'infer a packet from sequential names and matching headings');
    await shot?.('paper-desk');
    // The virtual packet is also a real ordered PDF on demand, with both marks.
    await page.click('.paper-desk-expand');
    await page.waitForSelector('.book-reader .packet-export');
    await page.evaluate(()=>{const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=async function(){
      HTMLAnchorElement.prototype.click=click;
      window.packetBytes=Array.from(new Uint8Array(await (await fetch(this.href)).arrayBuffer()));
    };});
    await page.click('.packet-export');
    await page.waitForFunction(()=>!!window.packetBytes);
    const doc=await PDFDocument.load(Uint8Array.from(await page.evaluate(()=>window.packetBytes)));
    assert.equal(doc.getPageCount(),2);
    for(const sheet of doc.getPages())assert.ok(sheet.node.Contents().size()>1,'page has background + markup');
    await page.click('[aria-label="Next packet sheet"]');
    await page.waitForFunction(id=>document.querySelector('[aria-label="Switch file"]')?.value===id,{},sheets[1].id);
    await page.click('.book-reader .file-switch button');
    const request=async q=>{await page.type('.ask form input',q);await page.keyboard.press('Enter');};
    await request('make them separate pages');
    await page.waitForFunction(()=>!document.querySelector('[data-packet-size]'));
    assert.equal(await page.$$eval('.paper-desk-join',els=>els.length),2);
    await page.click('.paper-desk-join');
    await page.waitForSelector('[data-packet-size="2"]');
    await page.click('.paper-desk-split');
    await page.waitForFunction(()=>!document.querySelector('[data-packet-size]'));
    assert.deepEqual(await readMarkup(),beforeReload,'corrections retain all ink');

    // Flush persistence before reload.
    await page.evaluate(() => window.moreganize.ensureSaved?.());
    await page.reload({ waitUntil: 'networkidle0' });

    await page.waitForFunction(
      (ids) =>
        ids.every(
          (id) =>
            document.querySelectorAll(
              `.paper-desk-sheet[data-paper-id="${id}"][data-loaded="1"] .file-ink path[data-field]`,
            ).length >= 1,
        ),
      { timeout: 20000 },
      sheets.map((s) => s.id),
    );

    assert.equal(await page.$('[data-packet-size]'),null,'split correction persists');
    const afterReload = await readMarkup();
    for (const s of sheets) {
      assert.deepEqual(
        afterReload[s.id].keys,
        beforeReload[s.id].keys,
        `expected per-id markup to survive reload for ${s.id}`,
      );
      assert.equal(afterReload[s.id].domCount, 1, `expected 1 rendered path after reload for ${s.id}`);
    }

    console.log('PASS: PaperDesk side-by-side upload, continuous multi-sheet strokes, per-id reload persistence');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
