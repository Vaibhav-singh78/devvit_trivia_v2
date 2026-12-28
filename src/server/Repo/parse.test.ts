import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  toAdhocSet,
  toDomain,
  toQuestion,
  toQuestionSet,
  toUserStats,
} from './parse.ts';

test('toUserStats parses flat counters and aggregates per-domain fields', () => {
  const stats = toUserStats({
    lifetime_score: '120',
    games_played: '2',
    correct: '3',
    wrong: '1',
    current_streak: '2',
    best_streak: '5',
    'd:2:score': '20',
    'd:2:correct': '1',
    'd:1:score': '100',
    'd:1:correct': '2',
    'd:1:wrong': '1',
  });

  assert.deepEqual(stats, {
    lifetime_score: 120,
    games_played: 2,
    correct: 3,
    wrong: 1,
    current_streak: 2,
    best_streak: 5,
    by_domain: [
      { domain_id: 1, score: 100, correct: 2, wrong: 1 },
      { domain_id: 2, score: 20, correct: 1, wrong: 0 },
    ],
  });
});

test('toUserStats ignores malformed domain fields and defaults missing values to 0', () => {
  const stats = toUserStats({
    lifetime_score: 'not-a-number',
    'd:abc:score': '10',
    'd:0:score': '10',
    'd:3:unknown': '10',
    'd:4:score': 'nope',
  });

  assert.equal(stats.lifetime_score, 0);
  assert.equal(stats.games_played, 0);
  assert.deepEqual(stats.by_domain, [
    { domain_id: 4, score: 0, correct: 0, wrong: 0 },
  ]);
});

test('toUserStats returns an empty by_domain list when no domain fields exist', () => {
  const stats = toUserStats({ correct: '1' });
  assert.deepEqual(stats.by_domain, []);
  assert.equal(stats.correct, 1);
});

test('toQuestion parses valid rows and rejects malformed ones', () => {
  const valid = toQuestion(
    JSON.stringify({
      question: 'Q?',
      answer: '{"options":["A","B"],"correct":"A"}',
      imageURL: '',
      timeOut: 30,
      set_index: 0,
      level: 2,
    })
  );
  assert.deepEqual(valid, {
    question: 'Q?',
    answer: '{"options":["A","B"],"correct":"A"}',
    imageURL: '',
    timeOut: 30,
    set_index: 0,
    level: 2,
  });

  assert.equal(toQuestion('not json'), null);
  assert.equal(
    toQuestion(JSON.stringify({ question: 'Q?', answer: '{}', imageURL: '', timeOut: '30' })),
    null
  );
});

test('toQuestionSet, toAdhocSet and toDomain validate shapes', () => {
  assert.deepEqual(
    toQuestionSet(
      JSON.stringify({
        set_id: 1,
        domain_id: 2,
        no_of_question: 5,
        title: 'Set',
        image_url: '',
        desc: 'Desc',
      })
    ),
    {
      set_id: 1,
      domain_id: 2,
      no_of_question: 5,
      title: 'Set',
      image_url: '',
      desc: 'Desc',
    }
  );
  assert.equal(toQuestionSet(JSON.stringify({ set_id: 1 })), null);

  assert.deepEqual(
    toAdhocSet(
      JSON.stringify({ set_id: 0, title: 'Daily Mix', desc: 'Desc', image_url: '' })
    ),
    { set_id: 0, title: 'Daily Mix', desc: 'Desc', image_url: '' }
  );
  assert.equal(toAdhocSet('[]'), null);

  assert.deepEqual(
    toDomain(
      JSON.stringify({ id: 1, parent_id: 0, image_url: '', title: 'History', desc: 'D' })
    ),
    { id: 1, parent_id: 0, image_url: '', title: 'History', desc: 'D' }
  );
  assert.equal(toDomain(JSON.stringify({ id: 1, parent_id: '0' })), null);
});
