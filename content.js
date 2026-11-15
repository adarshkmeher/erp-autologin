// Runs on the ERP login page. Mirrors what a person does by hand:
// roll number -> wait for the security question -> password + answer ->
// "Get OTP" -> read the OTP from Gmail -> "Log In".
// It also learns: when the user presses "Get OTP" by hand and ERP sends an
// OTP, the roll number, password, question and answer on the form are saved.

(() => {
  const COOLDOWN_MS = 2 * 60 * 1000; // one automatic attempt per 2 minutes
  const RESEND_MS = 60 * 1000; // ERP's own "Resend OTP" wait, applied to "Try again"
  const OTP_WAIT_MS = 90 * 1000;
  const OTP_POLL_MS = 3000;

  const byId = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  async function waitFor(check, timeoutMs, intervalMs = 150) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const value = check();
      if (value) return value;
      await sleep(intervalMs);
    }
    return null;
  }

  function setValue(input, value) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function send(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else if (!response?.ok) reject(new Error(response?.error || 'No response from extension.'));
        else resolve(response.result);
      });
    });
  }

  // ---- status box -------------------------------------------------------

  // A small card in a shadow root, so the ERP page styles cannot reach it.
  let card;
  const CARD_CSS = `
    :host { all: initial; }
    .card { position: fixed; right: 20px; bottom: 20px; z-index: 2147483647; width: 320px; max-width: calc(100vw - 40px);
      box-sizing: border-box; padding: 14px 16px 14px 14px; border-radius: 14px; background: #fff; color: #141821;
      font: 13.5px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; display: flex; gap: 12px;
      box-shadow: 0 12px 32px rgba(16, 24, 40, .18), 0 2px 6px rgba(16, 24, 40, .08); border: 1px solid #e3e7ef;
      animation: in .25s ease-out; }
    .card[hidden] { display: none; }
    @keyframes in { from { opacity: 0; transform: translateY(8px); } }
    .icon { flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center;
      font-weight: 700; font-size: 15px; color: #fff; background: linear-gradient(135deg, #3758f9, #7b4dff); }
    .busy .icon { background: none; border: 3px solid #e3e7ef; border-top-color: #3758f9; box-sizing: border-box; animation: spin .8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .ok .icon { background: #12a150; }
    .error .icon { background: #d92d20; }
    .body { flex: 1; min-width: 0; }
    .title { font-weight: 700; font-size: 12px; letter-spacing: .03em; text-transform: uppercase; color: #667085; }
    .text { margin-top: 2px; overflow-wrap: anywhere; }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
    .actions:empty { display: none; }
    button { font: inherit; font-weight: 600; font-size: 13px; border-radius: 8px; padding: 6px 12px; cursor: pointer; border: 1px solid #e3e7ef; background: #fff; color: #141821; }
    button.main { border: 0; color: #fff; background: linear-gradient(135deg, #3758f9, #7b4dff); }
    .close { position: absolute; top: 6px; right: 8px; border: 0; padding: 2px 6px; background: none; color: #98a2b3; font-size: 16px; }
    @media (prefers-color-scheme: dark) {
      .card { background: #171b24; color: #eceff5; border-color: #262c39; }
      .title { color: #98a2b3; }
      button { background: #171b24; color: #eceff5; border-color: #262c39; }
      .busy .icon { border-color: #262c39; border-top-color: #7c93ff; }
    }`;

  // The card shows a spinner while text ends in "…", else an info, ok or error icon.
  function status(text, { error = false, ok = false, retry = false, settings = false, connect = false } = {}) {
    if (!card) {
      const host = document.createElement('div');
      const root = host.attachShadow({ mode: 'closed' });
      root.innerHTML = `<style>${CARD_CSS}</style><div class="card" role="status">`
        + '<div class="icon"></div><div class="body"><div class="title">ERP Auto Login</div>'
        + '<div class="text"></div><div class="actions"></div></div>'
        + '<button class="close" type="button" title="Hide">×</button></div>';
      card = root.querySelector('.card');
      card.querySelector('.close').addEventListener('click', () => { card.hidden = true; });
      document.body.appendChild(host);
    }
    const kind = error ? 'error' : ok ? 'ok' : text.endsWith('…') ? 'busy' : 'info';
    card.className = `card ${kind}`;
    card.hidden = false;
    card.querySelector('.icon').textContent = { error: '!', ok: '✓', info: 'i', busy: '' }[kind];
    card.querySelector('.text').textContent = text;
    const actions = card.querySelector('.actions');
    actions.replaceChildren();
    const addButton = (label, onClick, main = false) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      if (main) button.className = 'main';
      button.addEventListener('click', onClick);
      actions.appendChild(button);
    };
    if (connect) addButton('Sign in with Google', connectGmail, true);
    if (retry) addButton('Try again', () => run(true), !connect);
    if (settings) addButton('Settings', () => chrome.runtime.sendMessage({ type: 'openOptions' }));
  }

  async function connectGmail() {
    try {
      status('Waiting for Google…');
      const address = await send({ type: 'connect' });
      status(`All set${address ? `, ${address} connected` : ''}. Next time ERP signs you in by itself.`, { ok: true });
    } catch (err) {
      status(`Google sign-in failed: ${err.message}`, { error: true, connect: true, settings: true });
    }
  }

  class Stop extends Error {
    constructor(message, options) {
      super(message);
      this.options = options;
    }
  }

  // ---- steps ------------------------------------------------------------

  async function fetchQuestion(userId) {
    const label = byId('question');
    const before = label.textContent;
    const input = byId('user_id');
    setValue(input, userId);
    // Blank the label so a repeat of the same question still counts as loaded.
    label.textContent = '';
    // The page loads the security question from its blur handler.
    input.dispatchEvent(new FocusEvent('blur'));
    const loaded = await waitFor(() => !byId('answer').readOnly && label.textContent.trim(), 10000);
    if (!loaded) {
      label.textContent = before;
      throw new Stop('ERP did not return a security question. Check the roll number.', { settings: true });
    }
    return label.textContent.trim();
  }

  // The saved answer, or null when this question has none yet.
  function answerFor(question, qa) {
    const wanted = normalize(question);
    const saved = qa
      .map((item) => ({ have: normalize(item.q || ''), a: item.a }))
      .filter((item) => item.a && item.have);
    const match =
      saved.find((item) => item.have === wanted) ||
      saved.find((item) => item.have.includes(wanted) || wanted.includes(item.have));
    return match ? match.a : null;
  }

  // The cooldown check, the timestamp and the click all happen under one lock,
  // so two tabs cannot both request an OTP. Resolves to null when on cooldown.
  function clickGetOtp(minGapMs) {
    return navigator.locks.request('erp-auto-login-attempt', async () => {
      const { lastAttempt = 0 } = await chrome.storage.local.get('lastAttempt');
      if (Date.now() - lastAttempt < minGapMs) return null;
      // Mails already in the inbox can never be the new OTP.
      const known = await send({ type: 'snapshot' });
      const since = Date.now();
      await chrome.storage.local.set({ lastAttempt: since });
      byId('getotp').click();
      return { since, known };
    });
  }

  async function requestOtp(minGapMs) {
    const otpInput = byId('email_otp1');
    // Clear what an earlier request on this page left behind, so the outcome
    // read below belongs to this request.
    document.querySelector('.swal2-confirm')?.click();
    otpInput.readOnly = true;
    const request = await clickGetOtp(minGapMs);
    if (!request) {
      throw new Stop('Paused, because an OTP was requested moments ago.', { retry: true });
    }
    const outcome = await waitFor(() => {
      if (!otpInput.readOnly) return 'sent';
      if (document.querySelector('.swal2-popup.swal2-icon-error')) return 'error';
      return null;
    }, 20000);
    if (outcome === 'sent') return request;
    const detail = document.querySelector('.swal2-html-container')?.textContent.trim();
    throw new Stop(
      `${detail || 'ERP did not send an OTP.'} Correct the password or answer on this page and press Get OTP. The new details are saved when ERP accepts them.`,
      { settings: true, retry: true },
    );
  }

  async function waitForOtp(since, known) {
    const deadline = Date.now() + OTP_WAIT_MS;
    while (Date.now() < deadline) {
      const found = await send({ type: 'checkOtp', since, known });
      if (found) return found.otp;
      await sleep(OTP_POLL_MS);
    }
    throw new Stop('No OTP mail arrived in time. Type the OTP by hand, or try again.', { retry: true });
  }

  let running = false;
  async function run(manual) {
    if (running) return;
    running = true;
    try {
      const config = await chrome.storage.local.get(['enabled', 'lastAttempt']);
      if (config.enabled === false) return;
      Object.assign(config, await send({ type: 'credentials' }));
      if (!config.userId || !config.password) {
        status('Welcome! Log in by hand this once. Your details are saved as soon as ERP sends the OTP.');
        return;
      }
      const minGapMs = manual ? RESEND_MS : COOLDOWN_MS;
      if (Date.now() - (config.lastAttempt || 0) < minGapMs) {
        throw new Stop(
          manual
            ? 'Wait a minute between OTP requests, then try again.'
            : 'Paused, because an attempt ran less than 2 minutes ago.',
          { retry: true },
        );
      }
      if (!byId('loginForm') || !byId('user_id') || !byId('getotp')) {
        throw new Stop('The login page looks different from what this extension expects.');
      }

      status('Getting your security question…');
      const question = await fetchQuestion(config.userId);
      const answer = answerFor(question, config.qa || []);

      setValue(byId('password'), config.password);
      if (answer === null) {
        // ERP has three questions. Each is learned the first time it appears.
        byId('answer').focus();
        status('New security question. Type the answer and press Get OTP. It is saved for next time.');
        return;
      }
      setValue(byId('answer'), answer);

      // Sign in to Gmail before an OTP is spent.
      status('Checking Gmail…');
      await send({ type: 'snapshot' });

      status('Requesting OTP…');
      const { since, known } = await requestOtp(minGapMs);

      status('Reading the OTP from Gmail…');
      const otp = await waitForOtp(since, known);

      setValue(byId('email_otp1'), otp);
      document.querySelector('.swal2-confirm')?.click();
      status('Signing in…');
      byId('loginFormSubmitButton').click();
    } catch (err) {
      if (err instanceof Stop) status(err.message, { error: true, ...err.options });
      else status(err.message || String(err), { error: true, retry: true, settings: true });
    } finally {
      running = false;
    }
  }

  // ---- learning from a manual "Get OTP" ---------------------------------

  // Each manual click gets a number. Only the latest click may save, so a
  // rejected earlier attempt cannot overwrite a corrected retry.
  let learnSeq = 0;

  async function learnFromManualClick(event) {
    // Programmatic clicks (this script's own) are not trusted events.
    if (!event.isTrusted || running || !event.target.closest?.('#getotp')) return;
    const otpInput = byId('email_otp1');
    if (!otpInput) return;
    const seen = {
      userId: byId('user_id')?.value.trim(),
      password: byId('password')?.value,
      question: byId('question')?.textContent.trim(),
      answer: byId('answer')?.value,
    };
    if (!seen.userId || !seen.password || !seen.question || !seen.answer) return;
    // Lock the OTP box before anything yields, so the unlock seen below is
    // ERP's answer to this click. ERP unlocks it only after it accepts the
    // password and answer.
    const mine = ++learnSeq;
    document.querySelector('.swal2-confirm')?.click();
    otpInput.readOnly = true;
    const outcome = await waitFor(() => {
      if (mine !== learnSeq) return 'superseded';
      if (!otpInput.readOnly) return 'sent';
      if (document.querySelector('.swal2-popup.swal2-icon-error')) return 'rejected';
      return null;
    }, 20000);
    if (outcome !== 'sent' || mine !== learnSeq) return;
    try {
      const { enabled } = await chrome.storage.local.get('enabled');
      if (enabled === false) return;
      await send({ type: 'learn', seen });
      const { hasGmail } = await send({ type: 'credentials' });
      if (hasGmail) status('Saved. Type this OTP yourself; from next time it is automatic.', { ok: true });
      else status('Saved. Type this OTP yourself, then sign in with Google to finish setup.', { ok: true, connect: true });
    } catch (err) {
      status(`Could not save the details: ${err.message}`, { error: true, settings: true });
    }
  }

  document.addEventListener('click', learnFromManualClick, true);

  run(false);
})();
