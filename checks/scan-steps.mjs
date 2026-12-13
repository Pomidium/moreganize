// The scanner, driven as a person would: a made-up photo of a tilted printed sheet goes in, a filed, readable scan comes out.
import { writeFileSync } from "node:fs";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, shot) {
  const results = [];
  const check = (name, ok, extra = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  await page.evaluate(() => {
    const m = window.moreganize;
    const seed = [["a1", "scan", "Quadratics worksheet 4", "factor the quadratic find the roots of each parabola equation", "course/algebra-2"], ["a2", "scan", "Polynomial review", "polynomial long division factor roots equation", "course/algebra-2"],
      ["b1", "scan", "Mitosis lab", "cell mitosis stages membrane observe under microscope", "course/biology"], ["b2", "email", "Enzyme reading", "read the chapter on enzyme and protein before the cell lab", "course/biology"]];
    for (const [id, kind, title, text, tag] of seed) { m.commit("source", [{ op: "add", node: { id, kind, title, text, meta: {} } }]); m.commit("user", [{ op: "tag", node: id, tag }]); }
  });
  // the photo: a desk, and on it a sheet turned by 7 degrees with printed lines
  const made = await page.evaluate(async () => {
    await document.fonts.ready;
    const W = 1500, H = 2000, c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d");
    const desk = g.createLinearGradient(0, 0, W, H); desk.addColorStop(0, "#4a3b2e"); desk.addColorStop(1, "#2e2620"); g.fillStyle = desk; g.fillRect(0, 0, W, H);
    const sw = 1000, sh = 1400, a = (7 * Math.PI) / 180, cx = W / 2 + 20, cy = H / 2 - 10;
    g.save(); g.translate(cx, cy); g.rotate(a);
    g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 30; g.fillStyle = "#ece9e2"; g.fillRect(-sw / 2, -sh / 2, sw, sh); g.shadowBlur = 0;
    g.fillStyle = "#222"; g.font = "bold 54px Helvetica, Arial, sans-serif"; g.fillText("Mitosis Lab Worksheet", -sw / 2 + 80, -sh / 2 + 150);
    g.font = "36px Helvetica, Arial, sans-serif";
    ["Name: ____________    Period: ____", "1. Label each stage of mitosis in the cell.", "2. Sketch the membrane during anaphase.", "3. Observe the onion root under the microscope.", "4. Record what you see in the table below.", "Bring this sheet to the biology lab on Thursday."]
      .forEach((line, i) => g.fillText(line, -sw / 2 + 80, -sh / 2 + 280 + i * 90));
    g.strokeStyle = "#444"; g.lineWidth = 3; g.strokeRect(-sw / 2 + 80, -sh / 2 + 860, sw - 160, 380);
    g.restore();
    const corner = (dx, dy) => [Math.round(cx + dx * Math.cos(a) - dy * Math.sin(a)), Math.round(cy + dx * Math.sin(a) + dy * Math.cos(a))];
    return { png: c.toDataURL("image/jpeg", 0.9).split(",")[1], W, H, truth: [corner(-sw / 2, -sh / 2), corner(sw / 2, -sh / 2), corner(sw / 2, sh / 2), corner(-sw / 2, sh / 2)] };
  });
  writeFileSync("/tmp/mg/sheet-photo.jpg", Buffer.from(made.png, "base64"));

  const click = (label) => page.evaluate((l) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().toLowerCase().startsWith(l))?.click(), label);
  await click("scan"); await wait(600);
  check("the Scan button opens the scanner", !!(await page.$(".scanner")));
  const cam = await page.evaluate(() => (document.querySelector(".scanner video") ? "live camera" : document.querySelector(".scanner .empty")?.textContent));
  await shot("s1-open");
  const t0 = Date.now();
  await (await page.$('.scanner input[type=file][multiple]')).uploadFile("/tmp/mg/sheet-photo.jpg");
  await page.waitForSelector(".scanner .handle", { timeout: 20000 });
  const tFound = Date.now() - t0;
  const read = () => page.evaluate(() => { const r = document.querySelector(".scanner .corners").getBoundingClientRect(); return [...document.querySelectorAll(".scanner .handle")].map((h) => { const b = h.getBoundingClientRect(); return [(b.left + b.width / 2 - r.left) / r.width, (b.top + b.height / 2 - r.top) / r.height]; }); });
  const found = (await read()).map(([x, y]) => [x * made.W, y * made.H]);
  const worst = Math.max(...found.map((p, i) => Math.hypot(p[0] - made.truth[i][0], p[1] - made.truth[i][1])));
  const label = await page.evaluate(() => document.querySelector(".scanner header .label").textContent);
  check("the page's corners are found on their own", /Page found/.test(label) && worst < 25, `worst corner off by ${worst.toFixed(0)} px of ${made.W}x${made.H}; ${tFound} ms incl. loading`);
  await page.waitForSelector(".scanner img.flat", { timeout: 15000 }); await wait(300);
  await shot("s2-corners");
  // drag a corner away and back, as a finger would
  const h0 = await page.evaluate(() => { const b = document.querySelector('.scanner .handle[data-corner="0"]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
  await page.mouse.move(h0[0], h0[1]); await page.mouse.down(); await page.mouse.move(h0[0] - 40, h0[1] - 30, { steps: 5 }); await page.mouse.up(); await wait(200);
  const moved = (await read())[0];
  await page.mouse.move(h0[0] - 40, h0[1] - 30); await page.mouse.down(); await page.mouse.move(h0[0], h0[1], { steps: 5 }); await page.mouse.up(); await wait(300);
  const back = (await read())[0];
  check("a corner can be dragged", Math.abs(moved[0] * made.W - found[0][0]) > 30 && Math.abs(back[0] * made.W - found[0][0]) < 6, `from ${found[0].map(Math.round)} to ${[moved[0] * made.W, moved[1] * made.H].map(Math.round)} and back to ${[back[0] * made.W, back[1] * made.H].map(Math.round)}`);
  const t1 = Date.now();
  await click("save");
  await page.waitForFunction(() => !document.querySelector(".scanner"), { timeout: 90000 });
  const tSave = Date.now() - t1;
  await wait(900);
  const scan = await page.evaluate(async () => {
    const m = window.moreganize, st = m.now().state;
    const n = [...st.nodes.values()].find((x) => x.kind === "scan" && x.meta.scanned);
    if (!n) return null;
    const blob = await m.getBlob(n.id);
    const bmp = await createImageBitmap(blob);
    return { id: n.id, title: n.title, text: n.text, tags: [...(st.tags.get(n.id) ?? [])], ask: st.fields.get(n.id)?.get("ask"), on: !!st.fields.get(n.id)?.get("at:board:home"), type: blob.type, w: bmp.width, h: bmp.height, status: document.querySelector(".ask .status")?.innerText.split("\n")[0] };
  });
  const words = ["mitosis", "worksheet", "membrane", "microscope", "anaphase", "biology", "thursday"];
  const got = scan ? words.filter((w) => scan.text.toLowerCase().includes(w)) : [];
  check("the kept page is an upright picture of the sheet", !!scan && scan.type === "image/jpeg" && scan.h > scan.w * 1.3 && scan.h < scan.w * 1.5, scan && `${scan.w}x${scan.h}, sheet is 1000x1400`);
  const sure = await page.evaluate(async (id) => (await window.moreganize.readPictureSure(await window.moreganize.getBlob(id))).sure, scan?.id);
  check("its words are read on the device", got.length >= 6 && sure >= 85, `${got.length} of ${words.length} words; title "${scan?.title}"; ${tSave} ms for flatten + read + file, incl. loading the recogniser; sureness ${sure}`);
  check("it is filed by the sorter with no input", !!scan && scan.on && scan.tags.includes("course/biology"), scan && scan.tags.join(", ") + (scan.ask ? " ask:" + scan.ask : ""));
  await shot("s3-filed");
  // the kept picture, to look at
  const kept = await page.evaluate(async (id) => { const b = await window.moreganize.getBlob(id); const buf = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s); }, scan?.id);
  if (kept) writeFileSync("/tmp/mg/s4-kept-page.jpg", Buffer.from(kept, "base64"));
  // uploads: a picture and a PDF become searchable too
  const pdfText = "Factor each quadratic equation and find the roots of the parabola";
  const stream = `BT /F1 18 Tf 60 720 Td (${pdfText}) Tj ET`;
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let pdf = "%PDF-1.4\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  writeFileSync("/tmp/mg/Homework 12.pdf", pdf);
  const add = await page.$('input[type=file][multiple]:not([accept])');
  await add.uploadFile("/tmp/mg/Homework 12.pdf", "/tmp/mg/sheet-photo.jpg");
  await page.waitForSelector(".sheet form"); await page.click(".sheet form button.go");
  await page.waitForFunction(() => [...window.moreganize.now().state.nodes.values()].filter((n) => n.kind === "file").length === 2, { timeout: 90000 }); await wait(500);
  const files = await page.evaluate(() => { const st = window.moreganize.now().state; return [...st.nodes.values()].filter((n) => n.kind === "file").map((n) => ({ name: n.meta.name, text: n.text.slice(0, 80).replace(/\n/g, " "), len: n.text.length, tags: [...(st.tags.get(n.id) ?? [])] })); });
  const p = files.find((f) => /pdf$/.test(f.name)), im = files.find((f) => /jpg$/.test(f.name));
  check("an uploaded PDF is read and filed", !!p && p.text.includes("quadratic") && p.tags.includes("course/algebra-2"), p && `"${p.text}" -> ${p.tags.join(", ")}`);
  check("an uploaded picture is read", !!im && /mitosis/i.test(im.text + ""), im && `${im.len} characters, "${im.text}"`);
  const hit = await page.evaluate(() => { const m = window.moreganize, s = m.now(); return [...s.index.byWord.get("anaphase") ?? []].length; });
  check("the scan is found by a word that is only on the paper", hit >= 1, `"anaphase" -> ${hit} thing(s)`);
  console.log("camera in this browser: " + cam);
  console.log(results.join("\n"));
}
