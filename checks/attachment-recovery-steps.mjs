// Disposable profile only. Faults disappear when the document reloads.
import assert from 'node:assert/strict';

// 1x1 red PNG as a real inline drawing image attachment.
const PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

export default async function (page) {
  page.setDefaultTimeout(7000);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const warnings = [];
  page.on('dialog', async (d) => {
    warnings.push(d.message());
    await d.accept();
  });

  const paper = (n) =>
    page.waitForFunction(
      (n) =>
        document.querySelector('.pager .n')?.textContent.startsWith(n + ' /') &&
        document.querySelector('.notebook canvas.interactive'),
      {},
      n
    );

  // Create a notebook so we can exercise sheet navigation (page 1 <-> page 2).
  await page.click('.tools-trigger');
  await page.click('.tools .tool-actions button:first-child');
  await page.type('.tools form input', 'Attachment recovery');
  await page.click('.tools form .go');
  await paper(1);
  await wait(300);

  // Inject synthetic quota failure specifically on Alabaster database blob writes
  // (`moreganize.db`), while event journal writes (`mg.edit.1:`) still succeed.
  // This isolates the silent inline-image loss bug.
  const faultBlobWrite = () =>
    page.evaluate(() => {
      const origPut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.transaction?.db?.name === 'moreganize-alabaster' && key === 'moreganize.db') {
          throw new DOMException('Test: storage full for attachment', 'QuotaExceededError');
        }
        return origPut.call(this, value, key);
      };
      window.restoreStorage = () => {
        IDBObjectStore.prototype.put = origPut;
      };
    });

  const insertInlineImage = async (fileId, elId, x) => {
    await page.evaluate(
      ({ fileId, elId, x, dataURL }) => {
        const api = window.moreganize.canvas;
        api.addFiles([
          {
            id: fileId,
            mimeType: 'image/png',
            dataURL,
            created: Date.now(),
          },
        ]);
        const existing = api.getSceneElements();
        const img = {
          id: elId,
          type: 'image',
          x,
          y: 220,
          width: 120,
          height: 120,
          angle: 0,
          strokeColor: 'transparent',
          backgroundColor: 'transparent',
          fillStyle: 'solid',
          strokeWidth: 2,
          strokeStyle: 'solid',
          roughness: 1,
          opacity: 100,
          groupIds: [],
          frameId: null,
          roundness: null,
          seed: Math.floor(Math.random() * 1e9),
          version: 1,
          versionNonce: Math.floor(Math.random() * 1e9),
          isDeleted: false,
          boundElements: null,
          updated: Date.now(),
          link: null,
          locked: false,
          status: 'saved',
          fileId,
          scale: [1, 1],
        };
        api.updateScene({ elements: [...existing, img] });
      },
      { fileId, elId, x, dataURL: PNG_DATA_URL }
    );
    // Trigger settle via pointerup / debounce.
    await page.mouse.click(200, 200);
    await wait(700);
  };

  const exportBlocked = () =>
    page.evaluate(() =>
      Promise.all(
        [1, 2].map(() =>
          window.moreganize
            .exportDatabase()
            .then(
              () => false,
              (e) => e.message.includes('Backup paused')
            )
        )
      )
    );

  // 1. Fail inline image save under quota fault.
  const file1 = 'img-file-1';
  const el1 = 'img-el-1';
  await faultBlobWrite();
  await insertInlineImage(file1, el1, 320);

  assert.ok(warnings.length >= 1, 'expected a storage warning when inline image save failed');
  assert.deepEqual(
    await exportBlocked(),
    [true, true],
    'exportDatabase must block while inline image is unsaved'
  );
  assert.equal(warnings.length, 1, 'retries and blocked exports must not repeat the alert');

  await page.waitForSelector('.unsaved-banner',{visible:true});
  // 2. Navigate to another sheet while still failing: export must remain blocked,
  //    and returning to sheet 1 must still display the pending image from memory.
  await page.click('[aria-label="next page"]');
  await paper(2);
  await wait(250);
  assert.deepEqual(
    await exportBlocked(),
    [true, true],
    'exportDatabase must stay blocked across sheet navigation'
  );

  await page.click('[aria-label="previous page"]');
  await paper(1);
  await wait(300);
  const visibleBeforeRestore = await page.evaluate((fileId) => {
    const files = window.moreganize.canvas.getFiles();
    return Boolean(files[fileId]?.dataURL?.startsWith('data:image/png;base64,'));
  }, file1);
  assert.ok(visibleBeforeRestore, 'pending image should remain visible when returning to sheet 1');

  // Navigate away to sheet 2 again before restoring storage, proving background retry
  // succeeds even while the original sheet is unmounted.
  await page.click('[aria-label="next page"]');
  await paper(2);
  await wait(250);

  // 3. Restore storage and wait for automatic retry (without re-editing sheet 1).
  await page.evaluate(() => window.restoreStorage());
  await wait(3800);

  await page.waitForSelector('.unsaved-banner',{hidden:true});
  const keysAfterRetry = await page.evaluate(() => window.moreganize.blobKeys());
  assert.ok(
    keysAfterRetry.includes('inkfile:' + file1),
    'automatic retry should persist inkfile blob even across sheet navigation'
  );

  const exportedSize = await page.evaluate(async () => (await window.moreganize.exportDatabase()).size);
  assert.ok(exportedSize > 0, 'exportDatabase should succeed after pending image is persisted');

  // 4. Reload the page (clearing all in-memory state) and verify the image survived in IDB.
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('canvas.interactive');
  // Reopen the notebook if reload returned to the board, then go to page 1.
  const onBoard = await page.evaluate(() => !document.querySelector('.notebook'));
  if (onBoard) {
    await page.waitForSelector('.cover-page', { visible: true });
    await page.click('.cover-page');
  }
  await page.waitForSelector('.notebook .pager .n');
  const pageText = await page.$eval('.notebook .pager .n', (el) => el.textContent || '');
  if (!pageText.startsWith('1 /')) await page.click('[aria-label="previous page"]');
  await paper(1);
  await wait(400);

  const afterReload = await page.evaluate(async ({ fileId, elId }) => {
    const blob = await window.moreganize.getBlob('inkfile:' + fileId);
    const els = window.moreganize.canvas.getSceneElements();
    const files = window.moreganize.canvas.getFiles();
    return {
      hasBlob: blob instanceof Blob && blob.size > 0 && blob.type === 'image/png',
      hasElement: els.some((e) => e.id === elId && e.fileId === fileId),
      hasCanvasFile: Boolean(files[fileId]?.dataURL?.startsWith('data:image/png;base64,')),
    };
  }, { fileId: file1, elId: el1 });
  assert.deepEqual(
    afterReload,
    { hasBlob: true, hasElement: true, hasCanvasFile: true },
    'inline image and blob must survive full page reload'
  );
  console.log('PASS: inline image quota failure warned, blocked export across sheets, retried and survived reload');

  // 5. Deleting an unsaved inline image makes it irrelevant and unblocks exportDatabase.
  warnings.length = 0;
  const file2 = 'img-file-2';
  const el2 = 'img-el-2';
  await faultBlobWrite();
  await insertInlineImage(file2, el2, 520);
  assert.ok(warnings.length >= 1, 'expected warning for second failed image');
  assert.deepEqual(
    await exportBlocked(),
    [true, true],
    'exportDatabase must block while second image is live and unsaved'
  );

  // Delete the second image element from the scene.
  await page.evaluate((elId) => {
    const api = window.moreganize.canvas;
    api.updateScene({
      elements: api.getSceneElements().filter((e) => e.id !== elId),
    });
  }, el2);
  await page.mouse.click(200, 200);
  await wait(700);

  const exportAfterDelete = await page.evaluate(async () => (await window.moreganize.exportDatabase()).size);
  assert.ok(exportAfterDelete > 0, 'deleting an unsaved image should unblock exportDatabase');
  await page.evaluate(() => window.restoreStorage());
  console.log('PASS: deleting an unsaved inline image unblocked exportDatabase');
}
