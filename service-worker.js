import { choices, migrate, readPreferences } from './preferences.js';
import { browserVault } from './keystore.js';
import { VaultError } from './vault.js';
import { mergeLearned } from './learn.js';
import { knownBefore, newestOtp, otpKeys, readAccounts } from './otp.js';

const { local } = chrome.storage;
const vault = browserVault();
const ERP = 'https://erp.iitkgp.ac.in';

let ready;
function initialize() {
  ready ??= migrate(chrome.storage).catch(() => {
    ready = undefined;
    throw new Error('Cleanup incomplete');
  });
  return ready;
}

const start = () => { initialize().catch(() => {}); };
chrome.runtime.onInstalled.addListener(start);
chrome.runtime.onStartup.addListener(start);

chrome.tabs.onRemoved.addListener(tabId => {
  chrome.storage.session.remove('pending' + tabId).catch(() => {});
});

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab?.id;
}

async function inspect(tabId, prefs) {
  if (!Number.isInteger(tabId)) return null;
  try {
    return await chrome.tabs.sendMessage(tabId, { type: 'inspect', prefs }, { frameId: 0 });
  } catch {
    // An unrelated site or a tab opened before the extension was installed.
    return null;
  }
}

async function secrets() {
  try {
    return await vault.read();
  } catch {
    // A vault that cannot be decrypted counts as empty: the next manual
    // sign-in saves the details again.
    return { userId: '', password: '', qa: [], gmailUser: '' };
  }
}

const isSaved = ({ userId, password }) => Boolean(userId && password);

async function account() {
  const saved = await secrets();
  return {
    saved: isSaved(saved),
    userId: saved.userId,
    answers: saved.qa.filter(item => item?.q && item?.a).length,
    gmail: saved.gmailUser,
  };
}

// Gmail accounts signed in to this browser, the one that received the last
// ERP OTP first.
async function mailAccounts(gmailUser) {
  return readAccounts(fetch, gmailUser ?? (await secrets()).gmailUser);
}

// Which signed-in account receives ERP's OTP mail: the one an OTP was last
// read from, else one with an unread ERP OTP mail. Empty when not yet known.
async function mailStatus() {
  const { gmailUser } = await secrets();
  const accounts = await mailAccounts(gmailUser);
  const known = accounts.find(item => item.address === gmailUser)
    || accounts.find(item => otpKeys([item]).length);
  return { accounts: accounts.length, address: known?.address || '' };
}

const content = {
  async tips() {
    const { enabled } = await readPreferences(local);
    return { enabled, saved: isSaved(await secrets()) };
  },
  async credentials() {
    const { enabled } = await readPreferences(local);
    if (!enabled) return null;
    const { userId, password, qa } = await secrets();
    return { userId, password, qa };
  },
  // Lists the OTP mails Gmail already held when an OTP was requested at `at`
  // (ms, this minute), so only a newer one is taken as that request's OTP.
  async attempt({ at }) {
    const now = Date.now();
    const since = Number.isFinite(at) ? Math.min(now, Math.max(at, now - 60 * 1000)) : now;
    const accounts = await mailAccounts();
    if (!accounts.length) return { noMail: true };
    return { since, known: knownBefore(accounts, since) };
  },
  async checkOtp({ since, known }) {
    if (!Number.isFinite(since) || !Array.isArray(known)) throw new Error('Invalid request');
    // OTP mails entered before, kept in memory until the browser closes, so
    // one is never entered twice.
    const { used = [] } = await chrome.storage.session.get('used');
    const found = newestOtp(await mailAccounts(), since, [...known, ...used]);
    if (!found) return null;
    await chrome.storage.session.set({ used: [found.key, ...used].slice(0, 20) });
    // Remember the account, so it is read first next time. A vault that can't
    // be decrypted doesn't stop this sign-in.
    try {
      await vault.update(saved => saved.gmailUser === found.address ? null : { ...saved, gmailUser: found.address });
    } catch (error) {
      if (!(error instanceof VaultError)) throw error;
    }
    return { otp: found.otp };
  },
  // Details from a manual sign-in that ERP accepted (it sent an OTP).
  async learn({ seen }) {
    const { enabled } = await readPreferences(local);
    if (!enabled) return null;
    try {
      await vault.update(saved => mergeLearned(saved, seen));
    } catch (error) {
      // Details sealed with a lost key can't be read: start again from these.
      if (!(error instanceof VaultError)) throw error;
      const fresh = mergeLearned({ userId: '', password: '', qa: [], gmailUser: '' }, seen);
      if (fresh) await vault.write(fresh);
    }
    return {};
  },
  // Whether the extension's last OTP request or entry in this tab hasn't yet
  // reached the dashboard. A boolean `value` sets it first.
  async pending({ value }, sender) {
    const key = 'pending' + sender.tab.id;
    if (value === true) await chrome.storage.session.set({ [key]: true });
    else if (value === false) await chrome.storage.session.remove(key);
    else if (value !== undefined) throw new Error('Invalid request');
    return Boolean((await chrome.storage.session.get(key))[key]);
  },
  async review(message, sender) {
    if (sender.tab.id !== await activeTab()) throw new Error('Inactive tab');
    await chrome.action.openPopup();
    return {};
  },
};

async function popupRequest(message) {
  const tabId = await activeTab();
  switch (message.type) {
    case 'settings':
      await local.set(choices(message));
      break;
    case 'forget':
      await local.remove('vault');
      break;
    case 'reset':
      await Promise.all([local.clear(), chrome.storage.session.clear()]);
      break;
    case 'mail':
      return mailStatus();
    case 'snapshot':
      break;
    default:
      throw new Error('Unknown request');
  }
  const prefs = await readPreferences(local);
  const details = await account();
  const page = await inspect(tabId, { enabled: prefs.enabled, saved: details.saved });
  return { prefs, tabId, page, account: details };
}

async function handle(message, sender) {
  await initialize();
  if (sender.tab) {
    // Content scripts run only on ERP pages. Answer the top frame there only.
    if (sender.frameId !== 0 || sender.origin !== ERP) throw new Error('Unexpected frame');
    if (!Object.hasOwn(content, message.type)) throw new Error('Unknown request');
    return content[message.type](message, sender);
  }
  if (sender.url === chrome.runtime.getURL('popup.html')) return popupRequest(message);
  throw new Error('Unknown sender');
}

// Serialize changes from different tabs and windows. Respond with fixed errors
// only, never forward exceptions to a page.
let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message?.type === 'pageChanged') return false;
  const result = queue.then(() => handle(message, sender));
  queue = result.then(() => {}, () => {});
  result.then(data => reply({ ok: true, data }), () => reply({ ok: false }));
  return true;
});

// Unpacked replacements can start a worker before the install event arrives.
start();
