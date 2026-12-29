import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeById, nextIdFrom } from './authoringRules.ts';

test('nextIdFrom takes max(fields, baseline) + 1', () => {
  assert.equal(nextIdFrom([], []), 1);
  assert.equal(nextIdFrom(['3', '9', 'bad'], [2]), 10);
  assert.equal(nextIdFrom([], [4, 12]), 13);
  assert.equal(nextIdFrom(['5'], [1, 2]), 6);
});

test('nextIdFrom respects the local id floor', () => {
  assert.equal(nextIdFrom([], [], 1_000_000), 1_000_001);
  assert.equal(nextIdFrom(['1'], [2], 1_000_000), 1_000_001);
  assert.equal(nextIdFrom(['1000004'], [], 1_000_000), 1_000_005);
});

test('mergeById keeps base rows and adds unique overlay rows', () => {
  const merged = mergeById(
    [{ id: 1, name: 'a' }, { id: 2, name: 'b' }],
    [{ id: 3, name: 'c' }],
    (item) => item.id
  );
  assert.deepEqual(merged, [
    { id: 1, name: 'a' },
    { id: 2, name: 'b' },
    { id: 3, name: 'c' },
  ]);
});

test('mergeById lets the authored overlay win on the same id', () => {
  const merged = mergeById(
    [{ id: 1, name: 'base' }, { id: 2, name: 'kept' }],
    [{ id: 1, name: 'authored' }],
    (item) => item.id
  );
  assert.deepEqual(merged, [
    { id: 1, name: 'authored' },
    { id: 2, name: 'kept' },
  ]);
});
