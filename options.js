import { DEFAULT_CLIENT_ID, DEFAULT_QUERY } from './otp.js';
import { browserVault } from './keystore.js';
import { applyQaEdits } from './learn.js';

const byId = (id) => document.getElementById(id);
const vault = browserVault();
const PLAIN_TEXT = ['clientId', 'gmailQuery'];
const ERP_QUESTIONS = 3;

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
  remove.addEventListener('click', () => { row.remove(); dirty = true; });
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

// The two setup steps, drawn from what is saved.
function renderSteps(secrets) {
  const learned = secrets.qa.filter((item) => item.q && item.a);
  const erpDone = Boolean(secrets.userId && secrets.password && learned.length);
  byId('stepErp').classList.toggle('done', erpDone);
  const list = byId('questions');
  if (erpDone) {
    const missing = ERP_QUESTIONS - learned.length;
    byId('erpState').textContent = `Saved for ${secrets.userId}. ${learned.length} of ${ERP_QUESTIONS} security answers known.`
      + (missing > 0 ? ' The others are saved the first time ERP asks them: type the answer once and press Get OTP.' : '');
    list.replaceChildren(...learned.map((item) => Object.assign(document.createElement('li'), { textContent: item.q })));
    list.hidden = false;
  } else {
    byId('erpState').textContent = 'Open the ERP login page and log in as usual. When ERP sends the OTP, your roll number, password and security answer are saved here.';
    list.hidden = true;
  }
  byId('openErp').classList.toggle('primary', !erpDone);

  const gmailDone = Boolean(secrets.gmailUser);
  byId('stepGmail').classList.toggle('done', gmailDone);
  byId('gmailState').textContent = gmailDone
    ? `Connected as ${secrets.gmailUser}.`
    : 'The extension reads only the ERP OTP mail, with read-only access.';
  byId('connect').textContent = gmailDone ? 'Use another Gmail account' : 'Connect Gmail';
  byId('connect').classList.toggle('primary', !gmailDone);
}

// When the vault cannot be read, the form shows blanks. Saving them would wipe
// details that may still be recoverable, so writes stay blocked until a load
// succeeds or the user clears the saved details on purpose.
let loaded = false;
// Unsaved edits in the manual form. A vault change from the login page then
// refreshes the steps but leaves the form alone.
let dirty = false;
// The ERP details as last shown in the form. Save writes only the ones the
// user changed, so details learned on the login page meanwhile survive.
let shown = { userId: '', password: '', qa: [] };

function setLoaded(ok) {
  loaded = ok;
  ['save', 'connect', 'test'].forEach((id) => { byId(id).disabled = !ok; });
}

async function load() {
  const config = await chrome.storage.local.get(['enabled', ...PLAIN_TEXT]);
  let secrets = { userId: '', password: '', qa: [], gmailUser: '' };
  let ok = true;
  try {
    secrets = await vault.read();
  } catch (err) {
    ok = false;
    byId('manual').open = true;
    say(`${err.message}\nReload this page to try again, or press "Clear saved ERP details" to start over.`);
  }
  byId('enabled').checked = config.enabled !== false;
  renderSteps(secrets);
  if (!dirty) {
    PLAIN_TEXT.forEach((key) => { byId(key).value = config[key] || ''; });
    if (!config.gmailQuery) byId('gmailQuery').value = DEFAULT_QUERY;
    if (!config.clientId) byId('clientId').value = DEFAULT_CLIENT_ID;
    byId('userId').value = secrets.userId;
    byId('password').value = secrets.password;
    byId('qa').replaceChildren();
    const qa = secrets.qa.length ? secrets.qa : [{ q: '', a: '' }];
    qa.forEach(addQaRow);
    shown = { userId: secrets.userId, password: secrets.password, qa: readQa() };
  }
  byId('redirect').textContent = chrome.identity.getRedirectURL();
  setLoaded(ok);
}

async function save() {
  if (!loaded) throw new Error('The saved ERP details are not loaded, so saving now could erase them.');
  const config = {};
  PLAIN_TEXT.forEach((key) => { config[key] = byId(key).value.trim(); });
  await chrome.storage.local.set(config);
  const edited = {
    userId: byId('userId').value.trim(),
    password: byId('password').value,
    qa: readQa(),
  };
  const changed = Object.fromEntries(['userId', 'password']
    .filter((key) => edited[key] !== shown[key]).map((key) => [key, edited[key]]));
  const qaChanged = JSON.stringify(edited.qa) !== JSON.stringify(shown.qa);
  if (Object.keys(changed).length || qaChanged) {
    await vault.update((secrets) => ({
      ...secrets,
      ...changed,
      qa: qaChanged ? applyQaEdits(secrets.qa, shown.qa, edited.qa) : secrets.qa,
    }));
  }
  dirty = false;
  await load();
  say('Saved.');
}

async function ask(type) {
  const response = await chrome.runtime.sendMessage({ type });
  if (!response?.ok) throw new Error(response?.error || 'No response from the extension.');
  return response.result;
}

byId('manual').addEventListener('input', () => { dirty = true; });
byId('addQa').addEventListener('click', () => addQaRow());
byId('save').addEventListener('click', () => save().catch((err) => say(`Could not save: ${err.message}`)));
byId('enabled').addEventListener('change', async () => {
  await chrome.storage.local.set({ enabled: byId('enabled').checked });
  say(byId('enabled').checked ? 'Automatic login is on.' : 'Automatic login is off.');
});

let resetArmed = false;
byId('reset').addEventListener('click', async () => {
  // Two clicks, so one stray click cannot wipe the saved details.
  if (!resetArmed) {
    resetArmed = true;
    byId('reset').textContent = 'Click again to clear';
    setTimeout(() => { resetArmed = false; byId('reset').textContent = 'Clear saved ERP details'; }, 4000);
    return;
  }
  resetArmed = false;
  byId('reset').textContent = 'Clear saved ERP details';
  try {
    // Keep the Gmail address when it can still be read: it is not an ERP detail.
    const { gmailUser = '' } = await vault.read().catch(() => ({}));
    await vault.write({ userId: '', password: '', qa: [], gmailUser });
    dirty = false;
    await load();
    say('Saved ERP details cleared. Log in to ERP by hand once to save them again.');
  } catch (err) {
    say(`Could not clear: ${err.message}`);
  }
});

byId('connect').addEventListener('click', async () => {
  try {
    say('Waiting for Google…');
    const address = await ask('connect');
    await load();
    say(`Gmail connected${address ? ` as ${address}` : ''}.`);
  } catch (err) {
    say(`Could not connect: ${err.message}`);
  }
});

byId('test').addEventListener('click', async () => {
  try {
    say('Searching Gmail…');
    const found = await ask('latestOtp');
    say(found
      ? `Found OTP ${found.otp}\nFrom: ${found.from}\nSubject: ${found.subject}\nReceived: ${new Date(found.received).toLocaleString()}`
      : 'The search matched no mail containing an OTP. Adjust the Gmail search under "Edit details by hand".');
  } catch (err) {
    say(`Gmail search failed: ${err.message}`);
  }
});

// The login page saves details while this page is open: show them at once.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && ('vault' in changes || 'enabled' in changes)) load();
});

load();
