import assert from 'node:assert/strict';

export default async function (page, shot) {
  page.setDefaultTimeout(6000);
  const wait = (s) => page.waitForSelector(s, { visible: true });
  const tap = async (s) => { await wait(s); await page.tap(s); };
  const clickDueChoice = (title, pattern) => page.evaluate((t, src) => {
    const re = new RegExp(src, 'i');
    const item = [...document.querySelectorAll('.panel.due .needs-context .item')].find(
      (el) => el.querySelector('.row.top > div > div:first-child')?.textContent === t
    );
    if (!item) throw new Error(`Missing Needs context item: ${t}`);
    const btn = [...item.querySelectorAll('button')].find((b) => re.test(b.textContent ?? ''));
    if (!btn) throw new Error(`Missing button /${src}/ on ${t}`);
    btn.click();
  }, title, pattern.source);
  const overdueTitles = () => page.evaluate(() => {
    const sec = [...document.querySelectorAll('.panel.due section')].find((s) => /^Overdue\b/i.test(s.innerText.trim()));
    return sec ? [...sec.querySelectorAll('.item .row.top > div > div:first-child')].map((el) => el.textContent) : [];
  });
  const fieldsOf = (id) => page.evaluate((key) => {
    const f = window.moreganize.now().state.fields.get(key);
    return f ? Object.fromEntries(f.entries()) : {};
  }, id);

  const dueOld = await page.evaluate(() => {
    const m = window.moreganize;
    m.enableSemantic(false);
    const now = Date.now();
    const oldDue = String(now - 45 * 86400000);
    const confirmDue = String(now - 40 * 86400000);
    const recentDue = String(now - 2 * 86400000);
    m.commit('source', [
      { op: 'add', node: { id: 'pw-old', kind: 'assignment', title: 'Project Week Report', text: 'Submit your Project Week Report.', meta: { due: oldDue, course: 'Engineering' } } },
      { op: 'add', node: { id: 'pw-confirm', kind: 'assignment', title: 'Project Week Report — Phase 1', text: 'Submit Phase 1 project week report.', meta: { due: confirmDue, course: 'Design' } } },
      { op: 'add', node: { id: 'hw-recent', kind: 'assignment', title: 'Homework 4', text: 'Complete problems 1-10.', meta: { due: recentDue, course: 'Math' } } },
    ]);
    return { oldDue, confirmDue };
  });

  // Open Due and verify ambiguous Project Week Report assignments appear in Needs context, not Overdue.
  await tap('.tool-dock [aria-label="Due"]');
  await wait('.panel.due .needs-context');

  const contextText = await page.$eval('.panel.due .needs-context', (e) => e.innerText);
  const initialOverdue = await overdueTitles();
  assert.match(contextText, /Needs context/i);
  assert.match(contextText, /Project Week Report/);
  assert.match(contextText, /Known:/i);
  assert.match(contextText, /Unknown:/i);
  assert.deepEqual(initialOverdue, ['Homework 4']);

  // No forced decision: closing and reopening Due keeps the items in Needs context.
  await tap('.panel.due .row button');
  await page.waitForSelector('.panel.due', { hidden: true });
  await tap('.tool-dock [aria-label="Due"]');
  await wait('.panel.due .needs-context');
  await shot('due-needs-context');

  // 'Still due' sets deadlineConfirmed to String(due), moves item to Overdue, and supports Undo.
  await clickDueChoice('Project Week Report — Phase 1', /^Still due$/);
  await page.waitForFunction(
    (expected) => window.moreganize.now().state.fields.get('pw-confirm')?.get('deadlineConfirmed') === expected,
    {},
    dueOld.confirmDue
  );
  assert.ok((await overdueTitles()).includes('Project Week Report — Phase 1'));

  // Undo restores it back to Needs context.
  await tap('.ask .status button:first-child');
  await page.waitForFunction(() => !window.moreganize.now().state.fields.get('pw-confirm')?.get('deadlineConfirmed'));
  assert.match(await page.$eval('.panel.due .needs-context', (e) => e.innerText), /Project Week Report — Phase 1/);

  // Confirm again so it persists across reload.
  await clickDueChoice('Project Week Report — Phase 1', /^Still due$/);
  await page.waitForFunction(
    (expected) => window.moreganize.now().state.fields.get('pw-confirm')?.get('deadlineConfirmed') === expected,
    {},
    dueOld.confirmDue
  );

  // 'Previous project' / 'Not current' sets dismissed to 1 (never done), and supports Undo.
  await clickDueChoice('Project Week Report', /^(Previous project|Not current)$/);
  await page.waitForSelector('.panel.due .needs-context', { hidden: true });
  const dismissedFields = await fieldsOf('pw-old');
  assert.equal(dismissedFields.dismissed, '1');
  assert.notEqual(dismissedFields.done, '1');

  // Undo restores it back to Needs context.
  await tap('.ask .status button:first-child');
  await wait('.panel.due .needs-context');
  assert.equal((await fieldsOf('pw-old')).dismissed, undefined);

  // Dismiss again so it persists across reload.
  await clickDueChoice('Project Week Report', /^(Previous project|Not current)$/);
  await page.waitForSelector('.panel.due .needs-context', { hidden: true });
  await page.evaluate(() => window.moreganize.ensureSaved('Context check'));

  // Reload and verify both corrections persist.
  await page.reload({ waitUntil: 'networkidle0' });
  await tap('.tool-dock [aria-label="Due"]');
  await wait('.panel.due');
  assert.equal(await page.$('.panel.due .needs-context'), null);

  const reloadedOverdue = await overdueTitles();
  assert.ok(reloadedOverdue.includes('Homework 4'));
  assert.ok(reloadedOverdue.includes('Project Week Report — Phase 1'));
  assert.ok(!reloadedOverdue.includes('Project Week Report'));

  const persistedOld = await fieldsOf('pw-old');
  assert.equal(persistedOld.dismissed, '1');
  assert.notEqual(persistedOld.done, '1');
  assert.equal((await fieldsOf('pw-confirm')).deadlineConfirmed, dueOld.confirmDue);

  // Recoverability after reload: opening Detail lets the user restore the dismissed item to Due.
  await page.evaluate(() => window.moreganize.world.ui('detail', 'pw-old'));
  await wait('.panel.right');
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.panel.right button')].find((b) => /Restore to Due/i.test(b.textContent ?? ''));
    if (!btn) throw new Error('Missing Restore to Due button in Detail');
    btn.click();
  });
  await wait('.panel.due .needs-context');
  assert.match(await page.$eval('.panel.due .needs-context', (e) => e.innerText), /Project Week Report/);
  await shot('due-context-recovered');

  console.log('PASS: ambiguous Project Week Report in Needs context, known/unknown details, Still due & Previous project with Undo, reload persistence, and recovery');
}
