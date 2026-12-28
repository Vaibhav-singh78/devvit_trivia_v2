import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeAnswer } from './judge.ts';

test('judgeAnswer marks the matching choice correct', () => {
  assert.equal(judgeAnswer('Paris', 'Paris', false), 'c');
});

test('judgeAnswer marks a non-matching choice wrong', () => {
  assert.equal(judgeAnswer('London', 'Paris', false), 'w');
  assert.equal(judgeAnswer('', 'Paris', false), 'w');
});

test('judgeAnswer marks timeouts with t regardless of choice', () => {
  assert.equal(judgeAnswer('Paris', 'Paris', true), 't');
  assert.equal(judgeAnswer('London', 'Paris', true), 't');
});
