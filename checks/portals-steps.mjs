// Browser check for recursive board portals: real gestures, parent/child ink isolation,
// card drag-into-portal, nested navigation including mid-stroke protection & edge zoom-out, and reload persistence.
import assert from 'node:assert/strict';

export default async function(page, shot) {
  page.setDefaultTimeout(7000);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const currentBoard = () => page.evaluate(() => window.moreganize.now().state.fields.get('app')?.get('board') || 'board:home');
  const inkIds = boardId => page.evaluate(b => {
    const fields = window.moreganize.now().state.fields.get(b);
    return [...fields ?? []].filter(([k, v]) => k.startsWith('ink:') && v).map(([k]) => k.slice(4)).sort();
  }, boardId);
  const fieldOf = (nodeId, field) => page.evaluate((id, f) => window.moreganize.now().state.fields.get(id)?.get(f) ?? '', nodeId, field);
  const waitBoard = expected => page.waitForFunction(
    b => (window.moreganize.now().state.fields.get('app')?.get('board') || 'board:home') === b,
    { timeout: 6000 },
    expected,
  );
  const waitInkCount = (boardId, count) => page.waitForFunction((b, n) => {
    const fields = window.moreganize.now().state.fields.get(b);
    const list = [...fields ?? []].filter(([k, v]) => k.startsWith('ink:') && v);
    return list.length === n;
  }, { timeout: 6000 }, boardId, count);

  const createBoardOnCurrent = async (name) => {
    await page.click('.tools-trigger');
    await page.waitForSelector('.tools .tool-actions button:nth-child(3)');
    await page.click('.tools .tool-actions button:nth-child(3)');
    await page.waitForSelector('.tools form input');
    await page.type('.tools form input', name);
    await page.click('.tools form .tool-actions button:nth-child(2)'); // Create on board
  };

  await page.setViewport({ width: 1180, height: 820, hasTouch: true });
  await page.waitForSelector('canvas.interactive');

  // 1. Create a nested board ("Physics") directly on Home via Tools -> Create on board.
  await createBoardOnCurrent('Physics');
  await page.waitForSelector('.board-portal[data-portal="board:physics"]', { visible: true });
  assert.equal(await currentBoard(), 'board:home');
  assert.equal(await fieldOf('board:physics', 'parentBoard'), 'board:home');
  assert.ok(await fieldOf('board:physics', 'at:board:home'), 'Physics should be positioned on home');
  await shot?.('portals-home');

  // 2. Draw a stroke on Home OUTSIDE the Physics portal and verify parent/child ink isolation.
  const outsidePt = await page.evaluate(() => {
    const portal = document.querySelector('.board-portal[data-portal="board:physics"]');
    const r = portal ? portal.getBoundingClientRect() : { left: 400, right: 730, top: 200, bottom: 655 };
    const x = r.left > 180 ? Math.max(90, r.left - 90) : Math.min(window.innerWidth - 90, r.right + 90);
    return { x, y: 260 };
  });
  await page.evaluate(() => window.moreganize.canvas.setActiveTool({ type: 'freedraw' }));
  await page.mouse.move(outsidePt.x, outsidePt.y);
  await page.mouse.down();
  await page.mouse.move(outsidePt.x + 55, outsidePt.y + 40, { steps: 8 });
  await page.mouse.up();
  await waitInkCount('board:home', 1);
  assert.deepEqual(await inkIds('board:physics'), [], 'Parent stroke must not leak into child board');

  // 3. Draw near the center of the Physics portal -> routes ink directly into Physics & enters seamlessly.
  const physicsZone = await page.$eval('.portal-draw-zone[data-portal-draw="board:physics"]', el => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  await page.mouse.move(physicsZone.x + physicsZone.w * 0.4, physicsZone.y + physicsZone.h * 0.45);
  await page.mouse.down();
  await page.mouse.move(physicsZone.x + physicsZone.w * 0.62, physicsZone.y + physicsZone.h * 0.58, { steps: 10 });
  await page.mouse.up();

  await waitBoard('board:physics');
  await page.waitForSelector('canvas.interactive');
  await waitInkCount('board:physics', 1);
  assert.equal((await inkIds('board:home')).length, 1, 'Child portal stroke must not leak onto parent');
  const physicsSceneCount = await page.evaluate(() => window.moreganize.canvas.getSceneElements().filter(e => e.type === 'freedraw').length);
  assert.equal(physicsSceneCount, 1, 'First stroke drawn on portal must appear inside child Excalidraw scene');

  // 4. Mid-stroke edge protection: dragging across the left edge while drawing must NOT exit;
  //    lifting the pen on the edge rail then dwelling triggers edge zoom-out back to Home.
  await wait(700); // pass mount grace period
  await page.evaluate(() => window.moreganize.canvas.setActiveTool({ type: 'freedraw' }));
  await page.mouse.move(320, 360);
  await page.mouse.down();
  await page.mouse.move(10, 360, { steps: 12 });
  await wait(900); // longer than edge dwell while still drawing
  assert.equal(await currentBoard(), 'board:physics', 'Must never zoom out mid-stroke');
  await page.mouse.up(); // pen-up while resting on left edge rail starts deliberate dwell

  await waitBoard('board:home');
  await page.waitForSelector('.board-portal[data-portal="board:physics"] .portal-canvas-host canvas', { visible: true });
  await waitInkCount('board:physics', 2);
  const inkAttr = await page.$eval('.board-portal[data-portal="board:physics"]', el => el.getAttribute('data-ink-count'));
  assert.equal(inkAttr, '2', 'Portal preview should reflect both strokes in child');
  await shot?.('portals-preview');

  // 5. Recursive nesting (Home -> Physics -> Optics) + Back button & Right edge zoom-out.
  await page.click('.portal-open-btn[data-portal-open="board:physics"]');
  await waitBoard('board:physics');
  await createBoardOnCurrent('Optics');
  await page.waitForSelector('.board-portal[data-portal="board:optics"]', { visible: true });
  assert.equal(await fieldOf('board:optics', 'parentBoard'), 'board:physics');

  const opticsZone = await page.$eval('.portal-draw-zone[data-portal-draw="board:optics"]', el => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  await page.mouse.move(opticsZone.x + opticsZone.w * 0.42, opticsZone.y + opticsZone.h * 0.42);
  await page.mouse.down();
  await page.mouse.move(opticsZone.x + opticsZone.w * 0.6, opticsZone.y + opticsZone.h * 0.6, { steps: 10 });
  await page.mouse.up();

  await waitBoard('board:optics');
  await waitInkCount('board:optics', 1);
  assert.equal((await inkIds('board:physics')).length, 2, 'Grandchild ink must stay isolated from parent');
  assert.equal((await inkIds('board:home')).length, 1, 'Grandchild ink must stay isolated from root');
  await shot?.('portals-nested');

  // Back button returns to Physics
  await page.waitForSelector('.portal-back-btn[data-portal-back="board:physics"]', { visible: true });
  await page.click('.portal-back-btn[data-portal-back="board:physics"]');
  await waitBoard('board:physics');

  // Deliberate hover dwell on right edge rail zooms out from Physics -> Home
  await wait(700);
  const rightRail = await page.$eval('.portal-edge-rail.right', el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(rightRail.x, rightRail.y);
  await waitBoard('board:home');

  // 6. Drag a card into the Physics portal -> moves cleanly with no duplicate or loss.
  await page.evaluate(() => {
    const m = window.moreganize;
    const pAt = (m.now().state.fields.get('board:physics')?.get('at:board:home') || '0,0').split(',').map(Number);
    const nx = Math.round((pAt[0] || 0) - 290);
    const ny = Math.round((pAt[1] || 0) + 120);
    m.commit('user', [
      { op: 'add', node: { id: 'note:portal-card', kind: 'note', title: 'Wave Notes', text: 'Snell law', meta: {} } },
      { op: 'set', node: 'note:portal-card', field: 'at:board:home', value: `${nx},${ny}` },
    ]);
  });
  await page.waitForFunction(() => window.moreganize.canvas.getSceneElements().some(e => e.id === 'c:note:portal-card'));
  await page.evaluate(() => {
    const ex = window.moreganize.canvas;
    ex.setActiveTool({ type: 'selection' });
    ex.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.7, maxZoom: 1 });
  });
  await wait(150);

  const dragCoords = await page.evaluate(() => {
    const ex = window.moreganize.canvas;
    const st = ex.getAppState();
    const card = ex.getSceneElements().find(e => e.id === 'c:note:portal-card');
    const portal = document.querySelector('.board-portal[data-portal="board:physics"]');
    if (!card || !portal) return null;
    const pr = portal.getBoundingClientRect();
    const canvasRect = document.querySelector('canvas.interactive').getBoundingClientRect();
    return {
      fromX: canvasRect.left + (card.x + card.width / 2 + st.scrollX) * st.zoom.value,
      fromY: canvasRect.top + (card.y + card.height / 2 + st.scrollY) * st.zoom.value,
      toX: pr.left + pr.width / 2,
      toY: pr.top + pr.height / 2,
    };
  });
  assert.ok(dragCoords, 'Card and portal coordinates must be measurable');
  await page.mouse.move(dragCoords.fromX, dragCoords.fromY);
  await page.mouse.down();
  await page.mouse.move(dragCoords.toX, dragCoords.toY, { steps: 14 });
  await page.mouse.up();

  await page.waitForFunction(() => {
    const f = window.moreganize.now().state.fields.get('note:portal-card');
    return !!f?.get('at:board:physics') && !f?.get('at:board:home');
  }, { timeout: 6000 });
  assert.ok(await fieldOf('note:portal-card', 'at:board:physics'), 'Card should be placed in Physics');
  assert.equal(await fieldOf('note:portal-card', 'at:board:home'), '', 'Card should be removed from Home (no duplicate)');

  // 7. Reload persistence check for all ink, hierarchy, and moved card.
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.board-portal[data-portal="board:physics"]', { visible: true });
  assert.equal((await inkIds('board:home')).length, 1, 'Home ink persists across reload');
  assert.equal((await inkIds('board:physics')).length, 2, 'Physics ink persists across reload');
  assert.equal((await inkIds('board:optics')).length, 1, 'Optics ink persists across reload');
  assert.equal(await fieldOf('board:physics', 'parentBoard'), 'board:home');
  assert.equal(await fieldOf('board:optics', 'parentBoard'), 'board:physics');
  assert.ok(await fieldOf('note:portal-card', 'at:board:physics'), 'Moved card persists in child across reload');
  assert.equal(await fieldOf('note:portal-card', 'at:board:home'), '', 'Moved card stays absent from parent across reload');

  console.log('PASS: portals creation, center-draw routing, ink isolation, mid-stroke edge safety, recursive navigation, card drag-in, reload persistence');
}
