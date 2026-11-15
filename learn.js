// Merges details captured from a manual ERP login into the saved secrets.
// No chrome.* here so it runs under node for tests.

export const normalizeQuestion = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const clean = (s) => (typeof s === 'string' ? s.trim() : '');

// secrets: { userId, password, qa: [{ q, a }], gmailUser }
// seen: { userId, password, question, answer } read from the login form after
// ERP accepted them (it sent an OTP). Returns the new secrets, or null when
// `seen` is incomplete.
export function mergeLearned(secrets, seen) {
  const userId = clean(seen?.userId);
  const question = clean(seen?.question);
  const password = typeof seen?.password === 'string' ? seen.password : '';
  const answer = typeof seen?.answer === 'string' ? seen.answer : '';
  if (!userId || !password || !question || !answer) return null;

  // A different roll number is a different account: its answers do not apply.
  const sameAccount = !secrets.userId || secrets.userId.toLowerCase() === userId.toLowerCase();
  const wanted = normalizeQuestion(question);
  const qa = (sameAccount ? secrets.qa : []).filter((item) => normalizeQuestion(item.q) !== wanted);
  qa.push({ q: question, a: answer });
  return { ...secrets, userId, password, qa };
}

// Applies the user's edits in the settings form to the questions saved now.
// shown: the list the form loaded. edited: the list in the form at Save.
// current: the saved list at Save, which may hold questions learned on the
// login page since the form loaded. Only questions the user removed or changed
// are touched, so those learned ones survive.
export function applyQaEdits(current, shown, edited) {
  const key = (item) => normalizeQuestion(item.q);
  const editedByKey = new Map(edited.map((item) => [key(item), item]));
  const shownByKey = new Map(shown.map((item) => [key(item), item]));
  const removed = new Set(shown.map(key).filter((k) => !editedByKey.has(k)));
  const changed = edited.filter((item) => {
    const before = shownByKey.get(key(item));
    return !before || before.q !== item.q || before.a !== item.a;
  });
  const changedKeys = new Set(changed.map(key));
  return [
    ...current.filter((item) => !removed.has(key(item)) && !changedKeys.has(key(item))),
    ...changed,
  ];
}
