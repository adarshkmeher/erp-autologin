import { DEFAULT_CLIENT_ID, DEFAULT_QUERY } from './otp.js';
import { browserVault } from './keystore.js';

const byId = (id) => document.getElementById(id);
const vault = browserVault();
// Personal data goes to the encrypted vault; the rest stays in plain storage.
const SECRET_TEXT = ['userId', 'password', 'gmailUser'];
const PLAIN_TEXT = ['clientId', 'gmailQuery'];

function say(text) {
  byId('message').textContent = text;
}

function addQaRow(item = { q: '', a: '' }) {
  const row = document.createElement('div');
  row.className = 'row';
  const q = Object.assign(document.createElement('input'), {
    type: 'text', placeholder: 'Question', value: item.q, autocomplete: 'off',
  });
  const a = Object.assign(document.createElement('input'), {
    type: 'password', placeholder: 'Answer', value: item.a, autocomplete: 'off',
  });
  const remove = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Remove' });
  remove.addEventListener('click', () => row.remove());
  row.append(q, a, remove);
  byId('qa').appendChild(row);
}

function readQa() {
  return [...byId('qa').children]
    .map((row) => {
      const [q, a] = row.querySelectorAll('input');
      return { q: q.value.trim(), a: a.value };
    })
    .filter((item) => item.q);
}

// When the vault cannot be read, the form shows blanks. Saving them would wipe
// details that may still be recoverable, so writes stay blocked until a load
// succeeds or the user clears the saved details on purpose.
let loaded = false;

function setLoaded(ok) {
  loaded = ok;
  ['save', 'connect', 'test'].forEach((id) => { byId(id).disabled = !ok; });
  byId('reset').hidden = ok;
}

async function load() {
  const config = await chrome.storage.local.get(['enabled', ...PLAIN_TEXT]);
  let secrets = { userId: '', password: '', qa: [], gmailUser: '' };
  let ok = true;
  try {
    secrets = await vault.read();
  } catch (err) {
    ok = false;
    say(`${err.message}\nReload this page to try again, or press "Clear saved ERP details" to start over.`);
  }
  byId('enabled').checked = config.enabled !== false;
  PLAIN_TEXT.forEach((key) => { byId(key).value = config[key] || ''; });
  SECRET_TEXT.forEach((key) => { byId(key).value = secrets[key] || ''; });
  if (!config.gmailQuery) byId('gmailQuery').value = DEFAULT_QUERY;
  if (!config.clientId) byId('clientId').value = DEFAULT_CLIENT_ID;
  byId('qa').replaceChildren();
  const qa = secrets.qa.length ? secrets.qa : [{ q: '', a: '' }, { q: '', a: '' }, { q: '', a: '' }];
  qa.forEach(addQaRow);
  byId('redirect').textContent = chrome.identity.getRedirectURL();
  setLoaded(ok);
}

async function save() {
  if (!loaded) throw new Error('The saved ERP details are not loaded, so saving now could erase them.');
  const config = { enabled: byId('enabled').checked };
  PLAIN_TEXT.forEach((key) => { config[key] = byId(key).value.trim(); });
  await chrome.storage.local.set(config);
  await vault.write({
    userId: byId('userId').value.trim(),
    password: byId('password').value,
    qa: readQa(),
    gmailUser: byId('gmailUser').value.trim(),
  });
  say('Saved.');
}

async function ask(type) {
  const response = await chrome.runtime.sendMessage({ type });
  if (!response?.ok) throw new Error(response?.error || 'No response from the extension.');
  return response.result;
}

byId('addQa').addEventListener('click', () => addQaRow());
byId('save').addEventListener('click', () => save().catch((err) => say(`Could not save: ${err.message}`)));

byId('reset').addEventListener('click', async () => {
  try {
    await vault.write({ userId: '', password: '', qa: [], gmailUser: '' });
    await load();
    say('Saved ERP details cleared. Enter them again and press Save.');
  } catch (err) {
    say(`Could not clear: ${err.message}`);
  }
});

byId('connect').addEventListener('click', async () => {
  try {
    await save();
    say('Waiting for Google…');
    await ask('connect');
    say('Gmail connected.');
  } catch (err) {
    say(`Could not connect: ${err.message}`);
  }
});

byId('test').addEventListener('click', async () => {
  try {
    await save();
    say('Searching Gmail…');
    const found = await ask('latestOtp');
    say(found
      ? `Found OTP ${found.otp}\nFrom: ${found.from}\nSubject: ${found.subject}\nReceived: ${new Date(found.received).toLocaleString()}`
      : 'The search matched no mail containing an OTP. Adjust the Gmail search above.');
  } catch (err) {
    say(`Gmail search failed: ${err.message}`);
  }
});

load();
