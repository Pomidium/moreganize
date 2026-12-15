import assert from 'node:assert/strict';

export default async function (page) {
  page.setDefaultTimeout(8000);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await page.setViewport({ width: 1180, height: 820, deviceScaleFactor: 2, hasTouch: true });
  await page.waitForFunction(() => !!window.moreganize?.canvas);

  const NB_COUNT = 24;
  const INK_COUNT = 120;

  // Seed 24 placed notebooks (each with 3 pages) and 120 ink strokes on the home board.
  await page.evaluate(({ nbCount, inkCount }) => {
    const m = window.moreganize;
    const board = m.world.board();
    const ops = [];
    for (let i = 0; i < nbCount; i++) {
      const id = `nb:perf:${i}`;
      const col = i % 6;
      const row = Math.floor(i / 6);
      const x = 60 + col * 280;
      const y = 80 + row * 150;
      ops.push(
        { op: 'add', node: { id, kind: 'notebook', title: `Perf Notebook ${i + 1}`, text: '', meta: { paper: 'lined' } } },
        { op: 'tag', node: id, tag: 'kind/notebook' },
        { op: 'set', node: id, field: 'parent', value: board },
        { op: 'set', node: id, field: `at:${board}`, value: `${x},${y}` },
      );
      for (let p = 1; p <= 3; p++) {
        ops.push({
          op: 'add',
          node: { id: `board:${id}:${p}`, kind: 'board', title: `Perf Notebook ${i + 1} · ${p}`, text: '', meta: { notebook: id, page: String(p) } },
        });
      }
      ops.push({ op: 'set', node: id, field: 'at', value: `board:${id}:1` });
    }
    const now = Date.now();
    for (let i = 0; i < inkCount; i++) {
      const id = `perf_ink_${i}`;
      const x = 40 + (i % 12) * 140;
      const y = 700 + Math.floor(i / 12) * 35;
      const stroke = {
        id,
        type: 'freedraw',
        x,
        y,
        width: 80,
        height: 18,
        angle: 0,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 1,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        groupIds: [],
        frameId: null,
        roundness: null,
        seed: i + 1,
        version: 1,
        versionNonce: i + 100,
        isDeleted: false,
        boundElements: null,
        updated: now,
        link: null,
        locked: false,
        points: [[0, 0], [40, 12], [80, 4]],
        pressures: [],
        simulatePressure: true,
        lastCommittedPoint: null,
      };
      ops.push({ op: 'set', node: board, field: `ink:${id}`, value: JSON.stringify(stroke) });
    }
    m.commit('user', ops);
  }, { nbCount: NB_COUNT, inkCount: INK_COUNT });

  await page.waitForFunction(
    (n) => {
      const els = [...document.querySelectorAll('[data-cover]')];
      return els.length === n && els.every((e) => !e.hidden && e.getBoundingClientRect().width > 0);
    },
    {},
    NB_COUNT,
  );
  await wait(150);

  const checkAlignment = async (label) => {
    const res = await page.evaluate(() => {
      const ex = window.moreganize.canvas;
      const st = ex.getAppState();
      const z = st.zoom.value;
      const layer = document.querySelector('.covers');
      const origin = layer.getBoundingClientRect();
      const cards = new Map(ex.getSceneElements().filter((e) => e.id.startsWith('c:')).map((e) => [e.id, e]));
      let maxErr = 0;
      let checked = 0;
      for (const el of document.querySelectorAll('[data-cover]')) {
        const card = cards.get(el.dataset.cover);
        if (!card) return { ok: false, reason: `missing card ${el.dataset.cover}` };
        if (el.hidden) return { ok: false, reason: `cover hidden ${el.dataset.cover}` };
        const r = el.getBoundingClientRect();
        const expLeft = origin.left + (card.x + st.scrollX) * z;
        const expTop = origin.top + (card.y + st.scrollY) * z;
        const expW = card.width * z;
        const expH = card.height * z;
        const err = Math.max(
          Math.abs(r.left - expLeft),
          Math.abs(r.top - expTop),
          Math.abs(r.width - expW),
          Math.abs(r.height - expH),
        );
        if (err > maxErr) maxErr = err;
        checked++;
      }
      return { ok: maxErr <= 1.5, maxErr, checked };
    });
    assert.ok(res.ok, `${label}: cover alignment failed (${JSON.stringify(res)})`);
    assert.equal(res.checked, NB_COUNT, `${label}: expected ${NB_COUNT} covers`);
  };

  await checkAlignment('initial');

  // Install MutationObserver + lightweight counters on .covers and canvas to measure per-frame work.
  await page.evaluate(() => {
    const layer = document.querySelector('.covers');
    const ex = window.moreganize.canvas;
    const stats = { coverStyleWrites: 0, totalTreeWrites: 0, coverDomQueries: 0, sceneReads: 0 };
    const origQsa = layer.querySelectorAll.bind(layer);
    layer.querySelectorAll = (...args) => { stats.coverDomQueries++; return origQsa(...args); };
    const origGetScene = ex.getSceneElements.bind(ex);
    ex.getSceneElements = (...args) => { stats.sceneReads++; return origGetScene(...args); };
    const obs = new MutationObserver((records) => {
      for (const r of records) {
        stats.totalTreeWrites++;
        if (r.target instanceof HTMLElement && r.target.hasAttribute('data-cover') && r.attributeName === 'style') {
          stats.coverStyleWrites++;
        }
      }
    });
    obs.observe(layer, { subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
    window.__boardPerf = {
      reset() { stats.coverStyleWrites = 0; stats.totalTreeWrites = 0; stats.coverDomQueries = 0; stats.sceneReads = 0; },
      read() { return { ...stats }; },
      stop() { obs.disconnect(); layer.querySelectorAll = origQsa; ex.getSceneElements = origGetScene; },
    };
  });

  // 1) Pan + zoom benchmark (60 frames).
  const panZoom = await page.evaluate(async () => {
    const ex = window.moreganize.canvas;
    const raf = () => new Promise((r) => requestAnimationFrame(r));
    window.__boardPerf.reset();
    const t0 = performance.now();
    for (let i = 0; i < 60; i++) {
      const scrollX = -40 - i * 4;
      const scrollY = -20 - Math.sin(i / 6) * 30;
      const zoom = 0.75 + (i / 60) * 0.45;
      ex.updateScene({ appState: { scrollX, scrollY, zoom: { value: zoom } } });
      await raf();
    }
    const ms = +(performance.now() - t0).toFixed(2);
    return { frames: 60, ms, ...window.__boardPerf.read() };
  });
  await checkAlignment('after pan/zoom');

  // Reset viewport to a predictable view with notebooks visible for drawing & dragging.
  await page.evaluate(() => {
    window.moreganize.canvas.updateScene({ appState: { scrollX: 0, scrollY: 0, zoom: { value: 1 } } });
  });
  await wait(80);
  await checkAlignment('after reset');

  // 2) Freedraw benchmark (3 multi-point strokes while 24 covers are mounted).
  await page.evaluate(() => {
    window.moreganize.canvas.setActiveTool({ type: 'freedraw' });
    window.__boardPerf.reset();
  });
  const beforeDrawCount = await page.evaluate(() => window.moreganize.canvas.getSceneElements().length);
  const drawT0 = Date.now();
  for (let s = 0; s < 3; s++) {
    const y0 = 640 + s * 28;
    await page.mouse.move(160, y0);
    await page.mouse.down();
    await page.mouse.move(540, y0 + 18, { steps: 25 });
    await page.mouse.up();
  }
  const drawMs = Date.now() - drawT0;
  const drawWrites = await page.evaluate(() => window.__boardPerf.read());
  const afterDrawCount = await page.evaluate(() => window.moreganize.canvas.getSceneElements().length);
  assert.equal(afterDrawCount, beforeDrawCount + 3, 'expected 3 new freedraw strokes');
  await page.waitForFunction(
    (want) => {
      const board = window.moreganize.world.board();
      const fields = window.moreganize.now().state.fields.get(board);
      let n = 0;
      for (const [k, v] of fields ?? []) if (k.startsWith('ink:') && v) n++;
      return n === want;
    },
    {},
    INK_COUNT + 3,
  );
  await checkAlignment('after drawing');

  // 3) Drag a notebook card in selection mode and verify exact placement + state commit.
  await page.evaluate(() => {
    window.moreganize.canvas.setActiveTool({ type: 'selection' });
  });
  await wait(80);
  const selectable = await page.evaluate(() => document.querySelector('.covers')?.classList.contains('selectable'));
  assert.equal(selectable, true, '.covers should have .selectable in selection mode');

  const target = await page.evaluate(() => {
    const el = document.querySelector('[data-cover="c:nb:perf:0"] .cover-title');
    const r = el.getBoundingClientRect();
    const card = window.moreganize.canvas.getSceneElements().find((e) => e.id === 'c:nb:perf:0');
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, x: Math.round(card.x), y: Math.round(card.y) };
  });
  await page.mouse.move(target.cx, target.cy);
  await page.mouse.down();
  await page.mouse.move(target.cx + 80, target.cy + 50, { steps: 10 });
  await page.mouse.up();
  await page.waitForFunction(
    ({ x, y }) => {
      const board = window.moreganize.world.board();
      const pos = window.moreganize.now().state.fields.get('nb:perf:0')?.get(`at:${board}`);
      return !!pos && pos !== `${x},${y}`;
    },
    {},
    { x: target.x, y: target.y },
  );

  const afterDrag = await page.evaluate(() => {
    const board = window.moreganize.world.board();
    const card = window.moreganize.canvas.getSceneElements().find((e) => e.id === 'c:nb:perf:0');
    const pos = window.moreganize.now().state.fields.get('nb:perf:0')?.get(`at:${board}`);
    return { x: Math.round(card.x), y: Math.round(card.y), pos };
  });
  assert.ok(afterDrag.x > target.x + 30 && afterDrag.y > target.y + 20, `expected card to move: ${JSON.stringify({ target, afterDrag })}`);
  assert.equal(afterDrag.pos, `${afterDrag.x},${afterDrag.y}`, 'dragged card position should be committed');
  await checkAlignment('after drag');

  await page.evaluate(() => window.__boardPerf.stop());

  console.log(JSON.stringify({
    covers: NB_COUNT,
    ink: INK_COUNT,
    panZoom,
    draw: { strokes: 3, ms: drawMs, ...drawWrites },
    drag: { dx: afterDrag.x - target.x, dy: afterDrag.y - target.y },
  }));
  console.log('PASS: board cover placement, pan/zoom, freedraw ink, and card drag');
}
