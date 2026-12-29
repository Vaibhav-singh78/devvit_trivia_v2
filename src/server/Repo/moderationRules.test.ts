import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canModerate,
  domainTarget,
  questionTarget,
  setTarget,
  toSubmissionRecord,
} from './moderationRules.ts';

test('canModerate accepts all and posts permissions only', () => {
  assert.equal(canModerate(['all']), true);
  assert.equal(canModerate(['posts']), true);
  assert.equal(canModerate(['wiki', 'posts']), true);
  assert.equal(canModerate(['wiki', 'access', 'config']), false);
  assert.equal(canModerate([]), false);
});

test('target builders produce distinct addressable keys', () => {
  assert.equal(domainTarget(4), 'domain:4');
  assert.equal(setTarget(9), 'set:9');
  assert.equal(questionTarget(9, 12), 'question:9:12');
});

test('toSubmissionRecord parses valid records and rejects malformed ones', () => {
  const valid = {
    id: 't1_abc123',
    kind: 'question',
    target: 'question:2:5',
    title: 'Which year?',
    username: 'alice',
    created_at: 1700000000000,
    status: 'visible',
  };
  assert.deepEqual(toSubmissionRecord(JSON.stringify(valid)), valid);
  assert.deepEqual(toSubmissionRecord(JSON.stringify({ ...valid, username: null })), {
    ...valid,
    username: null,
  });
  assert.deepEqual(toSubmissionRecord(JSON.stringify({ ...valid, status: 'removed' })), {
    ...valid,
    status: 'removed',
  });

  assert.equal(toSubmissionRecord('not json'), null);
  assert.equal(toSubmissionRecord('null'), null);
  assert.equal(toSubmissionRecord('42'), null);
  assert.equal(toSubmissionRecord('[]'), null);
  assert.equal(toSubmissionRecord(JSON.stringify({ ...valid, id: '' })), null);
  assert.equal(toSubmissionRecord(JSON.stringify({ ...valid, kind: 'user' })), null);
  assert.equal(toSubmissionRecord(JSON.stringify({ ...valid, target: '' })), null);
  assert.equal(toSubmissionRecord(JSON.stringify({ ...valid, title: 5 })), null);
  assert.equal(toSubmissionRecord(JSON.stringify({ ...valid, username: 5 })), null);
  assert.equal(toSubmissionRecord(JSON.stringify({ ...valid, created_at: 'now' })), null);
  assert.equal(toSubmissionRecord(JSON.stringify({ ...valid, status: 'pending' })), null);
  const { id, kind, target, username, created_at, status } = valid;
  assert.equal(
    toSubmissionRecord(JSON.stringify({ id, kind, target, username, created_at, status })),
    null
  );
});
