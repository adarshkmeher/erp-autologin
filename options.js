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
  const remove = Object.assign(document.createElement('button'), { type: 'button', textContent: '×', title: 'Remove question' });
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

// The hero and the two setup steps, drawn from what is saved.
function render(secrets, enabled) {
  const learned = secrets.qa.filter((item) => item.q && item.a);
  const erpDone = Boolean(secrets.userId && secrets.password && learned.length);
  const gmailDone = Boolean(secrets.gmailUser);
  const doneCount = Number(erpDone) + Number(gmailDone);
  const ready = doneCount === 2;

  const erp = byId('stepErp');
  erp.classList.toggle('done', erpDone);
  erp.classList.toggle('active', !erpDone);
  byId('erpState').textContent = erpDone
    ? `Saved for ${secrets.userId}. ${learned.length} of ${ERP_QUESTIONS} security answers saved`
      + (learned.length < ERP_QUESTIONS ? ', the rest are saved when ERP asks them.' : '.')
    : 'Log in by hand as usual. Your details are saved when ERP sends the OTP.';
  byId('dots').hidden = !erpDone;
  [...byId('dots').children].forEach((dot, i) => dot.classList.toggle('on', i < learned.length));

  const gmail = byId('stepGmail');
  gmail.classList.toggle('done', gmailDone);
  gmail.classList.toggle('active', erpDone && !gmailDone);
  byId('gmailState').textContent = gmailDone
    ? `Connected as ${secrets.gmailUser}.`
    : 'So the OTP is read for you. Read-only, ERP mail only.';
  byId('switchAccount').hidden = !gmailDone;

  const hero = byId('hero');
  hero.classList.toggle('ready', ready && enabled);
  byId('ring').style.setProperty('--p', String(doneCount * 50));
  byId('ringText').textContent = ready && enabled ? '✓' : `${doneCount}/2`;
  if (!enabled) {
    byId('heroTitle').textContent = 'Paused';
    byId('heroText').textContent = 'Turn the switch on to log in automatically.';
  } else if (ready) {
    byId('heroTitle').textContent = 'You’re all set';
    byId('heroText').textContent = 'Open ERP and you are signed in automatically.';
  } else {
    byId('heroTitle').textContent = doneCount ? 'One step left' : 'Two quick steps';
    byId('heroText').textContent = 'Then ERP logs you in by itself.';
  }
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
  ['save', 'connect', 'switchAccount', 'test'].forEach((id) => { byId(id).disabled = !ok; });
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
  render(secrets, config.enabled !== false);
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
// The storage listener below redraws the hero.
byId('enabled').addEventListener('change', () => chrome.storage.local.set({ enabled: byId('enabled').checked }));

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

async function connectGmail() {
  try {
    say('Waiting for Google…');
    await ask('connect');
    await load();
    say('');
  } catch (err) {
    say(`Could not connect Gmail: ${err.message}`);
  }
}
byId('connect').addEventListener('click', connectGmail);
byId('switchAccount').addEventListener('click', connectGmail);

byId('test').addEventListener('click', async () => {
  try {
    say('Searching Gmail…');
    const found = await ask('latestOtp');
    say(found
      ? `Found OTP ${found.otp}\nFrom: ${found.from}\nSubject: ${found.subject}\nReceived: ${new Date(found.received).toLocaleString()}`
      : 'The search matched no mail containing an OTP. Check the Gmail search above.');
  } catch (err) {
    say(`Gmail search failed: ${err.message}`);
  }
});

// The login page saves details while this page is open: show them at once.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && ('vault' in changes || 'enabled' in changes)) load();
});

load();
