import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextStreakState } from './stats.ts';

test('nextStreakState extends current streak and raises best on correct', () => {
  assert.deepEqual(nextStreakState(0, 0, true), { current_streak: 1, best_streak: 1 });
  assert.deepEqual(nextStreakState(4, 4, true), { current_streak: 5, best_streak: 5 });
});

test('nextStreakState keeps a higher best streak on correct', () => {
  assert.deepEqual(nextStreakState(2, 7, true), { current_streak: 3, best_streak: 7 });
});

test('nextStreakState resets current and preserves best on wrong', () => {
  assert.deepEqual(nextStreakState(5, 5, false), { current_streak: 0, best_streak: 5 });
  assert.deepEqual(nextStreakState(0, 3, false), { current_streak: 0, best_streak: 3 });
});
