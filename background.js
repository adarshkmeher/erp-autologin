import { DEFAULT_CLIENT_ID, DEFAULT_QUERY, extractOtp, messageHeader, messageText } from './otp.js';
import { browserVault } from './keystore.js';
import { mergeLearned } from './learn.js';

const vault = browserVault();

const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.runtime.openOptionsPage();
  // Move plain-text data left by version 1.0.0 into the encrypted vault.
  if (reason === 'update') vault.read().catch(() => {});
});

// chooseAccount: show Google's account picker instead of the saved address.
async function authorize(interactive, chooseAccount = false) {
  const saved = await chrome.storage.local.get('clientId');
  const clientId = saved.clientId || DEFAULT_CLIENT_ID;
  // The address is only a login hint, so a vault that cannot be read is not fatal.
  const { gmailUser } = await vault.read().catch(() => ({}));

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', clientId.trim());
  url.searchParams.set('response_type', 'token');
  url.searchParams.set('redirect_uri', chrome.identity.getRedirectURL());
  url.searchParams.set('scope', SCOPE);
  if (gmailUser && !chooseAccount) url.searchParams.set('login_hint', gmailUser.trim());
  if (!interactive) url.searchParams.set('prompt', 'none');
  else if (chooseAccount) url.searchParams.set('prompt', 'select_account');

  const details = { url: url.toString(), interactive };
  if (!interactive) {
    details.abortOnLoadForNonInteractive = false;
    details.timeoutMsForNonInteractive = 10000;
  }
  const redirect = await chrome.identity.launchWebAuthFlow(details);
  const params = new URLSearchParams(new URL(redirect).hash.slice(1));
  const value = params.get('access_token');
  if (!value) throw new Error(params.get('error') || 'Google did not return an access token.');

  const exp = Date.now() + Number(params.get('expires_in') || 3600) * 1000;
  await chrome.storage.session.set({ token: { value, exp } });
  return value;
}

// Cached token, else a silent renewal, else (if allowed) the Google consent window.
async function getToken(allowInteractive) {
  const { token } = await chrome.storage.session.get('token');
  if (token && token.exp > Date.now() + 60000) return token.value;
  try {
    return await authorize(false);
  } catch (err) {
    if (!allowInteractive) throw err;
    return authorize(true);
  }
}

async function gmailGet(path, allowInteractive, retried = false) {
  const token = await getToken(allowInteractive);
  const res = await fetch(`${GMAIL}/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401 && !retried) {
    await chrome.storage.session.remove('token');
    return gmailGet(path, allowInteractive, true);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(`Gmail API ${res.status}: ${body.error?.message || res.statusText}`);
  }
  return res.json();
}

// This computer's clock and Gmail's can disagree, so the time cut is loose and
// the list of already-known mails does the exact work.
const CLOCK_SLACK_MS = 5 * 60 * 1000;

async function matchingIds(extraQuery, allowInteractive) {
  const { gmailQuery } = await chrome.storage.local.get('gmailQuery');
  const q = `${(gmailQuery || DEFAULT_QUERY).trim()} ${extraQuery}`.trim();
  const list = await gmailGet(`messages?maxResults=20&q=${encodeURIComponent(q)}`, allowInteractive);
  return (list.messages || []).map((m) => m.id);
}

// Newest matching mail that is not in `known` and was received around or after
// `since` (ms). `since` 0 means any time.
async function findOtp(since, known, allowInteractive) {
  const cutoff = since ? since - CLOCK_SLACK_MS : 0;
  const ids = await matchingIds(cutoff ? `after:${Math.floor(cutoff / 1000)}` : '', allowInteractive);
  const found = [];
  for (const id of ids) {
    if (known.includes(id)) continue;
    const message = await gmailGet(`messages/${id}?format=full`, allowInteractive);
    const received = Number(message.internalDate);
    if (received < cutoff) continue;
    const otp = extractOtp(messageText(message));
    if (otp) {
      found.push({
        otp,
        received,
        from: messageHeader(message, 'From'),
        subject: messageHeader(message, 'Subject'),
      });
    }
  }
  found.sort((a, b) => b.received - a.received);
  return found[0] || null;
}

const handlers = {
  // Called by the login page: the mails that exist before the OTP is requested
  // (may open the Google consent window), then polling for the new one.
  snapshot: () => matchingIds('newer_than:1d', true),
  checkOtp: ({ since, known }) => findOtp(since, Array.isArray(known) ? known : [], false),
  // Called from the settings page.
  // Also used by the login page's "Connect Gmail" button. Saves the address
  // Google signed in with, so the user never types it.
  connect: async () => {
    await chrome.storage.session.remove('token');
    await authorize(true, true);
    const { emailAddress } = await gmailGet('profile', false);
    await vault.update((secrets) => ({ ...secrets, gmailUser: emailAddress || '' }));
    return emailAddress;
  },
  latestOtp: () => findOtp(0, [], true),
  // Called by the login page: content scripts cannot reach the vault key.
  credentials: async () => {
    const { userId, password, qa, gmailUser } = await vault.read();
    return { userId, password, qa, hasGmail: Boolean(gmailUser) };
  },
  // Called by the login page after a manual login step that ERP accepted.
  learn: ({ seen }) => vault.update((secrets) => mergeLearned(secrets, seen)),
  openOptions: async () => chrome.runtime.openOptionsPage(),
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handler = handlers[message?.type];
  if (!handler || sender.id !== chrome.runtime.id) return false;
  handler(message).then(
    (result) => sendResponse({ ok: true, result }),
    (err) => sendResponse({ ok: false, error: err.message || String(err) }),
  );
  return true;
});
