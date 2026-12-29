import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_IMAGE_PATH,
  MAX_TIMEOUT,
  isAnswerRequest,
  isCreateDomainRequest,
  isCreateQuestionRequest,
  isCreateSetRequest,
  isModActionRequest,
  isValidImagePath,
  parseId,
} from './validation.ts';

test('parseId accepts safe digit strings and rejects malformed values', () => {
  assert.equal(parseId('12'), 12);
  assert.equal(parseId('0'), 0);
  assert.equal(parseId(undefined), null);
  assert.equal(parseId(''), null);
  assert.equal(parseId('-1'), null);
  assert.equal(parseId('1.5'), null);
  assert.equal(parseId(' 1'), null);
  assert.equal(parseId('abc'), null);
  assert.equal(parseId('9007199254740992'), null);
});

test('isAnswerRequest validates required fields and types', () => {
  const valid = { setId: 1, questionIndex: 0, choice: 'Paris', timed_out: false };
  assert.equal(isAnswerRequest(valid), true);
  assert.equal(isAnswerRequest({ ...valid, setId: 0 }), true);
  assert.equal(isAnswerRequest({ ...valid, setId: -1 }), false);
  assert.equal(isAnswerRequest({ ...valid, questionIndex: 1.5 }), false);
  assert.equal(isAnswerRequest({ ...valid, choice: 1 }), false);
  assert.equal(isAnswerRequest({ ...valid, timed_out: 'false' }), false);
  assert.equal(isAnswerRequest({ setId: 1, questionIndex: 0, choice: '' }), false);
  assert.equal(isAnswerRequest(null), false);
  assert.equal(isAnswerRequest([]), false);
  assert.equal(isAnswerRequest('answer'), false);
});

test('isModActionRequest requires a non-empty bounded id', () => {
  assert.equal(isModActionRequest({ id: 't1_abc123' }), true);
  assert.equal(isModActionRequest({ id: '' }), false);
  assert.equal(isModActionRequest({ id: '   ' }), false);
  assert.equal(isModActionRequest({ id: 'x'.repeat(41) }), false);
  assert.equal(isModActionRequest({ id: 42 }), false);
  assert.equal(isModActionRequest({}), false);
  assert.equal(isModActionRequest(null), false);
  assert.equal(isModActionRequest([]), false);
});

test('isCreateDomainRequest validates parent and text bounds', () => {
  const valid = { parent_id: 0, title: 'Space', desc: '', image_url: '' };
  assert.equal(isCreateDomainRequest(valid), true);
  assert.equal(isCreateDomainRequest({ ...valid, parent_id: 5 }), true);
  assert.equal(isCreateDomainRequest({ ...valid, parent_id: -1 }), false);
  assert.equal(isCreateDomainRequest({ ...valid, title: '   ' }), false);
  assert.equal(isCreateDomainRequest({ ...valid, title: 'x'.repeat(81) }), false);
  assert.equal(isCreateDomainRequest({ parent_id: 0, title: 'Space' }), false);
  assert.equal(isCreateDomainRequest({ ...valid, desc: 'x'.repeat(501) }), false);
  assert.equal(isCreateDomainRequest({ ...valid, image_url: 42 }), false);
  assert.equal(isCreateDomainRequest({ ...valid, desc: 'x'.repeat(500) }), true);
});

test('isCreateSetRequest validates domain id and title', () => {
  const valid = { domain_id: 1, title: 'Wars', desc: '', image_url: '' };
  assert.equal(isCreateSetRequest(valid), true);
  assert.equal(isCreateSetRequest({ ...valid, domain_id: 0 }), false);
  assert.equal(isCreateSetRequest({ ...valid, domain_id: 2.5 }), false);
  assert.equal(isCreateSetRequest({ ...valid, title: '' }), false);
  assert.equal(isCreateSetRequest({ ...valid, image_url: 'x'.repeat(501) }), false);
  assert.equal(isCreateSetRequest(null), false);
});

test('isCreateQuestionRequest validates options, answer, and ranges', () => {
  const valid = {
    setId: 1,
    question: 'Capital of France?',
    options: ['Paris', 'Lyon'],
    correct: 'Paris',
    timeOut: 10,
    level: 1,
    image_url: '',
  };
  assert.equal(isCreateQuestionRequest(valid), true);
  assert.equal(isCreateQuestionRequest({ ...valid, setId: 0 }), false);
  assert.equal(isCreateQuestionRequest({ ...valid, question: '   ' }), false);
  assert.equal(isCreateQuestionRequest({ ...valid, options: ['Paris'] }), false);
  assert.equal(
    isCreateQuestionRequest({ ...valid, options: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] }),
    false
  );
  assert.equal(isCreateQuestionRequest({ ...valid, options: ['Paris', 'Paris'] }), false);
  assert.equal(
    isCreateQuestionRequest({ ...valid, options: ['Paris', ' '] }),
    false
  );
  assert.equal(
    isCreateQuestionRequest({ ...valid, options: ['Paris', 'x'.repeat(201)] }),
    false
  );
  assert.equal(
    isCreateQuestionRequest({ ...valid, options: ['Paris', 'x'.repeat(200)] }),
    true
  );
  assert.equal(isCreateQuestionRequest({ ...valid, correct: 'Lyon' }), true);
  assert.equal(isCreateQuestionRequest({ ...valid, correct: 'Marseille' }), false);
  assert.equal(isCreateQuestionRequest({ ...valid, timeOut: 0 }), true);
  assert.equal(isCreateQuestionRequest({ ...valid, timeOut: MAX_TIMEOUT + 1 }), false);
  assert.equal(isCreateQuestionRequest({ ...valid, timeOut: -1 }), false);
  assert.equal(isCreateQuestionRequest({ ...valid, level: 0 }), false);
  assert.equal(isCreateQuestionRequest({ ...valid, level: 11 }), false);
  assert.equal(isCreateQuestionRequest({ ...valid, image_url: 'x'.repeat(501) }), false);
  assert.equal(isCreateQuestionRequest({ ...valid, options: 'Paris,Lyon' }), false);
  assert.equal(isCreateQuestionRequest(null), false);
});

test('isValidImagePath accepts only bucket-relative raster image paths', () => {
  assert.equal(isValidImagePath('questions/foo.png'), true);
  assert.equal(isValidImagePath('a/b/c.webp'), true);
  assert.equal(isValidImagePath('foo.JPG'), true);
  assert.equal(isValidImagePath('deep/img_v2-1.jpeg'), true);
  assert.equal(isValidImagePath(''), false);
  assert.equal(isValidImagePath('   '), false);
  assert.equal(isValidImagePath('/abs/foo.png'), false);
  assert.equal(isValidImagePath('questions/foo.png/'), false);
  assert.equal(isValidImagePath('../foo.png'), false);
  assert.equal(isValidImagePath('questions/../foo.png'), false);
  assert.equal(isValidImagePath('./foo.png'), false);
  assert.equal(isValidImagePath('https://example.com/foo.png'), false);
  assert.equal(isValidImagePath('questions/foo.svg'), false);
  assert.equal(isValidImagePath('.png'), false);
  assert.equal(isValidImagePath('questions/foo bar.png'), false);
  assert.equal(isValidImagePath('x'.repeat(MAX_IMAGE_PATH + 1)), false);
  assert.equal(isValidImagePath(null), false);
  assert.equal(isValidImagePath(undefined), false);
});
