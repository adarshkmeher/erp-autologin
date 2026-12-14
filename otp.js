// Reads ERP OTP mails from the Gmail accounts signed in to this browser, via
// Gmail's Atom feed at mail.google.com. The browser's own Gmail session
// authorizes the request: no Google API, no consent screen, no token.
// The feed lists the newest 20 unread mails of a label. "^all" is All Mail, so
// filters that skip the inbox do not hide the OTP.
// Only `fetch` is injected, so the logic runs under node for tests.

export const ERP_SENDER = 'erpkgp@adm.iitkgp.ac.in';
export const MAX_ACCOUNTS = 6;
export const feedUrl = (index) => `https://mail.google.com/mail/u/${index}/feed/atom/%5Eall`;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, name) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? match;
    const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

const tag = (xml, name) => {
  const match = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return match ? decodeEntities(match[1].replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1')).trim() : '';
};

// Service workers have no DOMParser. The feed is small and flat, so a few
// regular expressions read it. Returns null when the text is not a Gmail feed.
export function parseFeed(xml) {
  if (typeof xml !== 'string' || !/<feed[\s>]/.test(xml)) return null;
  const head = xml.split('<entry')[0];
  const address = (tag(head, 'title').match(/[^\s<>()"']+@[^\s<>()"']+/) || [''])[0].toLowerCase();
  const entries = [...xml.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/g)].map(([, body]) => ({
    id: tag(body, 'id'),
    title: tag(body, 'title'),
    summary: tag(body, 'summary'),
    issued: Date.parse(tag(body, 'issued')) || 0,
    from: tag(body.match(/<author>([\s\S]*?)<\/author>/)?.[1] || '', 'email').toLowerCase(),
  }));
  return { address, entries };
}

// Prefer a number that follows the word "OTP"; fall back to a lone 6-digit number.
export function extractOtp(text) {
  const afterWord = text.match(/\bOTP\b[^0-9]{0,120}?(\d{4,8})\b/i);
  if (afterWord) return afterWord[1];
  const sixDigits = text.match(/(?<!\d)(\d{6})(?!\d)/);
  return sixDigits ? sixDigits[1] : null;
}

export function erpOtp(entry) {
  if (entry.from !== ERP_SENDER || !/\bOTP\b/i.test(entry.title)) return null;
  return extractOtp(`${entry.title}\n${entry.summary}`);
}

// The account slots u/0, u/1, ... that hold a signed-in Gmail account. Gmail
// redirects a slot past the last account to u/0, and a signed-out browser to
// the sign-in page; either ends the scan. `preferred` (an address) is listed
// first, so the account that received the last OTP is read first.
export async function readAccounts(fetch, preferred = '') {
  const accounts = [];
  for (let index = 0; index < MAX_ACCOUNTS; index++) {
    let response;
    try {
      response = await fetch(feedUrl(index), { credentials: 'include', cache: 'no-store' });
    } catch {
      break;
    }
    const slot = Number(new URL(response.url || feedUrl(index)).pathname.match(/^\/mail\/u\/(\d+)\//)?.[1]);
    if (!response.ok || slot !== index) break;
    const feed = parseFeed(await response.text());
    if (!feed?.address) break;
    if (accounts.some((account) => account.address === feed.address)) break;
    accounts.push({ index, ...feed });
  }
  const wanted = preferred.toLowerCase();
  return accounts.sort((a, b) => (b.address === wanted) - (a.address === wanted));
}

const keyOf = (account, entry) => `${account.address} ${entry.id}`;

// "address id" for every ERP OTP mail now listed that Gmail received before
// `before` (ms), across all accounts.
export const otpKeys = (accounts, before = Infinity) => accounts.flatMap((account) =>
  account.entries.filter((entry) => erpOtp(entry) && entry.issued < before).map((entry) => keyOf(account, entry)));

// The OTP mails already in Gmail when an OTP is requested at `since` (ms).
// When the user selects Get OTP, ERP sends the mail while Gmail is read, so a
// mail received after the click is left out. Gmail gives whole seconds: one
// from the second before the click may be new too.
export const knownBefore = (accounts, since) => otpKeys(accounts, since - 1000);

// This computer's clock and Gmail's can disagree, so the time cut is loose and
// the list of already-known mails does the exact work.
export const CLOCK_SLACK_MS = 5 * 60 * 1000;

// The newest ERP OTP mail that is not in `known` and arrived around or after
// `since` (ms), with the account it arrived in and its key.
export function newestOtp(accounts, since, known) {
  const cutoff = since - CLOCK_SLACK_MS;
  let best = null;
  for (const account of accounts) {
    for (const entry of account.entries) {
      const otp = erpOtp(entry);
      const key = keyOf(account, entry);
      if (!otp || entry.issued < cutoff || known.includes(key)) continue;
      if (!best || entry.issued > best.issued) best = { otp, issued: entry.issued, address: account.address, key };
    }
  }
  return best;
}
