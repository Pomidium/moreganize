// Writing with the Pencil wherever text can be typed. KEY=... node scripts/shot.mjs scripts/pen-steps.mjs
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, shot) {
  const results = [];
  const check = (name, ok, extra = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  const mg = (f, ...a) => page.evaluate(f, ...a);
  if (!process.env.KEY) { console.log("needs KEY"); return; }
  await mg((key) => { const m = window.moreganize; m.saveSettings({ ...m.settings(), key });
    m.commit("source", [{ op: "add", node: { id: "a1", kind: "scan", title: "Quadratics worksheet 4", text: "factor the quadratic", meta: {} } }]); m.commit("user", [{ op: "set", node: "a1", field: "at:board:home", value: "0,0" }]); }, process.env.KEY);
  await wait(500);
  const cdp = await page.createCDPSession();
  const pen = (type, x, y) => cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, pointerType: "pen", force: 0.6 });
  const tap = async (sel) => { const r = await mg((sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, sel); await pen("mousePressed", ...r); await pen("mouseReleased", ...r); await wait(350); };
  const write = async () => { // block capitals M A T H on the pad
    const pad = await mg(() => { const r = document.querySelector(".handpad canvas").getBoundingClientRect(); return { x: r.left, y: r.top }; });
    const line = async (pts) => { await pen("mousePressed", pad.x + pts[0][0], pad.y + pts[0][1]); for (let i = 1; i < pts.length; i++) for (let k = 1; k <= 6; k++) await pen("mouseMoved", pad.x + pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * k) / 6, pad.y + pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * k) / 6); await pen("mouseReleased", pad.x + pts.at(-1)[0], pad.y + pts.at(-1)[1]); };
    const T = 40, B = 108;
    await line([[60, B], [60, T], [85, 74], [110, T], [110, B]]); await line([[140, B], [165, T], [190, B]]); await line([[150, 82], [180, 82]]);
    await line([[215, T], [265, T]]); await line([[240, T], [240, B]]); await line([[295, T], [295, B]]); await line([[345, T], [345, B]]); await line([[295, 74], [345, 74]]);
  };
  const label = () => mg(() => document.querySelector(".handpad .note i")?.textContent ?? null);

  // a field in a panel: the tag box
  await mg(() => window.moreganize.world.ui("detail", "a1")); await wait(400);
  await tap('.panel.right input[placeholder="add a tag"]');
  const l1 = await label();
  await write();
  await page.waitForFunction(() => document.querySelector('.panel.right input[placeholder="add a tag"]').value, { timeout: 30000 }).catch(() => {});
  const v1 = await mg(() => ({ value: document.querySelector('.panel.right input[placeholder="add a tag"]').value, focused: document.activeElement?.getAttribute("placeholder"), pad: !!document.querySelector(".handpad") }));
  await shot("p1-tag-field");
  await mg(() => document.querySelector('.handpad button[aria-label="enter"]').click()); await wait(300);
  const tags = await mg(() => [...window.moreganize.now().state.tags.get("a1") ?? []].join());
  check("tapping a field with the Pencil opens the pad for it; what is written lands in that field; ↵ enters it", /add a tag/.test(l1 ?? "") && /^math$/i.test(v1.value.trim()) && v1.focused === "add a tag" && tags.includes("math"), JSON.stringify({ l1, ...v1, tags }));

  // the "what is it" box, with text already in it: the writing is added after it
  await mg(() => { const i = document.querySelector('.panel.right input[aria-label="what it is"]'); i.focus(); });
  await page.type('.panel.right input[aria-label="what it is"]', "unit 3");
  await tap('.panel.right input[aria-label="what it is"]');
  await write();
  await page.waitForFunction(() => /math/i.test(document.querySelector('.panel.right input[aria-label="what it is"]').value), { timeout: 30000 }).catch(() => {});
  const v2 = await mg(() => document.querySelector('.panel.right input[aria-label="what it is"]').value);
  check("writing is added to what is already typed", /^unit 3 math$/i.test(v2), v2);
  await mg(() => { document.querySelector('.handpad button[aria-label="enter"]')?.click(); [...document.querySelectorAll(".panel.right button")].find((b) => b.textContent === "Close")?.click(); }); await wait(300);

  // the whiteboard's own text tool
  await mg(() => document.querySelector('[data-testid="toolbar-text"]').click()); await wait(200);
  const c = await mg(() => { const r = document.querySelector("canvas.interactive").getBoundingClientRect(); return [r.left + 300, r.top + 520]; });
  await pen("mousePressed", ...c); await pen("mouseReleased", ...c); await wait(500);
  const l3 = await label();
  await write();
  await page.waitForFunction(() => !!document.querySelector("textarea.excalidraw-wysiwyg")?.value, { timeout: 30000 }).catch(() => {});
  const v3 = await mg(() => document.querySelector("textarea.excalidraw-wysiwyg")?.value ?? null);
  await shot("p2-board-text");
  await mg(() => [...document.querySelectorAll(".handpad button")].find((b) => b.textContent === "Close")?.click());
  await page.keyboard.press("Escape"); await wait(600);
  const onBoard = await mg(() => window.moreganize.canvas.getSceneElements().filter((e) => e.type === "text" && !e.customData?.node).map((e) => e.text));
  check("the whiteboard's text tool can be written into as well, and the words stay on the board", /board/.test(l3 ?? "") && /^math$/i.test((v3 ?? "").trim()) && onBoard.some((t) => /^math$/i.test(t.trim())), JSON.stringify({ l3, v3, onBoard }));

  // settings: a text field gets the pad, the key field (a password) does not
  await page.click(".main-menu-trigger"); await wait(300);
  await mg(() => [...document.querySelectorAll(".dropdown-menu-item")].find((b) => b.textContent.includes("Settings"))?.click()); await wait(400);
  await tap('.sheet input[type="password"]');
  const noPad = await mg(() => !document.querySelector(".handpad"));
  await tap('.sheet input[placeholder="a small, fast model is enough"]');
  const l4 = await label();
  const over = await mg(() => { const p = document.querySelector(".handpad-float"); return p ? getComputedStyle(p).zIndex : null; });
  check("every text field gets it, above any sheet; a key field does not", noPad && /model/.test(l4 ?? "") && Number(over) > 30, JSON.stringify({ noPad, l4, over }));
  await shot("p3-settings");
  console.log(results.join("\n"));
}
