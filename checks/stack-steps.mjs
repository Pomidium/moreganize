// Multi-page scanner: separate individually OCR'd, auto-sorted sheets + unreadable page + partial failure recovery + reload durability.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function (page, shot) {
  const dir = mkdtempSync(join(tmpdir(), "stack-"));
  page.setDefaultTimeout(30000);
  const button = (selector, starts) =>
    page.evaluate(
      (sel, t) =>
        [...document.querySelectorAll(sel + " button")]
          .find((b) => b.textContent.trim().toLowerCase().startsWith(t.toLowerCase()))
          ?.click(),
      selector,
      starts,
    );

  try {
    // 1. Generate synthetic printed sheets for two distinct classes plus an unreadable sheet.
    const makePrintedSheet = async (filename, heading, lines) => {
      const b64 = await page.evaluate(
        async (heading, lines) => {
          await document.fonts.ready;
          const W = 1200,
            H = 1600,
            c = document.createElement("canvas");
          c.width = W;
          c.height = H;
          const g = c.getContext("2d");
          g.fillStyle = "#3a3028";
          g.fillRect(0, 0, W, H);
          const sw = 960,
            sh = 1320,
            x0 = (W - sw) / 2,
            y0 = (H - sh) / 2;
          g.fillStyle = "#f4f2ec";
          g.fillRect(x0, y0, sw, sh);
          g.fillStyle = "#181818";
          g.font = "bold 52px Helvetica, Arial, sans-serif";
          g.fillText(heading, x0 + 64, y0 + 130);
          g.font = "34px Helvetica, Arial, sans-serif";
          lines.forEach((line, i) => g.fillText(line, x0 + 64, y0 + 250 + i * 84));
          return c.toDataURL("image/jpeg", 0.92).split(",")[1];
        },
        heading,
        lines,
      );
      const file = join(dir, filename);
      writeFileSync(file, Buffer.from(b64, "base64"));
      return file;
    };

    const makeUnreadableSheet = async (filename) => {
      const b64 = await page.evaluate(() => {
        const W = 1200,
          H = 1600,
          c = document.createElement("canvas");
        c.width = W;
        c.height = H;
        const g = c.getContext("2d");
        g.fillStyle = "#352e28";
        g.fillRect(0, 0, W, H);
        const sw = 960,
          sh = 1320,
          x0 = (W - sw) / 2,
          y0 = (H - sh) / 2;
        g.fillStyle = "#d9d6cf";
        g.fillRect(x0, y0, sw, sh);
        // Faint smudges and illegible wavy strokes — no readable printed words
        g.strokeStyle = "rgba(90, 90, 90, 0.25)";
        g.lineWidth = 10;
        for (let row = 0; row < 5; row++) {
          g.beginPath();
          const y = y0 + 260 + row * 180;
          g.moveTo(x0 + 100, y);
          for (let x = x0 + 120; x < x0 + sw - 100; x += 40) {
            g.lineTo(x, y + ((x / 40) % 2 === 0 ? -18 : 18));
          }
          g.stroke();
        }
        return c.toDataURL("image/jpeg", 0.85).split(",")[1];
      });
      const file = join(dir, filename);
      writeFileSync(file, Buffer.from(b64, "base64"));
      return file;
    };

    const bioFile = await makePrintedSheet("biology.jpg", "Biology Lab Worksheet", [
      "Mitosis and Cell Division",
      "1. Label each stage of mitosis in the cell.",
      "2. Observe spindle fibers in anaphase.",
      "3. Sketch the cell membrane under the microscope.",
      "4. Bring this worksheet to biology lab on Thursday.",
    ]);
    const chemFile = await makePrintedSheet("chemistry.jpg", "Chemistry Titration Lab", [
      "Acid Base Neutralization",
      "1. Measure titration pH at the equivalence point.",
      "2. Calculate molar mass and limiting reactant.",
      "3. Record the burette volume.",
      "4. Turn in your chemistry lab report on Friday.",
    ]);
    const blankFile = await makeUnreadableSheet("unreadable.jpg");

    // 2. Open Scanner and upload all 3 pages.
    await button(".app", "Scan");
    await page.waitForSelector(".scanner");
    await (await page.$(".scanner input[type=file][multiple]")).uploadFile(bioFile, chemFile, blankFile);
    await page.waitForSelector('.scanner [aria-label="Page 3"]');
    await page.waitForSelector(".scanner img.flat");

    // 3. Verify default requires no format/description choices and is ready for one-button save.
    const defaultUi = await page.evaluate(() => ({
      mode: document.querySelector(".scanner")?.getAttribute("data-mode"),
      hasFormatSelect: !!document.querySelector('.scanner select[aria-label="Save as"]'),
      hasDescriptionInput: !!document.querySelector(".scanner input.field"),
      hasSavePdfButton: [...document.querySelectorAll(".scanner button")].some((b) =>
        b.textContent.trim().startsWith("Save PDF"),
      ),
      saveLabel: document.querySelector(".scanner footer button.go")?.textContent?.trim() ?? "",
    }));
    assert.equal(defaultUi.mode, "separate", `default scanner mode must be separate, got ${defaultUi.mode}`);
    assert.equal(defaultUi.hasFormatSelect, false, "scanner default must not show Save as format selector");
    assert.equal(defaultUi.hasDescriptionInput, false, "scanner default must not show description input");
    assert.equal(defaultUi.hasSavePdfButton, false, "scanner default must not show Save PDF button");
    assert.match(defaultUi.saveLabel, /^Save 3 sheets/i, `expected Save 3 sheets button, got ${defaultUi.saveLabel}`);
    await shot("stack-1-ready");

    // 4. Inject a partial failure: allow sheet 1's blob write to succeed, fail sheet 2's blob write.
    await page.evaluate(() => {
      const origPut = IDBObjectStore.prototype.put;

      IDBObjectStore.prototype.put = function (value, key) {
        if (this.transaction?.db?.name === "moreganize-alabaster" && key === "moreganize.db") {
          if ([...window.moreganize.now().state.nodes.values()].filter(n => n.kind === 'scan').length >= 1) {
            throw new DOMException("Test: storage full on sheet 2", "QuotaExceededError");
          }
        }
        return origPut.call(this, value, key);
      };
      window.restoreStorage = () => {
        IDBObjectStore.prototype.put = origPut;
      };
    });

    // Click Save 3 sheets -> sheet 1 succeeds, sheet 2 fails.
    await page.click(".scanner footer button.go");
    await page.waitForFunction(
      () => document.querySelector('.scanner [data-state="failed"]') && !document.querySelector(".scanner fieldset").disabled,
      { timeout: 90000 },
    );

    const partial = await page.evaluate(() => ({
      progress: document.querySelector(".scanner")?.getAttribute("data-progress"),
      status: document.querySelector('.scanner header [role="status"]')?.textContent ?? "",
      states: [...document.querySelectorAll(".scanner .scan-pages button")].map((b) => b.getAttribute("data-state")),
      saveText: document.querySelector(".scanner footer button.go")?.textContent?.trim() ?? "",
      moreVisible: !!document.querySelector(".scanner footer button[aria-expanded]"),
      scans: [...window.moreganize.now().state.nodes.values()].filter((n) => n.kind === "scan").map((n) => n.id),
    }));
    assert.equal(partial.progress, "1/3", `expected progress 1/3 after partial failure, got ${partial.progress}`);
    assert.deepEqual(partial.states, ["saved", "failed", "pending"], `unexpected page states: ${partial.states}`);
    assert.match(partial.status, /Saved 1 of 3 sheets/i, `expected partial failure status, got ${partial.status}`);
    assert.match(partial.saveText, /Retry 2 sheets/i, `expected Retry 2 sheets button, got ${partial.saveText}`);
    assert.equal(partial.moreVisible, false, "More PDF export should not be offered after partial progress");
    assert.equal(partial.scans.length, 1, "only the first scan was committed");
    const firstId = partial.scans[0];
    await shot("stack-2-partial-failure");

    // 5. Close Scanner and reopen within the same session -> queue must remain recoverable.
    await button(".scanner header", "Close");
    await page.waitForFunction(() => !document.querySelector(".scanner"));
    await page.evaluate(() => window.restoreStorage());

    await button(".app", "Scan");
    await page.waitForSelector(".scanner");
    const recovered = await page.evaluate(() => ({
      progress: document.querySelector(".scanner")?.getAttribute("data-progress"),
      states: [...document.querySelectorAll(".scanner .scan-pages button")].map((b) => b.getAttribute("data-state")),
      saveText: document.querySelector(".scanner footer button.go")?.textContent?.trim() ?? "",
    }));
    assert.equal(recovered.progress, "1/3", "recovered queue must keep 1/3 progress");
    assert.deepEqual(recovered.states, ["saved", "failed", "pending"], "recovered queue must preserve sheet states");
    assert.match(recovered.saveText, /Retry 2 sheets/i, "recovered queue must offer Retry 2 sheets");

    // 6. Retry remaining sheets -> must finish without re-adding sheet 1.
    await page.click(".scanner footer button.go");
    await page.waitForFunction(() => !document.querySelector(".scanner"), { timeout: 90000 });
    await page.evaluate(() => window.moreganize.whenFiled());
    await wait(300);

    const addCountFirst = await page.evaluate((id) => {
      let n = 0;
      for (const e of window.moreganize.now().log.values()) {
        if (e.op === "add" && e.node.id === id) n++;
      }
      return n;
    }, firstId);
    assert.equal(addCountFirst, 1, `sheet 1 must not be re-added on retry (add events: ${addCountFirst})`);

    // App stays on the board (not library) after onSeparated and places all 3 sheets on the board.
    const onBoard = await page.evaluate(() => {
      const st = window.moreganize.now().state;
      const board = st.fields.get("app")?.get("board") || "board:home";
      const scans = [...st.nodes.values()].filter((n) => n.kind === "scan");
      return {
        libraryOpen: !!document.querySelector(".library"),
        placed: scans.filter((n) => !!st.fields.get(n.id)?.get(`at:${board}`)).length,
        total: scans.length,
      };
    });
    assert.equal(onBoard.libraryOpen, false, "App should show board, not library, after onSeparated");
    assert.equal(onBoard.total, 3, `expected 3 scan nodes on board, got ${onBoard.total}`);
    assert.equal(onBoard.placed, 3, `expected all 3 scans placed on board, got ${onBoard.placed}`);
    await shot("stack-3-filed");

    // 7. Reload the browser page and verify durable attachments, OCR search, and auto-sorting.
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await page.setOfflineMode(true);
    await page.reload({ waitUntil: "networkidle0" });
    await page.waitForFunction(
      () => [...window.moreganize.now().state.nodes.values()].filter((n) => n.kind === "scan").length === 3,
      { timeout: 15000 },
    );
    await page.evaluate(() => window.moreganize.whenFiled());

    const afterReload = await page.evaluate(async () => {
      const m = window.moreganize;
      const snap = m.now();
      const st = snap.state;
      const scans = [...st.nodes.values()].filter((n) => n.kind === "scan");
      const items = [];
      for (const n of scans) {
        const blob = await m.getBlob(n.id);
        let width = 0,
          height = 0;
        if (blob instanceof Blob) {
          const bmp = await createImageBitmap(blob);
          width = bmp.width;
          height = bmp.height;
          bmp.close();
        }
        items.push({
          id: n.id,
          title: n.title,
          text: n.text,
          type: n.meta.type,
          pages: n.meta.pages ?? null,
          tags: [...(st.tags.get(n.id) ?? [])],
          blobType: blob instanceof Blob ? blob.type : null,
          blobSize: blob instanceof Blob ? blob.size : 0,
          width,
          height,
        });
      }
      return {
        items,
        anaphaseHits: [...(snap.index.byWord.get("anaphase") ?? [])],
        buretteHits: [...(snap.index.byWord.get("burette") ?? [])],
      };
    });

    assert.equal(afterReload.items.length, 3, `expected 3 separate scan nodes after reload, got ${afterReload.items.length}`);
    for (const item of afterReload.items) {
      assert.equal(item.type, "image/jpeg", `expected image/jpeg scan, got ${item.type}`);
      assert.equal(item.pages, null, "separate sheet should not have PDF meta.pages");
      assert.equal(item.blobType, "image/jpeg", `missing JPEG blob after reload for ${item.id}`);
      assert.ok(item.blobSize > 1000 && item.width > 100 && item.height > 100, `invalid decoded attachment for ${item.id}`);
    }

    const bio = afterReload.items.find((x) => /mitosis|anaphase/i.test(x.text));
    const chem = afterReload.items.find((x) => /titration|burette/i.test(x.text));
    const unreadable = afterReload.items.find((x) => x !== bio && x !== chem);

    assert.ok(bio, "Biology sheet must be OCR'd and present after reload");
    assert.ok(chem, "Chemistry sheet must be OCR'd and present after reload");
    assert.ok(unreadable, "Unreadable sheet must still be saved as its own scan node after reload");

    assert.ok(bio.tags.includes("course/biology"), `Biology sheet should auto-sort to course/biology, got ${bio.tags}`);
    assert.ok(!bio.tags.includes("course/chemistry"), `Biology sheet must not be tagged chemistry: ${bio.tags}`);

    assert.ok(chem.tags.includes("course/chemistry"), `Chemistry sheet should auto-sort to course/chemistry, got ${chem.tags}`);
    assert.ok(!chem.tags.includes("course/biology"), `Chemistry sheet must not be tagged biology: ${chem.tags}`);

    const unreadableCourses = unreadable.tags.filter((t) => t.startsWith("course/"));
    assert.deepEqual(unreadableCourses, [], `Unreadable sheet should stay unfiled, got ${unreadableCourses}`);

    assert.ok(afterReload.anaphaseHits.includes(bio.id), "search index must find Biology sheet by printed word 'anaphase'");
    assert.ok(!afterReload.anaphaseHits.includes(chem.id), "'anaphase' search must not match Chemistry sheet");
    assert.ok(afterReload.buretteHits.includes(chem.id), "search index must find Chemistry sheet by printed word 'burette'");
    assert.ok(!afterReload.buretteHits.includes(bio.id), "'burette' search must not match Biology sheet");

    await page.click('.library-trigger');
    await page.click('.shelf-segment button:last-child');
    await page.type('[aria-label="Search library"]','anaphase');
    await page.waitForSelector('.library article .paper-preview[data-ready]');
    assert.deepEqual(await page.$$eval('.library article',els=>els.map(el=>el.dataset.item)),[bio.id]);
    await page.click('.paper-open');
    await page.waitForFunction(()=>document.querySelector('.book-reader .book-paper img')?.naturalWidth>100);
    assert.equal(await page.$eval('[aria-label="Switch file"]',el=>el.value),bio.id);
    await page.click('.file-switch button');
    await page.click('.shelf-review-pill');
    await page.waitForSelector('.library article[data-needs-review]');
    assert.deepEqual(await page.$$eval('.library article',els=>els.map(el=>el.dataset.item)),[unreadable.id]);
    await page.waitForSelector('.shelf-badge-warn');
    await shot('stack-review');
    await button('.library article footer','Describe sheet');
    await page.type('.shelf-describe input','Biology leaf drawing');
    await page.click('.shelf-describe .go');
    await page.evaluate(()=>window.moreganize.whenFiled());
    await page.waitForSelector('.library-empty');
    await page.reload({waitUntil:'networkidle0'});
    await page.click('.library-trigger');
    await page.type('[aria-label="Search library"]','leaf drawing');
    assert.equal(await page.$eval('.library article',e=>e.dataset.item),unreadable.id);
    console.log(
      "PASS zero-choice default separate sheets, board landing, partial failure + session recovery without re-adding, reload durability, attachments, OCR search, cold-start auto-sorting (biology + chemistry) and unfiled unreadable sheet",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
