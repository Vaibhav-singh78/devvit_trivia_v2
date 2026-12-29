import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDomainSubmission,
  formatQuestionSubmission,
  formatSetSubmission,
} from './ugc.ts';

test('formatQuestionSubmission attributes the author and spoils the answer', () => {
  const text = formatQuestionSubmission({
    username: 'alice',
    setTitle: 'Wars',
    question: 'Which year?',
    options: ['1914', '1939'],
    correct: '1939',
  });
  assert.equal(
    text,
    [
      '**New quiz question by u/alice**',
      '',
      'Set: *Wars*',
      '',
      'Which year?',
      '',
      'A. 1914',
      'B. 1939',
      '',
      'Correct answer: >!1939!<',
    ].join('\n')
  );
});

test('formatQuestionSubmission omits attribution and set when absent', () => {
  const text = formatQuestionSubmission({
    username: null,
    setTitle: null,
    question: 'Q?',
    options: ['A', 'B', 'C'],
    correct: 'B',
  });
  assert.equal(
    text,
    [
      '**New quiz question**',
      '',
      'Q?',
      '',
      'A. A',
      'B. B',
      'C. C',
      '',
      'Correct answer: >!B!<',
    ].join('\n')
  );
});

test('formatSetSubmission includes category and optional description', () => {
  const text = formatSetSubmission({
    username: 'bob',
    title: 'Space',
    desc: ' To the moon ',
    domainTitle: 'Science',
  });
  assert.equal(
    text,
    ['**New question set by u/bob**', '', '**Space**', 'Category: *Science*', ' To the moon '].join(
      '\n'
    )
  );
  assert.equal(
    formatSetSubmission({ username: null, title: 'X', desc: '', domainTitle: null }),
    ['**New question set**', '', '**X**'].join('\n')
  );
});

test('formatDomainSubmission includes parent and optional description', () => {
  const text = formatDomainSubmission({
    username: 'carol',
    title: 'Ancient',
    desc: 'Old stuff',
    parentTitle: 'History',
  });
  assert.equal(
    text,
    ['**New quiz category by u/carol**', '', '**Ancient**', 'Sub-category of *History*', 'Old stuff'].join(
      '\n'
    )
  );
  assert.equal(
    formatDomainSubmission({ username: '', title: 'Root', desc: '', parentTitle: null }),
    ['**New quiz category**', '', '**Root**'].join('\n')
  );
});
