import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recognize } from './hold.ts';

test('a slightly shaky line snaps to level and follows the tip', () => {
  const shape = recognize([[0,0],[20,2],[50,-3],[80,1],[120,4]], 1);
  assert.equal(shape?.kind, 'line');
  assert.equal(shape?.preview([120,4]).at(-1)?.[1], 0);
  assert.deepEqual(shape?.preview([100,62]).at(-1), [100,62]);
});

test('recognizes rough closed outlines starting mid-edge, not just at a corner', () => {
  assert.equal(recognize([[0,0],[50,1],[49,62],[-48,60],[-50,-1],[-4,1]], 1)?.kind, 'rectangle');
  assert.equal(recognize([[0,0],[50,2],[0,-78],[-49,1],[-5,0]], 1)?.kind, 'triangle');
  const oval = Array.from({length:41}, (_,i): [number,number] => [80*(Math.cos(i*Math.PI/20)-1),50*Math.sin(i*Math.PI/20)]);
  const shape = recognize(oval, 1);
  assert.equal(shape?.kind, 'ellipse');
  const bigger = shape!.preview([80,0]);
  assert.deepEqual(bigger[0], bigger.at(-1));
  assert.ok(bigger[0][0] > 75);
});

test('ignores small letters, backtracking, open curves and empty strokes', () => {
  assert.equal(recognize([], 1), undefined);
  assert.equal(recognize([[0,0],[0,70]], 0.4), undefined);
  assert.equal(recognize([[0,0],[100,1],[10,0],[110,0]], 1), undefined);
  assert.equal(recognize([[0,0],[25,40],[70,60],[100,50],[120,0]], 1), undefined);
  assert.equal(recognize([[0,0],[0,15],[14,15],[14,0],[0,0]], 1), undefined);
});

test('near-square and near-circle fits have exact equal spans', () => {
  const circle = Array.from({length:41}, (_,i): [number,number] => [52*(Math.cos(i*Math.PI/20)-1),50*Math.sin(i*Math.PI/20)]);
  for (const fit of [recognize(circle, 1), recognize([[0,0],[100,0],[100,104],[0,104],[0,0]], 1)]) {
    assert.ok(fit);
    const outline = fit.preview([0,0]);
    const span = (a: number[]) => Math.max(...a) - Math.min(...a);
    assert.ok(Math.abs(span(outline.map(p => p[0])) - span(outline.map(p => p[1]))) < 1e-6);
  }
});
