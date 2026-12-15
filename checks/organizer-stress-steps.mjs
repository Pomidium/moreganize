import assert from 'node:assert/strict';

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const round = (v) => Math.round(v * 100) / 100;
  return {
    count: sorted.length,
    minMs: round(sorted[0] ?? 0),
    medianMs: round(percentile(sorted, 50)),
    p95Ms: round(percentile(sorted, 95)),
    maxMs: round(sorted[sorted.length - 1] ?? 0),
    meanMs: round(sorted.length ? sum / sorted.length : 0),
  };
}

export default async function (page) {
  page.setDefaultTimeout(30000);
  const label = (name) => `[aria-label="${name}"]`;
  const click = async (selector) => {
    await page.waitForSelector(selector, { visible: true });
    await page.click(selector);
  };
  const act = (name) => click(label(name));
  const rows = () => page.$$eval('.org-item', (els) => els.map((e) => e.dataset.id));

  // Build 2500 synthetic mixed library items via window.moreganize.commit (no personal data).
  const totalItems = 2500;
  const queryCount = 16;
  await page.waitForSelector('canvas.interactive');
  const seedInfo = await page.evaluate(({ totalItems, queryCount }) => {
    const kinds = ['note', 'file', 'email', 'assignment', 'scan', 'handwriting', 'link', 'notebook'];
    const workflows = ['Inbox', 'Next', 'Waiting', 'Reference', ''];
    const bgProjects = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta'];
    const courses = ['biology', 'chemistry', 'history', 'literature', 'mathematics', 'physics'];
    const topics = ['summary', 'outline', 'diagram', 'problem-set', 'reading', 'review'];
    const now = Date.now();
    const day = 86400000;

    // Two dedicated existing items for overlapping project bulk add + undo + reload durability:
    // - overlapA starts in Atlas and Harbor
    // - overlapB starts in Harbor only
    // - atlasPeer starts in Atlas only (verifies other project members stay intact)
    const overlapA = { id: 'stress-overlap-a', title: 'Synthetic Overlap Item A' };
    const overlapB = { id: 'stress-overlap-b', title: 'Synthetic Overlap Item B' };
    const atlasPeer = { id: 'stress-atlas-peer', title: 'Synthetic Atlas Peer' };

    // 16 unique body queries spread across the 2500-item collection and across item kinds.
    const queries = [];
    const queryIndices = new Map();
    for (let q = 0; q < queryCount; q++) {
      const idx = Math.floor(((q + 1) * (totalItems - 20)) / (queryCount + 1)) + 10;
      const token = `xqbody${String(q + 1).padStart(2, '0')}k${(idx * 37) % 997}`;
      const id = `stress-item-${String(idx).padStart(4, '0')}`;
      queryIndices.set(idx, token);
      queries.push({ query: token, expectedIds: [id], kind: kinds[idx % kinds.length] });
    }

    const chunkSize = 500;
    const t0 = performance.now();
    for (let start = 0; start < totalItems; start += chunkSize) {
      const ops = [];
      const end = Math.min(totalItems, start + chunkSize);
      for (let i = start; i < end; i++) {
        let id = `stress-item-${String(i).padStart(4, '0')}`;
        let title = `Synthetic Item ${String(i).padStart(4, '0')}`;
        const kind = kinds[i % kinds.length];
        if (i === 0) { id = overlapA.id; title = overlapA.title; }
        else if (i === 1) { id = overlapB.id; title = overlapB.title; }
        else if (i === 2) { id = atlasPeer.id; title = atlasPeer.title; }

        const uniqueBody = queryIndices.get(i);
        const bodyParts = [
          `Synthetic body paragraph for record ${i} in category ${courses[i % courses.length]}.`,
          `Contains procedural notes about ${topics[i % topics.length]} and milestone ${i % 25}.`,
        ];
        if (uniqueBody) bodyParts.push(`Anchor phrase ${uniqueBody} verified in body text.`);
        const text = bodyParts.join(' ');

        const meta = {};
        if (kind === 'email') meta.sender = `bot-${i % 19}@example.invalid`;
        if (kind === 'file') meta.name = `artifact-${i}.txt`;
        if (kind === 'link') meta.location = `https://example.invalid/doc/${i}`;

        ops.push({ op: 'add', node: { id, kind, title, text, meta } });
        ops.push({ op: 'set', node: id, field: 'added', value: String(now - (totalItems - i) * 60000) });

        const wf = workflows[i % workflows.length];
        if (wf) ops.push({ op: 'set', node: id, field: 'workflow', value: wf });
        if (i >= 3 && i % 11 === 0) ops.push({ op: 'set', node: id, field: 'done', value: '1' });

        // Mix of overdue, today, this week, later, and undated items.
        if (i >= 3) {
          const dueMod = i % 10;
          if (dueMod === 0) ops.push({ op: 'set', node: id, field: 'due', value: String(now - 2 * day) });
          else if (dueMod === 1) ops.push({ op: 'set', node: id, field: 'due', value: String(now + 1800000) });
          else if (dueMod === 2) ops.push({ op: 'set', node: id, field: 'due', value: String(now + 4 * day) });
          else if (dueMod === 3) ops.push({ op: 'set', node: id, field: 'due', value: String(now + 21 * day) });
        }

        if (i === 0) {
          ops.push({ op: 'set', node: id, field: 'project:atlas', value: 'Atlas' });
          ops.push({ op: 'set', node: id, field: 'project:harbor', value: 'Harbor' });
        } else if (i === 1) {
          ops.push({ op: 'set', node: id, field: 'project:harbor', value: 'Harbor' });
        } else if (i === 2) {
          ops.push({ op: 'set', node: id, field: 'project:atlas', value: 'Atlas' });
        } else {
          if (i % 3 === 0) {
            const p = bgProjects[i % bgProjects.length];
            ops.push({ op: 'set', node: id, field: 'project:' + p.toLowerCase(), value: p });
          }
          if (i % 7 === 0) {
            const p2 = bgProjects[(i + 3) % bgProjects.length];
            ops.push({ op: 'set', node: id, field: 'project:' + p2.toLowerCase(), value: p2 });
          }
          if (i % 4 === 0) ops.push({ op: 'tag', node: id, tag: 'course/' + courses[i % courses.length] });
          if (i % 5 === 0) ops.push({ op: 'tag', node: id, tag: 'topic/' + topics[i % topics.length] });
        }
      }
      window.moreganize.commit('user', ops, `stress-seed:${start}`);
    }
    const seedMs = Math.round((performance.now() - t0) * 100) / 100;
    return { seedMs, overlapA, overlapB, atlasPeer, queries };
  }, { totalItems, queryCount });

  // Ensure initial seed is flushed to storage before interacting.
  await page.evaluate(() => window.moreganize.exportDatabase());

  // 1. Real UI open organizer + timing.
  await page.waitForSelector(label('Organize'), { visible: true });
  const openStart = performance.now();
  await page.click(label('Organize'));
  await page.waitForFunction(
    (expected) => {
      const header = document.querySelector('.organizer header .label');
      const items = document.querySelectorAll('.organizer .org-item');
      return header?.textContent?.trim() === `${expected} items` && items.length > 0;
    },
    {},
    totalItems,
  );
  const openMs = Math.round((performance.now() - openStart) * 100) / 100;

  // 2. Time search response to rendered correct rows for 16 unique body queries.
  const searchSelector = label('Search everything');
  await page.waitForSelector(searchSelector, { visible: true });
  const searchSamples = [];

  for (const { query, expectedIds } of seedInfo.queries) {
    // Clear previous search cleanly before starting the timer.
    await page.$eval(searchSelector, (el) => {
      el.focus();
      el.select();
    });
    await page.keyboard.press('Backspace');
    await page.waitForFunction(
      (sel) => {
        const el = document.querySelector(sel);
        return el && el.value === '' && document.querySelectorAll('.org-item').length >= 60;
      },
      {},
      searchSelector,
    );

    const t0 = performance.now();
    await page.keyboard.sendCharacter(query);
    await page.waitForFunction(
      (ids) => {
        const els = [...document.querySelectorAll('.org-item')];
        return els.length === ids.length && els.every((el, idx) => el.dataset.id === ids[idx]);
      },
      {},
      expectedIds,
    );
    const elapsed = performance.now() - t0;
    searchSamples.push(elapsed);

    const renderedIds = await rows();
    assert.deepEqual(renderedIds, expectedIds, `Query ${query} should render exact expected IDs`);
  }

  // Clear search back to normal list.
  await page.$eval(searchSelector, (el) => {
    el.focus();
    el.select();
  });
  await page.keyboard.press('Backspace');
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      return el && el.value === '';
    },
    {},
    searchSelector,
  );

  // 3. Real multi-select overlapping project bulk add + undo across two existing items.
  const { overlapA, overlapB, atlasPeer } = seedInfo;
  const expectedHarbor = [overlapA.id, overlapB.id].sort();
  const expectedAtlasBefore = [overlapA.id, atlasPeer.id].sort();
  const expectedAtlasDuring = [overlapA.id, overlapB.id, atlasPeer.id].sort();

  await act('Project Atlas');
  assert.deepEqual((await rows()).sort(), expectedAtlasBefore, 'Atlas initial members');

  await act('Project Harbor');
  assert.deepEqual((await rows()).sort(), expectedHarbor, 'Harbor initial members');

  // Multi-select overlapA (already in Atlas) and overlapB (not in Atlas), bulk add to Atlas.
  await act('Select items');
  await act(`Select ${overlapA.title}`);
  await act(`Select ${overlapB.title}`);
  await page.waitForSelector('.org-bulk [aria-label="Project name"]', { visible: true });
  await page.type('.org-bulk [aria-label="Project name"]', 'Atlas');
  await page.keyboard.press('Enter');

  await act('Project Atlas');
  assert.deepEqual((await rows()).sort(), expectedAtlasDuring, 'Atlas members after overlapping bulk add');

  // Undo the bulk add: overlapB must be removed from Atlas, while overlapA remains in Atlas.
  await act('Undo organization');
  await act('Project Atlas');
  assert.deepEqual((await rows()).sort(), expectedAtlasBefore, 'Atlas members after undo (existing overlap preserved)');

  await act('Project Harbor');
  assert.deepEqual((await rows()).sort(), expectedHarbor, 'Harbor members remain intact after undo');

  // Also perform a kept bulk add to a new project ("Relay") so reload durability checks both
  // the undone overlap state and a persisted bulk addition.
  await act('Select items');
  await act(`Select ${overlapA.title}`);
  await act(`Select ${overlapB.title}`);
  await page.waitForSelector('.org-bulk [aria-label="Project name"]', { visible: true });
  await page.type('.org-bulk [aria-label="Project name"]', 'Relay');
  await page.keyboard.press('Enter');

  await act('Project Relay');
  assert.deepEqual((await rows()).sort(), expectedHarbor, 'Relay members before reload');

  // Flush persistence before reload.
  await page.evaluate(() => window.moreganize.exportDatabase());

  // 4. Reload durability: verify count, overlapping undo result, persisted bulk add, and body search.
  await page.reload({ waitUntil: 'networkidle0' });
  const reloadOpenStart = performance.now();
  await act('Organize');
  await page.waitForFunction(
    (expected) => document.querySelector('.organizer header .label')?.textContent?.trim() === `${expected} items`,
    {},
    totalItems,
  );
  const reloadOpenMs = Math.round((performance.now() - reloadOpenStart) * 100) / 100;

  await act('Project Atlas');
  assert.deepEqual((await rows()).sort(), expectedAtlasBefore, 'Atlas members durable after reload');

  await act('Project Harbor');
  assert.deepEqual((await rows()).sort(), expectedHarbor, 'Harbor members durable after reload');

  await act('Project Relay');
  assert.deepEqual((await rows()).sort(), expectedHarbor, 'Relay bulk-added members durable after reload');

  // Verify a unique body search after reload returns the exact ID.
  const verifyQuery = seedInfo.queries[Math.floor(seedInfo.queries.length / 2)];
  await page.$eval(searchSelector, (el) => {
    el.focus();
    el.select();
  });
  await page.keyboard.sendCharacter(verifyQuery.query);
  await page.waitForFunction(
    (ids) => {
      const els = [...document.querySelectorAll('.org-item')];
      return els.length === ids.length && els.every((el, idx) => el.dataset.id === ids[idx]);
    },
    {},
    verifyQuery.expectedIds,
  );
  assert.deepEqual(await rows(), verifyQuery.expectedIds, 'Unique body search durable after reload');

  const report = {
    items: totalItems,
    seedMs: seedInfo.seedMs,
    openMs,
    reloadOpenMs,
    search: stats(searchSamples),
    overlapBulkUndo: 'PASS',
    reloadDurability: 'PASS',
  };
  console.log('ORGANIZER_STRESS_REPORT ' + JSON.stringify(report));
}
