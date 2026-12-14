import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOCK_SLACK_MS, ERP_SENDER, decodeEntities, erpOtp, extractOtp, feedUrl, knownBefore, newestOtp, otpKeys, parseFeed,
  readAccounts,
} from '../otp.js';

const entry = ({ id, title, summary = '', issued, from = ERP_SENDER }) => `
  <entry>
    <title>${title}</title>
    <summary>${summary}</summary>
    <link rel="alternate" href="https://mail.google.com/mail/u/0?account_id=x&amp;message_id=${id}&amp;view=conv" type="text/html" />
    <modified>${issued}</modified>
    <issued>${issued}</issued>
    <id>tag:gmail.google.com,2004:${id}</id>
    <author><name>sender</name><email>${from}</email></author>
  </entry>`;

const feed = (address, entries = []) => `<?xml version="1.0" encoding="UTF-8"?>
<feed version="0.3" xmlns="http://purl.org/atom/ns#">
  <title>Gmail - All Mail for ${address}</title>
  <tagline>New messages in your Gmail All Mail</tagline>
  <fullcount>${entries.length}</fullcount>
  <link rel="alternate" href="https://mail.google.com/mail/u/0" type="text/html" />
  <modified>2026-12-14T15:55:17Z</modified>
  ${entries.map(entry).join('')}
</feed>`;

const otpMail = (id, code, issued) => ({
  id, issued,
  title: `OTP for Sign In in ERP Portal of IIT Kharagpur is ${code}`,
  summary: `The OTP for Sign In in ERP Portal of IIT Kharagpur is ${code}`,
});

test('takes the number that follows the word OTP', () => {
  assert.equal(extractOtp('Dear 21EE10001, the OTP for sign in to ERP is 482913. Valid for 10 minutes.'), '482913');
  assert.equal(extractOtp('IIT Kharagpur 2026\nYour OTP: 0471'), '0471');
  assert.equal(extractOtp('Use 135790 to sign in'), '135790');
  assert.equal(extractOtp('Ref 1234567890 only'), null);
  assert.equal(extractOtp('Welcome to ERP'), null);
});

test('decodes XML entities in feed text', () => {
  assert.equal(decodeEntities('A &amp; B &lt;x&gt; &quot;q&quot; &#39;s&#x27; &unknown;'), 'A & B <x> "q" \'s\' &unknown;');
});

test('reads the account address and each entry of a Gmail feed', () => {
  const parsed = parseFeed(feed('Student@Gmail.com', [
    otpMail('1001', '417324', '2026-12-14T15:55:17Z'),
    { id: '1002', title: 'Fees &amp; dues', summary: 'Pay by Friday', issued: '2026-12-14T15:44:31Z', from: 'office@example.com' },
  ]));
  assert.equal(parsed.address, 'student@gmail.com');
  assert.deepEqual(parsed.entries.map(e => [e.id, e.from, e.issued]), [
    ['tag:gmail.google.com,2004:1001', ERP_SENDER, Date.parse('2026-12-14T15:55:17Z')],
    ['tag:gmail.google.com,2004:1002', 'office@example.com', Date.parse('2026-12-14T15:44:31Z')],
  ]);
  assert.equal(parsed.entries[1].title, 'Fees & dues');
  assert.equal(erpOtp(parsed.entries[0]), '417324');
  assert.equal(erpOtp(parsed.entries[1]), null);
  assert.equal(parseFeed('<html><body>Sign in</body></html>'), null);
});

test('only mail from ERP counts as an OTP mail', () => {
  const [mail] = parseFeed(feed('a@b.c', [{ ...otpMail('1', '123456', '2026-12-14T10:00:00Z'), from: 'spoof@example.com' }])).entries;
  assert.equal(erpOtp(mail), null);
});

function fakeGmail(slots, { redirectPast = true } = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push(url);
    assert.equal(init.credentials, 'include');
    const index = Number(url.match(/\/u\/(\d+)\//)[1]);
    const slot = slots[index];
    if (slot === 'throw') throw new TypeError('Failed to fetch');
    if (slot === 401) return { ok: false, status: 401, url, text: async () => '' };
    if (slot === undefined) {
      // Gmail sends a slot past the last account to u/0.
      if (!redirectPast) return { ok: false, status: 404, url, text: async () => '' };
      return { ok: true, url: feedUrl(0), redirected: true, text: async () => slots[0] };
    }
    return { ok: true, url, text: async () => slot };
  };
  return { fetch, calls };
}

test('scans the signed-in account slots and stops at the redirect past the last one', async () => {
  const gmail = fakeGmail([feed('one@gmail.com'), feed('two@kgpian.iitkgp.ac.in'), feed('three@gmail.com')]);
  const accounts = await readAccounts(gmail.fetch);
  assert.deepEqual(accounts.map(a => [a.index, a.address]),
    [[0, 'one@gmail.com'], [1, 'two@kgpian.iitkgp.ac.in'], [2, 'three@gmail.com']]);
  assert.equal(gmail.calls.length, 4);
});

test('a duplicate address, an error status or a blocked request ends the scan', async () => {
  assert.deepEqual((await readAccounts(fakeGmail([feed('a@x.y'), feed('a@x.y')]).fetch)).length, 1);
  assert.deepEqual(await readAccounts(fakeGmail([401]).fetch), []);
  assert.deepEqual(await readAccounts(fakeGmail(['throw']).fetch), []);
  assert.deepEqual((await readAccounts(fakeGmail([feed('a@x.y'), '<html></html>']).fetch)).length, 1);
  assert.equal((await readAccounts(fakeGmail([feed('a@x.y')], { redirectPast: false }).fetch)).length, 1);
});

test('the account that received the last OTP is read first', async () => {
  const gmail = fakeGmail([feed('one@gmail.com'), feed('two@gmail.com')]);
  const accounts = await readAccounts(gmail.fetch, 'Two@Gmail.com');
  assert.deepEqual(accounts.map(a => a.address), ['two@gmail.com', 'one@gmail.com']);
});

test('with several accounts, the new OTP is taken from whichever account received it', async () => {
  const before = '2026-12-14T15:00:00Z';
  const old = otpMail('500', '111111', before);
  const gmail = fakeGmail([
    feed('personal@gmail.com', [{ id: '9', title: 'Newsletter', issued: '2026-12-14T15:10:00Z', from: 'news@example.com' }]),
    feed('student@kgpian.iitkgp.ac.in', [old]),
  ]);
  const known = otpKeys(await readAccounts(gmail.fetch));
  assert.deepEqual(known, ['student@kgpian.iitkgp.ac.in tag:gmail.google.com,2004:500']);
  const since = Date.parse('2026-12-14T15:05:00Z');
  assert.equal(newestOtp(await readAccounts(gmail.fetch), since, known), null, 'an OTP mail seen before the request is not the new one');

  const fresh = fakeGmail([
    feed('personal@gmail.com'),
    feed('student@kgpian.iitkgp.ac.in', [otpMail('502', '654321', '2026-12-14T15:05:20Z'), otpMail('501', '222222', '2026-12-14T15:05:10Z'), old]),
  ]);
  assert.deepEqual(newestOtp(await readAccounts(fresh.fetch), since, known),
    {
      otp: '654321', issued: Date.parse('2026-12-14T15:05:20Z'), address: 'student@kgpian.iitkgp.ac.in',
      key: 'student@kgpian.iitkgp.ac.in tag:gmail.google.com,2004:502',
    });
});

test('a mail that arrives while Gmail is read after a manual Get OTP is still the new OTP', async () => {
  const click = Date.parse('2026-12-14T15:05:00.600Z');
  const accounts = await readAccounts(fakeGmail([feed('a@b.c', [
    otpMail('3', '333333', '2026-12-14T15:05:00Z'), otpMail('2', '222222', '2026-12-14T15:04:59Z'),
  ])]).fetch);
  const known = knownBefore(accounts, click);
  assert.deepEqual(known, ['a@b.c tag:gmail.google.com,2004:2'], 'Gmail gives whole seconds: the click’s second may be new');
  assert.equal(newestOtp(accounts, click, known)?.otp, '333333');
});

test('an unseen OTP mail from well before the request is ignored', async () => {
  const since = Date.parse('2026-12-14T15:05:00Z');
  const stale = new Date(since - CLOCK_SLACK_MS - 1000).toISOString();
  const skew = new Date(since - 60 * 1000).toISOString();
  const accounts = await readAccounts(fakeGmail([feed('a@b.c', [otpMail('1', '999999', stale)])]).fetch);
  assert.equal(newestOtp(accounts, since, []), null);
  const late = await readAccounts(fakeGmail([feed('a@b.c', [otpMail('2', '424242', skew)])]).fetch);
  assert.equal(newestOtp(late, since, [])?.otp, '424242', 'a clock a minute ahead still finds the mail');
});
