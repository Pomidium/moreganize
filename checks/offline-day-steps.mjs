// node checks/shot.mjs checks/offline-day-steps.mjs — true offline cold reopen, edits across offline reload, and reconnect.
import assert from "node:assert/strict";

export default async function (page) {
  page.setDefaultTimeout(10000);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const origin = page.url();

  // 1. Wait for the service worker to finish installing, activating, and controlling this origin.
  const sw = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    for (let i = 0; i < 150 && !navigator.serviceWorker.controller; i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    const keys = await caches.keys();
    const cache = keys.length ? await caches.open(keys[0]) : null;
    return {
      active: !!reg.active,
      controlled: !!navigator.serviceWorker.controller,
      caches: keys,
      files: cache ? (await cache.keys()).length : 0,
    };
  });
  assert.ok(sw.active && sw.controlled, "service worker must be active and controlling the page");
  assert.ok(sw.caches.some((k) => k.startsWith("moreganize-")), "expected moreganize-* offline cache");
  assert.ok(sw.files > 20, `expected precached app files, got ${sw.files}`);

  // 2. True offline cold reopen: brand new tab put offline BEFORE navigating to the app.
  const cold = await page.browser().newPage();
  cold.setDefaultTimeout(10000);
  await cold.setViewport({ width: 1180, height: 820, deviceScaleFactor: 2, hasTouch: true });
  const coldErrors = [];
  const coldFailed = [];
  cold.on("pageerror", (e) => coldErrors.push("pageerror: " + e.message));
  cold.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("Permissions policy violation: unload")) {
      coldErrors.push("console: " + m.text() + " at " + m.location().url);
    }
  });
  cold.on("requestfailed", (r) => coldFailed.push(r.url()));

  const label = (name) => `[aria-label="${name}"]`;
  const click = async (selector) => {
    await cold.waitForSelector(selector, { visible: true });
    await cold.click(selector);
  };
  const act = (name) => click(label(name));
  const rows = () => cold.$$eval(".org-item", (els) => els.map((e) => e.dataset.id));
  const search = async (q) => {
    await cold.$eval(label("Search everything"), (e) => { e.focus(); e.select(); });
    await cold.keyboard.press("Backspace");
    await cold.type(label("Search everything"), q);
  };
  const paper = (n) =>
    cold.waitForFunction(
      (num) =>
        document.querySelector(".pager .n")?.textContent?.startsWith(num + " /") &&
        !!document.querySelector(".notebook canvas.interactive"),
      {},
      n,
    );
  const strokeIds = () =>
    cold.evaluate(() =>
      window.moreganize.canvas
        .getSceneElements()
        .filter((e) => !e.isDeleted)
        .map((e) => e.id)
        .sort(),
    );

  await cold.setOfflineMode(true);
  await cold.goto(origin, { waitUntil: "networkidle0" });
  await cold.waitForSelector("canvas.interactive");
  const coldState = await cold.evaluate(() => ({
    online: navigator.onLine,
    controlled: !!navigator.serviceWorker.controller,
    ready: !!window.moreganize?.canvas,
  }));
  assert.equal(coldState.online, false, "brand new tab must be offline");
  assert.equal(coldState.controlled, true, "brand new offline tab must be controlled by service worker");
  assert.equal(coldState.ready, true, "app must boot offline in brand new tab");

  // 3. Offline edits: file, organizer item, and notebook ink.
  const fileText = "Offline field report: beacon 42";
  const fileId = await cold.evaluate(
    (text) =>
      window.moreganize.bringFile(
        new File([text], "field-report.txt", { type: "text/plain" }),
        "Field report",
      ),
    fileText,
  );
  assert.ok(fileId, "file should be created offline");
  const readFileText = () =>
    cold.evaluate(async (id) => {
      const blob = await window.moreganize.getBlob(id);
      return blob ? await blob.text() : null;
    }, fileId);
  assert.equal(await readFileText(), fileText, "file blob should be readable immediately offline");

  // Organizer offline capture & project assignment
  await act("Organize");
  await act("Inbox");
  await cold.type(label("Search everything"), "Pack offline kit");
  await act("Add to Inbox");
  const [noteId] = await rows();
  assert.ok(noteId, "organizer item should be created offline");
  await act("Organize Pack offline kit");
  await cold.type(label("Project name"), "Expedition");
  await cold.keyboard.press("Enter");
  await cold.select(label("Workflow"), "Next");
  await act("Close editor");
  await act("Next");
  assert.deepEqual(await rows(), [noteId]);
  await act("Project Expedition");
  assert.deepEqual(await rows(), [noteId]);
  await act("All items");
  await search("beacon 42");
  assert.deepEqual(await rows(), [fileId], "file text should be searchable offline");
  await click(".organizer header button");

  // Notebook ink offline
  await click(".tools-trigger");
  await click(".tools .tool-actions button:first-child");
  await cold.type(".tools form input", "Offline journal");
  await click(".tools form .go");
  await paper(1);
  await wait(350);
  await cold.mouse.move(490, 333);
  await cold.mouse.down();
  await cold.mouse.move(540, 410, { steps: 8 });
  await cold.mouse.move(620, 300, { steps: 8 });
  await cold.mouse.up();
  await wait(900);
  const firstStrokes = await strokeIds();
  assert.equal(firstStrokes.length, 1, "expected 1 stroke on offline notebook page 1");
  await click(".back-board");
  await cold.waitForSelector(".cover-page", { visible: true });
  await wait(500);

  // 4. Offline reload: verify file, organizer, and notebook ink survive, then edit again offline.
  await cold.reload({ waitUntil: "networkidle0" });
  await cold.waitForSelector("canvas.interactive");
  assert.equal(await cold.evaluate(() => navigator.onLine), false, "tab must still be offline after reload");
  assert.equal(await cold.evaluate(() => !!navigator.serviceWorker.controller), true, "service worker must still control after offline reload");
  assert.equal(await readFileText(), fileText, "file blob must survive offline reload");

  await act("Organize");
  await act("Project Expedition");
  assert.deepEqual(await rows(), [noteId], "organizer project membership must survive offline reload");
  await act("Next");
  assert.deepEqual(await rows(), [noteId], "organizer workflow must survive offline reload");
  await act("Organize Pack offline kit");
  await cold.select(label("Workflow"), "Waiting");
  await act("Close editor");
  await act("All items");
  await search("beacon 42");
  assert.deepEqual(await rows(), [fileId], "file search must survive offline reload");
  await click(".organizer header button");

  await click(".cover-page");
  await paper(1);
  await wait(400);
  assert.deepEqual(await strokeIds(), firstStrokes, "notebook ink must survive offline reload");
  await cold.mouse.move(420, 460);
  await cold.mouse.down();
  await cold.mouse.move(520, 500, { steps: 8 });
  await cold.mouse.up();
  await wait(900);
  const allStrokes = await strokeIds();
  assert.equal(allStrokes.length, 2, "second offline stroke should persist");
  await click(".back-board");
  await cold.waitForSelector(".cover-page", { visible: true });
  await wait(500);

  // 5. Reconnect and verify everything across an online reload.
  await cold.setOfflineMode(false);
  assert.equal(await cold.evaluate(() => navigator.onLine), true, "tab must report online after reconnect");
  await cold.reload({ waitUntil: "networkidle0" });
  await cold.waitForSelector("canvas.interactive");
  assert.equal(await readFileText(), fileText, "file blob must remain intact after reconnect");

  await act("Organize");
  await act("Project Expedition");
  assert.deepEqual(await rows(), [noteId], "organizer project must remain intact after reconnect");
  await act("Waiting");
  assert.deepEqual(await rows(), [noteId], "post-reload offline workflow edit must remain intact after reconnect");
  await act("All items");
  await search("beacon 42");
  assert.deepEqual(await rows(), [fileId], "file search must remain intact after reconnect");
  await click(".organizer header button");

  await click(".cover-page");
  await paper(1);
  await wait(400);
  assert.deepEqual(await strokeIds(), allStrokes, "all offline notebook ink must remain intact after reconnect");

  await cold.close();

  // Filter out background sw.js update check if Chrome reports it during offline navigation.
  const unexpectedFailed = coldFailed.filter((u) => !u.endsWith("/sw.js"));
  assert.deepEqual(coldErrors, [], `unexpected offline tab errors: ${coldErrors.join("; ")}`);
  assert.deepEqual(unexpectedFailed, [], `unexpected failed requests: ${unexpectedFailed.join("; ")}`);
  console.log("PASS: offline cold reopen in new tab, file/organizer/notebook ink across offline reload, and reconnect verified");
}
