import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from './rateLimit.ts';

test('rate limiter allows requests up to the limit within the window', () => {
  const limiter = createRateLimiter(3, 60_000);
  for (let i = 0; i < 3; i += 1) {
    const result = limiter.check('user-a', 1_000 + i);
    assert.equal(result.allowed, true);
    assert.equal(result.retryAfterSeconds, 0);
  }
  const blocked = limiter.check('user-a', 2_000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 59);
});

test('rate limiter allows requests again after the window expires', () => {
  const limiter = createRateLimiter(2, 10_000);
  assert.equal(limiter.check('user-a', 1_000).allowed, true);
  assert.equal(limiter.check('user-a', 2_000).allowed, true);
  assert.equal(limiter.check('user-a', 3_000).allowed, false);
  assert.equal(limiter.check('user-a', 11_000).allowed, true);
  assert.equal(limiter.check('user-a', 11_001).allowed, false);
});

test('rate limiter tracks keys independently and reset clears state', () => {
  const limiter = createRateLimiter(1, 5_000);
  assert.equal(limiter.check('user-a', 100).allowed, true);
  assert.equal(limiter.check('user-b', 100).allowed, true);
  assert.equal(limiter.check('user-a', 101).allowed, false);
  limiter.reset();
  assert.equal(limiter.check('user-a', 102).allowed, true);
});
