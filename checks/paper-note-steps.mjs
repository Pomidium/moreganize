import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default async function (page, shot) {
  page.setDefaultTimeout(15000);
  const dir = mkdtempSync(join(tmpdir(), 'paper-note-'));
  const cdp = await page.createCDPSession();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const pen = (type, x, y) =>
    cdp.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: 1,
      pointerType: 'pen',
      force: 0.65,
    });

  const drawInkOnReaderPage = async (pageNum) => {
    const sel = `.book-reader .file-ink[data-page="${pageNum}"]`;
    await page.waitForSelector(sel, { visible: true });
    await wait(250);
    const { x, y, width, height } = await page.$eval(sel, (e) => e.getBoundingClientRect().toJSON());
    const x0 = x + width * 0.2;
    const y0 = y + height * 0.35;
    await pen('mousePressed', x0, y0);
    for (let i = 1; i <= 12; i++) {
      await pen('mouseMoved', x0 + width * 0.03 * i, y0 + height * 0.03 * Math.sin(i));
    }
    await pen('mouseReleased', x0 + width * 0.38, y0);
    await page.waitForFunction(
      (s) => document.querySelectorAll(`${s} path[data-field]`).length >= 1,
      {},
      sel,
    );
  };

  const askBoard = async (query) => {
    const sel = '.ask input[type=text]';
    await page.waitForSelector(sel, { visible: true });
    await page.click(sel);
    await page.evaluate((s) => {
      const el = document.querySelector(s);
      el.focus();
      el.setSelectionRange(0, el.value.length);
    }, sel);
    await page.keyboard.press('Backspace');
    await page.type(sel, query);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.querySelector('.ask .spin'));
    await wait(400);
  };

  const collapseAllDeskSheets = async () => {
    await page.evaluate(() => {
      const m = window.moreganize;
      const ops = [...m.now().state.nodes.keys()]
        .filter((id) => m.now().state.fields.get(id)?.get('desk:board:home') === '1')
        .map((node) => ({ op: 'set', node, field: 'desk:board:home', value: '' }));
      if (ops.length) m.commit('user', ops);
    });
    await page.waitForFunction(() => document.querySelectorAll('.paper-desk-sheet').length === 0);
  };

  const openNoteDialog = async () => {
    await page.waitForSelector('.ink-tools [aria-label="Searchable note"]', { visible: true });
    await page.click('.ink-tools [aria-label="Searchable note"]');
    await page.waitForSelector('form[aria-label="Searchable paper note"]', { visible: true });
  };

  const closeReader = async () => {
    await page.click('.book-reader .file-switch button');
    await page.waitForSelector('.book-reader', { hidden: true });
  };

  const openReaderFor = async (id) => {
    const expandSel = `.paper-desk-sheet[data-paper-id="${id}"] .paper-desk-expand`;
    await page.waitForSelector(expandSel, { visible: true });
    await page.click(expandSel);
    await page.waitForSelector('.book-reader', { visible: true });
  };

  const setTextareaValue = async (text) => {
    const sel = 'form[aria-label="Searchable paper note"] textarea[aria-label="Paper note"]';
    await page.waitForSelector(sel, { visible: true });
    await page.click(sel);
    await page.evaluate((s) => {
      const el = document.querySelector(s);
      el.focus();
      el.setSelectionRange(0, el.value.length);
    }, sel);
    await page.keyboard.press('Backspace');
    if (text) await page.type(sel, text);
  };

  const deskIds = () =>
    page.$$eval('.paper-desk-sheet', (els) => els.map((e) => e.dataset.paperId));

  try {
    // 1. Build a real 2-page PDF and a real PNG image with neutral text (no search keywords).
    const doc = await PDFDocument.create();
    const p1 = doc.addPage([600, 800]);
    p1.drawText('Blank grid worksheet page 1.', { x: 40, y: 740, size: 16 });
    const p2 = doc.addPage([600, 800]);
    p2.drawText('Blank grid worksheet page 2.', { x: 40, y: 740, size: 16 });
    const pdfPath = join(dir, 'Worksheet_Alpha.pdf');
    writeFileSync(pdfPath, await doc.save());

    const pngB64 = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 500;
      c.height = 650;
      const g = c.getContext('2d');
      g.fillStyle = '#faf9f5';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#222';
      g.font = 'bold 28px Arial';
      g.fillText('Reference Diagram', 40, 100);
      return c.toDataURL('image/png').split(',')[1];
    });
    const pngPath = join(dir, 'Diagram_Beta.png');
    writeFileSync(pngPath, Buffer.from(pngB64, 'base64'));

    // Upload both real attachments through the app file input.
    const input = await page.waitForSelector('.app > input[type=file][multiple]');
    await input.uploadFile(pdfPath, pngPath);
    await page.waitForFunction(
      () => document.querySelectorAll('.paper-desk-sheet[data-loaded="1"]').length >= 2,
      { timeout: 25000 },
    );

    const { pdfId, imgId } = await page.evaluate(() => {
      const nodes = [...window.moreganize.now().state.nodes.values()];
      const pdf = nodes.find((n) => n.meta.name === 'Worksheet_Alpha.pdf');
      const img = nodes.find((n) => n.meta.name === 'Diagram_Beta.png');
      return { pdfId: pdf?.id, imgId: img?.id };
    });
    assert.ok(pdfId && imgId, 'expected both uploaded attachments in state');

    // 2. Open the PDF in BookReader and draw real ink on page 1.
    await openReaderFor(pdfId);
    await drawInkOnReaderPage(1);

    // 3. Open PaperNote dialog and verify offline UI + ink preview.
    assert.equal(
      await page.$eval('.ink-tools [aria-label="Searchable note"]', (e) => e.textContent.trim()),
      'Searchable note',
    );
    await openNoteDialog();
    assert.equal(
      await page.$eval('form[aria-label="Searchable paper note"] h2', (e) => e.textContent.trim()),
      'Searchable note · Page 1',
    );
    await page.waitForFunction(() => {
      const img = document.querySelector('form[aria-label="Searchable paper note"] img[alt="Snapshot of your ink"]');
      return !!img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0;
    });
    const hasAiButton = await page.evaluate(() =>
      [...document.querySelectorAll('form[aria-label="Searchable paper note"] button')].some((b) =>
        b.textContent.includes('Transcribe with AI'),
      ),
    );
    assert.equal(hasAiButton, false, 'Transcribe with AI should be hidden when no API key is configured');
    assert.equal(
      await page.$eval('form[aria-label="Searchable paper note"] .go', (b) => b.disabled),
      true,
      'Save note should be disabled before any edit',
    );

    // 4. Enter manual searchable words offline and save.
    const initialNote = 'stoichiometry limiting reagent titration curve';
    await setTextareaValue(initialNote);
    assert.deepEqual(
      await page.$eval('form[aria-label="Searchable paper note"] .go', (b) => ({
        disabled: b.disabled,
        text: b.textContent.trim(),
      })),
      { disabled: false, text: 'Save note' },
    );
    await shot('paper-note-dialog');
    await page.click('form[aria-label="Searchable paper note"] .go');
    await page.waitForSelector('form[aria-label="Searchable paper note"]', { hidden: true });

    assert.equal(
      await page.$eval('.ink-tools [aria-label="Searchable note"]', (e) => e.textContent.trim()),
      'Edit note',
    );
    assert.equal(
      await page.evaluate((id) => window.moreganize.now().state.fields.get(id)?.get('paperNote:1'), pdfId),
      initialNote,
    );
    await closeReader();

    // 5. Go offline, collapse sheets, and verify board search finds the PDF via paperNote:1.
    await collapseAllDeskSheets();
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await page.setOfflineMode(true);
    await askBoard('stoichiometry');
    await page.waitForSelector(`.paper-desk-sheet[data-paper-id="${pdfId}"][data-loaded="1"]`);
    assert.deepEqual(await deskIds(), [pdfId], 'board search should unfold only the PDF with the matching paper note');
    await shot('paper-note-search');

    // 6. Reload and verify persistence of paperNote:1, ink strokes, and offline board search.
    await page.setOfflineMode(false);
    await page.evaluate(() => window.moreganize.ensureSaved('PaperNote'));
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector(`.paper-desk-sheet[data-paper-id="${pdfId}"][data-loaded="1"]`);
    const persisted = await page.evaluate((id) => {
      const fields = window.moreganize.now().state.fields.get(id);
      return {
        note: fields?.get('paperNote:1') ?? '',
        marks: [...(fields ?? [])].filter(([k, v]) => k.startsWith('markup:1:') && v).length,
      };
    }, pdfId);
    assert.equal(persisted.note, initialNote, 'paperNote:1 should survive reload');
    assert.ok(persisted.marks >= 1, 'ink strokes should survive reload');

    await collapseAllDeskSheets();
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await page.setOfflineMode(true);
    await askBoard('titration');
    await page.waitForSelector(`.paper-desk-sheet[data-paper-id="${pdfId}"][data-loaded="1"]`);
    assert.deepEqual(await deskIds(), [pdfId], 'offline board search should still match persisted note after reload');

    // 7. Edit the note and verify board search reflects the updated words (old word gone, new word matches).
    await openReaderFor(pdfId);
    assert.equal(
      await page.$eval('.ink-tools [aria-label="Searchable note"]', (e) => e.textContent.trim()),
      'Edit note',
    );
    await openNoteDialog();
    assert.equal(
      await page.$eval('form[aria-label="Searchable paper note"] textarea[aria-label="Paper note"]', (e) => e.value),
      initialNote,
    );
    const updatedNote = 'chromatography solvent front retention factor';
    await setTextareaValue(updatedNote);
    await page.click('form[aria-label="Searchable paper note"] .go');
    await page.waitForSelector('form[aria-label="Searchable paper note"]', { hidden: true });
    assert.equal(
      await page.evaluate((id) => window.moreganize.now().state.fields.get(id)?.get('paperNote:1'), pdfId),
      updatedNote,
    );
    await closeReader();

    await collapseAllDeskSheets();
    await askBoard('stoichiometry');
    assert.deepEqual(await deskIds(), [], 'removed words from edited note should no longer match on board');
    await askBoard('chromatography');
    await page.waitForSelector(`.paper-desk-sheet[data-paper-id="${pdfId}"][data-loaded="1"]`);
    assert.deepEqual(await deskIds(), [pdfId], 'updated words from edited note should match on board');

    // 8. Erase/remove the note, verify button reverts, ink remains intact, and search no longer matches.
    await openReaderFor(pdfId);
    await openNoteDialog();
    await setTextareaValue('');
    assert.deepEqual(
      await page.$eval('form[aria-label="Searchable paper note"] .go', (b) => ({
        disabled: b.disabled,
        text: b.textContent.trim(),
      })),
      { disabled: false, text: 'Remove note' },
    );
    await page.click('form[aria-label="Searchable paper note"] .go');
    await page.waitForSelector('form[aria-label="Searchable paper note"]', { hidden: true });
    assert.equal(
      await page.$eval('.ink-tools [aria-label="Searchable note"]', (e) => e.textContent.trim()),
      'Searchable note',
    );
    await closeReader();

    await collapseAllDeskSheets();
    await askBoard('chromatography');
    assert.deepEqual(await deskIds(), [], 'removed note should no longer match on board');

    // Reload once more to verify removal persisted while ink remained intact.
    await page.setOfflineMode(false);
    await page.evaluate(() => window.moreganize.ensureSaved('PaperNoteRemove'));
    await page.reload({ waitUntil: 'networkidle0' });
    const afterRemove = await page.evaluate((id) => {
      const fields = window.moreganize.now().state.fields.get(id);
      return {
        note: fields?.get('paperNote:1') ?? '',
        marks: [...(fields ?? [])].filter(([k, v]) => k.startsWith('markup:1:') && v).length,
      };
    }, pdfId);
    assert.equal(afterRemove.note, '', 'removed note should stay empty after reload');
    assert.ok(afterRemove.marks >= 1, 'removing note must not erase ink strokes');

    console.log(
      'PASS: real PDF/image upload, ink preview, offline manual PaperNote save/edit/remove, board search, and reload persistence',
    );
  } finally {
    await page.setOfflineMode(false).catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
}
