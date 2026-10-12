import { DEFAULT_CLIENT_ID, DEFAULT_QUERY } from './otp.js';

const byId = (id) => document.getElementById(id);
const TEXT_FIELDS = ['userId', 'password', 'clientId', 'gmailUser', 'gmailQuery'];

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

async function load() {
  const config = await chrome.storage.local.get(['enabled', 'qa', ...TEXT_FIELDS]);
  byId('enabled').checked = config.enabled !== false;
  TEXT_FIELDS.forEach((key) => { byId(key).value = config[key] || ''; });
  if (!config.gmailQuery) byId('gmailQuery').value = DEFAULT_QUERY;
  if (!config.clientId) byId('clientId').value = DEFAULT_CLIENT_ID;
  byId('qa').replaceChildren();
  const qa = config.qa?.length ? config.qa : [{ q: '', a: '' }, { q: '', a: '' }, { q: '', a: '' }];
  qa.forEach(addQaRow);
  byId('redirect').textContent = chrome.identity.getRedirectURL();
}

async function save() {
  const config = { enabled: byId('enabled').checked, qa: readQa() };
  TEXT_FIELDS.forEach((key) => {
    config[key] = key === 'password' ? byId(key).value : byId(key).value.trim();
  });
  await chrome.storage.local.set(config);
  say('Saved.');
}

async function ask(type) {
  const response = await chrome.runtime.sendMessage({ type });
  if (!response?.ok) throw new Error(response?.error || 'No response from the extension.');
  return response.result;
}

byId('addQa').addEventListener('click', () => addQaRow());
byId('save').addEventListener('click', save);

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
