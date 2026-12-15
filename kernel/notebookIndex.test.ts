import { test } from 'node:test';
import assert from 'node:assert/strict';
import { append, materialize, pen, type Op, type State } from './log.ts';
import {
  handoutsBySheet,
  handoutsForSheet,
  indexNotebookSheets,
  placedItemsBySheet,
  placedItemsForSheet,
} from './notebookIndex.ts';

const p = pen('notebook-index-test');

function buildState(ops: Op[]): State {
  return materialize(append(new Map(), ...ops.map((op) => p('user', op))));
}

test('empty and duplicate pageIds are handled cleanly', () => {
  const state = buildState([
    { op: 'add', node: { id: 'p1', kind: 'board', title: 'Page 1', text: '', meta: {} } },
    { op: 'add', node: { id: 'f1', kind: 'file', title: 'Handout', text: '', meta: {} } },
    { op: 'set', node: 'f1', field: 'at:p1', value: '10,20' },
  ]);

  const empty = indexNotebookSheets(state, []);
  assert.equal(empty.placements.size, 0);
  assert.equal(empty.handwriting.size, 0);
  assert.deepEqual(handoutsForSheet(state, undefined), []);
  assert.deepEqual(placedItemsForSheet(state, undefined), []);

  const duped = handoutsBySheet(state, ['p1', 'p1']);
  assert.deepEqual(duped.get('p1'), [{ id: 'f1', title: 'Handout', kind: 'file' }]);
});

test('handouts preserve numeric case-insensitive order, fallback, and filter rules', () => {
  const state = buildState([
    { op: 'add', node: { id: 'p1', kind: 'board', title: 'Page 1', text: '', meta: {} } },
    { op: 'add', node: { id: 'p2', kind: 'board', title: 'Page 2', text: '', meta: {} } },
    { op: 'add', node: { id: 'other', kind: 'board', title: 'Other', text: '', meta: {} } },

    { op: 'add', node: { id: 'a', kind: 'file', title: 'Worksheet 10', text: '', meta: {} } },
    { op: 'set', node: 'a', field: 'at:p1', value: '10,10' },

    { op: 'add', node: { id: 'b', kind: 'scan', title: 'worksheet 2', text: '', meta: {} } },
    { op: 'set', node: 'b', field: 'at:p1', value: 'not-a-coord' }, // non-numeric still shown in Contents

    { op: 'add', node: { id: 'c', kind: 'doc', title: '', text: '', meta: { name: 'ignored-in-contents.pdf' } } },
    { op: 'set', node: 'c', field: 'at:p1', value: '30,40' },

    { op: 'add', node: { id: 'd', kind: 'file', title: 'Original', text: '', meta: {} } },
    { op: 'set', node: 'd', field: 'title', value: 'Alpha Override' },
    { op: 'set', node: 'd', field: 'at:p1', value: '5,5' },

    // Cleared tombstone and placement on unrelated board must be excluded
    { op: 'add', node: { id: 'e', kind: 'file', title: 'Removed', text: '', meta: {} } },
    { op: 'set', node: 'e', field: 'at:p1', value: '' },
    { op: 'set', node: 'e', field: 'at:other', value: '1,1' },

    // Dangling field for missing node must be skipped
    { op: 'set', node: 'ghost', field: 'at:p1', value: '0,0' },
  ]);

  const bySheet = handoutsBySheet(state, ['p1', 'p2']);
  assert.equal(bySheet.has('p2'), false);
  assert.deepEqual(bySheet.get('p1'), [
    { id: 'c', title: '(untitled)', kind: 'doc' },
    { id: 'd', title: 'Alpha Override', kind: 'file' },
    { id: 'b', title: 'worksheet 2', kind: 'scan' },
    { id: 'a', title: 'Worksheet 10', kind: 'file' },
  ]);
});

test('placedItemsBySheet preserves spatial sort, finite-coord filter, label cleaning, and filename fallback', () => {
  const state = buildState([
    { op: 'add', node: { id: 'p1', kind: 'board', title: 'Page 1', text: '', meta: {} } },

    { op: 'add', node: { id: 'n1', kind: 'file', title: 'Lab\n  Notes', text: '', meta: { name: 'lab-1.pdf' } } },
    { op: 'set', node: 'n1', field: 'at:p1', value: '100,200' },

    // Same filename as title (case-insensitive) -> no duplicate suffix
    { op: 'add', node: { id: 'n2', kind: 'file', title: 'Syllabus.PDF', text: '', meta: { name: 'syllabus.pdf' } } },
    { op: 'set', node: 'n2', field: 'at:p1', value: '50,200' },

    // Empty title -> falls back to meta.name (no duplicate suffix)
    { op: 'add', node: { id: 'n3', kind: 'scan', title: '', text: '', meta: { name: 'scan-03.png' } } },
    { op: 'set', node: 'n3', field: 'at:p1', value: '-12.5,40' },

    // Empty title and meta.name -> falls back to node id
    { op: 'add', node: { id: 'n4', kind: 'note', title: '', text: '', meta: {} } },
    { op: 'set', node: 'n4', field: 'at:p1', value: '50,200' },

    // Invalid coordinates -> filtered out
    { op: 'add', node: { id: 'bad1', kind: 'file', title: 'Bad 1', text: '', meta: {} } },
    { op: 'set', node: 'bad1', field: 'at:p1', value: '100' },
    { op: 'add', node: { id: 'bad2', kind: 'file', title: 'Bad 2', text: '', meta: {} } },
    { op: 'set', node: 'bad2', field: 'at:p1', value: 'NaN,20' },
    { op: 'add', node: { id: 'bad3', kind: 'file', title: 'Bad 3', text: '', meta: {} } },
    { op: 'set', node: 'bad3', field: 'at:p1', value: '' },
  ]);

  const bySheet = placedItemsBySheet(state, ['p1']);
  assert.deepEqual(bySheet.get('p1'), [
    { x: -12.5, y: 40, label: 'scan-03.png' },
    { x: 50, y: 200, label: 'n4' },
    { x: 50, y: 200, label: 'Syllabus.PDF' },
    { x: 100, y: 200, label: 'Lab Notes (lab-1.pdf)' },
  ]);
});

test('adaptive lookup matches across both fields.size <= pageCount and fields.size > pageCount', () => {
  const ops: Op[] = [];
  const pages = Array.from({ length: 10 }, (_, i) => `p${i + 1}`);
  for (const id of pages) {
    ops.push({ op: 'add', node: { id, kind: 'board', title: id, text: '', meta: {} } });
  }

  // Node with few fields (2 <= 10) pinned on two pages
  ops.push({ op: 'add', node: { id: 'small', kind: 'file', title: 'Small', text: '', meta: {} } });
  ops.push({ op: 'set', node: 'small', field: 'at:p2', value: '10,20' });
  ops.push({ op: 'set', node: 'small', field: 'at:p9', value: '30,40' });

  // Node with many fields (25 > 10 and 25 > 2) pinned on p2
  ops.push({ op: 'add', node: { id: 'heavy', kind: 'file', title: 'Heavy', text: '', meta: {} } });
  for (let i = 0; i < 24; i++) {
    ops.push({ op: 'set', node: 'heavy', field: `ink:s${i}`, value: '{}' });
  }
  ops.push({ op: 'set', node: 'heavy', field: 'at:p2', value: '5,15' });

  const state = buildState(ops);

  // Many pages (small takes fields-iteration branch, heavy takes pageKeys-lookup branch)
  const many = placedItemsBySheet(state, pages);
  assert.deepEqual(many.get('p2'), [
    { x: 5, y: 15, label: 'Heavy' },
    { x: 10, y: 20, label: 'Small' },
  ]);
  assert.deepEqual(many.get('p9'), [{ x: 30, y: 40, label: 'Small' }]);

  // Single page (both nodes have fields.size > pageCount)
  const single = placedItemsBySheet(state, ['p2']);
  assert.deepEqual(single.get('p2'), many.get('p2'));
});

test('optional handwriting indexing respects inkSource, whitespace normalization, and invalid JSON', () => {
  const state = buildState([
    { op: 'add', node: { id: 'p1', kind: 'board', title: 'Page 1', text: '', meta: {} } },
    { op: 'add', node: { id: 'hw1', kind: 'handwriting', title: 'Fallback', text: '  line 1\n  line 2  ', meta: {} } },
    { op: 'set', node: 'hw1', field: 'inkSource', value: JSON.stringify(['p1', 'el1']) },

    { op: 'add', node: { id: 'hw2', kind: 'handwriting', title: 'Title Only', text: '', meta: {} } },
    { op: 'set', node: 'hw2', field: 'inkSource', value: JSON.stringify(['p1']) },

    { op: 'add', node: { id: 'hwBad', kind: 'handwriting', title: 'Bad', text: 'ignored', meta: {} } },
    { op: 'set', node: 'hwBad', field: 'inkSource', value: '{not-json' },

    { op: 'add', node: { id: 'note1', kind: 'note', title: 'Not HW', text: 'ignored', meta: {} } },
    { op: 'set', node: 'note1', field: 'inkSource', value: JSON.stringify(['p1']) },
  ]);

  const withoutHw = indexNotebookSheets(state, ['p1']);
  assert.equal(withoutHw.handwriting.size, 0);

  const withHw = indexNotebookSheets(state, ['p1'], { includeHandwriting: true });
  assert.deepEqual(withHw.handwriting.get('p1'), ['line 1 line 2', 'Title Only']);
});
