import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeLearned } from '../learn.js';

const empty = { userId: '', password: '', qa: [], gmailUser: '' };
const seen = { userId: '21EE10001', password: 'pw', question: 'Your first school?', answer: 'DPS' };

test('first manual login fills an empty vault', () => {
  assert.deepEqual(mergeLearned(empty, seen), {
    userId: '21EE10001', password: 'pw', gmailUser: '', qa: [{ q: 'Your first school?', a: 'DPS' }],
  });
});

test('a new question is added next to the known ones', () => {
  const once = mergeLearned(empty, seen);
  const twice = mergeLearned(once, { ...seen, question: 'Pet name?', answer: 'Tom' });
  assert.deepEqual(twice.qa.map((item) => item.q), ['Your first school?', 'Pet name?']);
});

test('the same question with new wording of spaces or case replaces its answer', () => {
  const once = mergeLearned(empty, seen);
  const again = mergeLearned(once, { ...seen, question: 'your  FIRST school', answer: 'KV' });
  assert.deepEqual(again.qa, [{ q: 'your  FIRST school', a: 'KV' }]);
});

test('a changed password replaces the old one', () => {
  const once = mergeLearned(empty, seen);
  assert.equal(mergeLearned(once, { ...seen, password: 'new' }).password, 'new');
});

test('another roll number drops the old account answers but keeps Gmail', () => {
  const once = { ...mergeLearned(empty, seen), gmailUser: 'me@example.com' };
  const other = mergeLearned(once, { ...seen, userId: '22CS30002', question: 'Pet name?', answer: 'Tom' });
  assert.deepEqual(other.qa, [{ q: 'Pet name?', a: 'Tom' }]);
  assert.equal(other.gmailUser, 'me@example.com');
});

test('roll number case does not count as another account', () => {
  const once = mergeLearned(empty, seen);
  const next = mergeLearned(once, { ...seen, userId: '21ee10001', question: 'Pet name?', answer: 'Tom' });
  assert.equal(next.qa.length, 2);
});

test('incomplete capture changes nothing', () => {
  for (const field of ['userId', 'password', 'question', 'answer']) {
    assert.equal(mergeLearned(empty, { ...seen, [field]: '' }), null, field);
  }
});
