import { choices, migrate, readPreferences } from './preferences.js';
import { browserVault } from './keystore.js';
import { VaultError } from './vault.js';
import { mergeLearned } from './learn.js';
import { newestOtp, otpKeys, readAccounts } from './otp.js';

const { local } = chrome.storage;
const vault = browserVault();
const ERP = 'https://erp.iitkgp.ac.in';
// One automatic OTP request per 2 minutes; ERP's own resend wait for "Try again".
const COOLDOWN_MS = 2 * 60 * 1000;
const RESEND_MS = 60 * 1000;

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
  // Checks the cooldown, then lists the OTP mails Gmail already holds, so only
  // a newer one is taken as this request's OTP. The message queue serializes
  // attempts from all tabs.
  async attempt({ manual }) {
    const { lastAttempt = 0 } = await local.get('lastAttempt');
    if (Date.now() - lastAttempt < (manual ? RESEND_MS : COOLDOWN_MS)) return { wait: true };
    const accounts = await mailAccounts();
    if (!accounts.length) return { noMail: true };
    const since = Date.now();
    await local.set({ lastAttempt: since });
    return { since, known: otpKeys(accounts) };
  },
  async checkOtp({ since, known }) {
    if (!Number.isFinite(since) || !Array.isArray(known)) throw new Error('Invalid request');
    const found = newestOtp(await mailAccounts(), since, known);
    if (!found) return null;
    // Remember the account, so it is read first next time.
    await vault.update(saved => saved.gmailUser === found.address ? null : { ...saved, gmailUser: found.address });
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
    return { accounts: (await mailAccounts()).length };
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
      await local.remove(['vault', 'lastAttempt']);
      break;
    case 'reset':
      await local.clear();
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
