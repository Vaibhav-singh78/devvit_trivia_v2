import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  decodeAnswer,
  encodeAnswer,
  keys,
  pointsForLevel,
  toAnswerFlag,
} from './schema.ts';

test('encodeAnswer → decodeAnswer round-trips options and correct', () => {
  const raw = encodeAnswer(['Pompeii', 'Carthage', 'Sparta', 'Athens'], 'Pompeii');
  const decoded = decodeAnswer(raw);
  assert.deepEqual(decoded, {
    options: ['Pompeii', 'Carthage', 'Sparta', 'Athens'],
    correct: 'Pompeii',
  });
});

test('decodeAnswer returns null for malformed hyper-strings', () => {
  assert.equal(decodeAnswer('not json'), null);
  assert.equal(decodeAnswer('null'), null);
  assert.equal(decodeAnswer('42'), null);
  assert.equal(decodeAnswer('{"options":["a"]}'), null);
  assert.equal(decodeAnswer('{"correct":"a"}'), null);
  assert.equal(decodeAnswer('{"options":"a","correct":"a"}'), null);
  assert.equal(decodeAnswer('{"options":[1,2],"correct":"a"}'), null);
  assert.equal(decodeAnswer('{"options":["a"],"correct":1}'), null);
});

test('toAnswerFlag accepts only the three documented flags', () => {
  assert.equal(toAnswerFlag('c'), 'c');
  assert.equal(toAnswerFlag('w'), 'w');
  assert.equal(toAnswerFlag('t'), 't');
  assert.equal(toAnswerFlag(null), null);
  assert.equal(toAnswerFlag(''), null);
  assert.equal(toAnswerFlag('x'), null);
  assert.equal(toAnswerFlag('C'), null);
});

test('pointsForLevel scales linearly with level (placeholder formula)', () => {
  assert.equal(pointsForLevel(1), 10);
  assert.equal(pointsForLevel(2), 20);
  assert.equal(pointsForLevel(5), 50);
});

test('key builders produce the registry shapes from redisTypes.md', () => {
  assert.equal(keys.domains(), 'domains');
  assert.equal(keys.qsets(), 'qsets');
  assert.equal(keys.adhoc(), 'adhoc');
  assert.equal(keys.adhocRefs(0), 'adhoc:0:refs');
  assert.equal(keys.questions(7), 'q:7');
  assert.equal(keys.answered('t2_user', 3, 12), 'p:t2_user:3:12');
  assert.equal(keys.user('t2_user'), 'u:t2_user');
  assert.equal(keys.completed('t2_user'), 'u:t2_user:c');
  assert.equal(keys.leaderboard(), 'lb');
  assert.equal(keys.submissions(), 'mod:subs');
  assert.equal(keys.submissionRecords(), 'mod:sub');
  assert.equal(keys.hiddenTargets(), 'mod:hidden');
  assert.equal(keys.authoredDomains(), 'a:domains');
  assert.equal(keys.authoredSets(), 'a:qsets');
  assert.equal(keys.authoredQuestions(7), 'a:q:7');
});
