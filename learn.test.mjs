import test from 'node:test';
import assert from 'node:assert/strict';
import { applyQaEdits, mergeLearned } from './learn.js';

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

test('editing one answer keeps a question learned after the form loaded', () => {
  const shown = [{ q: 'School?', a: 'DPS' }];
  const current = [...shown, { q: 'Pet?', a: 'Tom' }];
  const edited = [{ q: 'School?', a: 'KV' }];
  assert.deepEqual(applyQaEdits(current, shown, edited), [{ q: 'Pet?', a: 'Tom' }, { q: 'School?', a: 'KV' }]);
});

test('a question removed in the form is removed, others stay', () => {
  const shown = [{ q: 'School?', a: 'DPS' }, { q: 'City?', a: 'Puri' }];
  const current = [...shown, { q: 'Pet?', a: 'Tom' }];
  const edited = [{ q: 'City?', a: 'Puri' }];
  assert.deepEqual(applyQaEdits(current, shown, edited), [{ q: 'City?', a: 'Puri' }, { q: 'Pet?', a: 'Tom' }]);
});

test('a question added in the form is added', () => {
  const shown = [];
  const edited = [{ q: 'Pet?', a: 'Tom' }];
  assert.deepEqual(applyQaEdits([], shown, edited), edited);
});
