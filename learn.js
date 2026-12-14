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
