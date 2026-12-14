import { GMAIL, HOME } from './preferences.js';

const main = document.getElementById('main');
const nav = document.getElementById('navigation');
const privacy = document.getElementById('privacy');
let snapshot;
let mail;
let view = 'home';
let busy = false;
let sequence = 0;

const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const escape = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const button = (action, text, style = 'primary') =>
  `<button type="button" class="${style}" data-action="${action}">${text}</button>`;
const link = (action, text) => button(action, text, 'link');
const portal = `
  <div class="portal compact">
    <span class="badge">${icon('campus')}</span>
    <div><h2>IIT Kharagpur</h2><span class="domain">erp.iitkgp.ac.in</span></div>
  </div>`;
const open = button('open', `Open ERP ${icon('arrow')}`);
const options = prefs => `
  <label>Sign in automatically<input name="enabled" type="checkbox" role="switch" ${prefs.enabled ? 'checked' : ''}></label>
  <label>Open in a new tab<input name="newTab" type="checkbox" role="switch" ${prefs.newTab ? 'checked' : ''}></label>`;
const info = (name, title, text) => `
  <div class="badge emblem ${['clock', 'lock', 'alert'].includes(name) ? 'warning' : ''}">${icon(name)}</div>
  <h1>${title}</h1><p>${text}</p>`;

// Where the OTP is read from: filled in after the popup opens, as reading
// Gmail takes a moment.
function mailRow() {
  if (!mail) return '<dd>Checking Gmail…</dd>';
  if (mail.address) return `<dd>${escape(mail.address)}</dd>`;
  if (mail.accounts) return '<dd>Found with your next OTP</dd>';
  return `<dd>${button('gmail', 'Sign in to Gmail', 'inline')}</dd>`;
}

function details(account) {
  const answers = Math.min(account.answers, 3);
  return `
    <dl class="details">
      <div><dt>Roll number</dt><dd>${escape(account.userId)}</dd></div>
      <div><dt>Security answers</dt><dd>${answers} of 3 saved</dd></div>
      <div><dt>OTP mail</dt>${mailRow()}</div>
    </dl>`;
}

function home({ prefs, page, account }) {
  const auto = account.saved && prefs.enabled;
  switch (page) {
    case 'login':
      if (auto) {
        return info('campus', 'Signing in', 'ERP Auto Login fills in your details and reads the OTP from Gmail. Follow its progress on the page.')
          + button('close', 'Continue on ERP');
      }
      if (account.saved) {
        return info('campus', 'Automatic sign-in is off', 'Turn it on in Settings, or sign in on ERP by hand.')
          + button('close', 'Continue on ERP');
      }
      return info('campus', 'Sign in once by hand',
        'Enter your roll number, password and security answer on ERP, then select Get OTP. When ERP accepts them, they’re saved, encrypted, and the OTP is read from Gmail.')
        + button('close', 'Continue on ERP');
    case 'verification':
      return info('lock', 'Verification required', prefs.enabled
        ? 'ERP Auto Login is reading the OTP from Gmail. If it doesn’t arrive, enter it in ERP’s OTP field.'
        : 'Enter the one-time password in ERP’s own OTP field.')
        + button('otp', 'Go to OTP field');
    case 'expired':
      return info('clock', 'Session expired', 'ERP ended this session. Open the sign-in page to continue.')
        + button('login', 'Go to sign-in');
    case 'dashboard':
      return info('check', 'Signed in', 'Your IIT Kharagpur dashboard is open.') + button('close', 'View dashboard');
    case 'unknown':
      return info('alert', 'Can’t verify this page', 'No verified dashboard found. Finish signing in on ERP or reopen your portal.')
        + open + link('close', 'Stay on this page');
    default:
      if (!account.saved) {
        return '<h1>Set up automatic sign-in</h1><p>Sign in on ERP once by hand. When ERP sends the OTP, your details are saved, encrypted, on this device.</p>'
          + portal + open + link('check', 'Check current tab');
      }
      return `
        <div class="portal">
          <div class="line"><span class="badge">${icon('campus')}</span><span class="status${prefs.enabled ? '' : ' off'}">${icon(prefs.enabled ? 'check' : 'clock')}${prefs.enabled ? 'Automatic' : 'Paused'}</span></div>
          <h1>IIT Kharagpur</h1>
          <span class="domain">erp.iitkgp.ac.in</span>
        </div>` + details(account) + open;
  }
}

function screen() {
  const { prefs, account } = snapshot || {};
  switch (view) {
    case 'settings':
      return '<h1>Settings</h1>' + (account.saved ? portal : '')
        + options(prefs) + button('settings', 'Save settings') + link('check', 'Check current tab')
        + (account.saved ? button('askForget', 'Remove saved details', 'link danger') : '')
        + button('askReset', 'Reset everything', 'link danger');
    case 'askForget':
    case 'askReset': {
      const reset = view === 'askReset';
      const title = reset ? 'Reset everything' : 'Remove saved details';
      return `<h1>${title}?</h1><p>${reset
        ? 'Remove your saved details and restore default settings.'
        : 'Forget your roll number, password, security answers and OTP mail account. Your settings stay.'} This won’t sign you out of ERP or Gmail.</p>`
        + button(reset ? 'reset' : 'forget', title, 'primary danger') + button('cancel', 'Cancel', 'secondary');
    }
    case 'unsupported':
      return info('alert', 'Unsupported portal', 'Only IIT Kharagpur ERP is supported. If you’re already there, reload the tab and check site access.')
        + portal + open + link('back', 'Back');
    case 'privacy':
      return '<h1>Privacy &amp; permissions</h1><p>Your roll number, password and security answers stay on this device, encrypted with a key the browser keeps for this extension.</p>'
        + '<p>To read the OTP, it opens the Gmail feed of the accounts signed in to this browser and takes the code from ERP’s mail. Other mail is read in memory only, never stored or sent.</p>'
        + '<p>No Google sign-in prompt, cookies or analytics. To remove everything, open Settings and select Reset everything.</p>'
        + button('back', 'Got it');
    case 'error':
      return info('alert', 'Couldn’t load settings', 'Close any older extension pages and retry.')
        + button('retry', 'Retry');
    case 'navigationError':
      return info('alert', 'Couldn’t open the page', 'Check your connection and try again.')
        + button('retry', 'Back');
    default:
      return home(snapshot);
  }
}

// Only static copy, validated switches, counts and escaped saved text enter
// these templates. Page text, URLs and errors are never interpolated.
function render(next = 'home', notice = '') {
  view = next;
  nav.hidden = view === 'error';
  nav.setAttribute('aria-label', view === 'home' ? 'Settings' : 'Back');
  nav.title = nav.getAttribute('aria-label');
  nav.innerHTML = icon(view === 'home' ? 'gear' : 'back');
  privacy.parentElement.hidden = view === 'privacy' || view === 'error';
  main.innerHTML = screen();
  if (notice) {
    const status = document.createElement('p');
    status.className = 'notice';
    status.textContent = notice;
    main.prepend(status);
  }
}

async function request(type, extra = {}) {
  const result = await chrome.runtime.sendMessage({ type, ...extra });
  if (!result?.ok) throw new Error();
  return result.data;
}

async function checkMail() {
  if (!snapshot?.account.saved) return;
  try {
    mail = await request('mail');
  } catch {
    mail = { accounts: 0, address: '' };
  }
  if (view === 'home' && !busy) render('home', main.querySelector('.notice')?.textContent);
}

async function load(check = false, notice = '') {
  const id = ++sequence;
  try {
    const result = await request('snapshot');
    if (id !== sequence) return;
    snapshot = result;
    render(check && !result.page ? 'unsupported' : 'home', notice);
  } catch {
    if (id === sequence) render('error');
  }
}

async function persist(action) {
  const data = action === 'settings' ? {
    enabled: main.querySelector('[name=enabled]').checked,
    newTab: main.querySelector('[name=newTab]').checked,
  } : {};
  snapshot = await request(action, data);
  if (action !== 'settings') mail = undefined;
  const notices = { settings: 'Settings saved.', forget: 'Saved details removed.', reset: 'Everything reset.' };
  render('home', notices[action]);
}

async function activate(action) {
  switch (action) {
    case 'open':
    case 'login':
      if (action === 'open' && snapshot.prefs.newTab) await chrome.tabs.create({ url: HOME });
      else await chrome.tabs.update(snapshot.tabId, { url: HOME });
      return window.close();
    case 'gmail':
      await chrome.tabs.create({ url: GMAIL });
      return window.close();
    case 'close':
      return window.close();
    case 'otp': {
      const focused = await chrome.tabs.sendMessage(snapshot.tabId, { type: 'focusOtp' }, { frameId: 0 })
        .catch(() => false);
      if (focused) return window.close();
      return load(false, 'Close any ERP notice and select the OTP field.');
    }
    case 'settings':
    case 'forget':
    case 'reset':
      return persist(action);
    case 'askForget':
    case 'askReset':
    case 'privacy':
      return render(action);
    case 'cancel':
      return render('settings');
    case 'navigate':
      if (view === 'home') return render('settings');
      if (view.startsWith('ask')) return render('settings');
      return load();
    default:
      return load(action === 'check');
  }
}

document.addEventListener('click', async event => {
  const target = event.target.closest('button');
  if (!target || busy || !snapshot && view !== 'error') return;
  const action = target === nav ? 'navigate' : target === privacy ? 'privacy' : target.dataset.action;
  busy = true;
  sequence++;
  try {
    await activate(action);
  } catch {
    render(['open', 'login', 'gmail'].includes(action) ? 'navigationError' : 'error');
  } finally {
    busy = false;
  }
  if (!mail && snapshot?.account.saved && view === 'home') checkMail();
});

// While open, follow an OTP field unlock, logout or top-frame navigation.
function changed(tabId) {
  if (tabId === snapshot?.tabId && view === 'home' && !busy) load();
}
chrome.tabs.onUpdated.addListener((tabId, change) => { if (change.status) changed(tabId); });
chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id === chrome.runtime.id && message.type === 'pageChanged') changed(sender.tab?.id);
});
load().then(checkMail);
