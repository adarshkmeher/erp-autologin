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

  let box;
  function status(text, { error = false, retry = false, settings = false, connect = false } = {}) {
    if (!box) {
      box = document.createElement('div');
      box.style.cssText =
        'position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:320px;' +
        'padding:10px 12px;border-radius:8px;font:13px/1.4 system-ui,sans-serif;' +
        'color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.35)';
      document.body.appendChild(box);
    }
    box.style.background = error ? '#b3261e' : '#1b3a6b';
    box.textContent = `ERP Auto Login: ${text}`;
    const addButton = (label, onClick) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.style.cssText =
        'display:inline-block;margin:8px 8px 0 0;padding:3px 10px;border:0;' +
        'border-radius:4px;background:#fff;color:#111;cursor:pointer;font:inherit';
      button.addEventListener('click', onClick);
      box.appendChild(document.createElement('br'));
      box.appendChild(button);
    };
    if (retry) addButton('Try again', () => run(true));
    if (connect) addButton('Connect Gmail', connectGmail);
    if (settings) addButton('Open settings', () => chrome.runtime.sendMessage({ type: 'openOptions' }));
  }

  async function connectGmail() {
    try {
      status('Waiting for Google…');
      const address = await send({ type: 'connect' });
      status(`Gmail connected${address ? ` as ${address}` : ''}. Next login is automatic.`);
    } catch (err) {
      status(`Could not connect Gmail: ${err.message}`, { error: true, connect: true, settings: true });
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
        status('First time here. Log in by hand once. Your roll number, password and security answer are saved when ERP sends the OTP.');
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

      status('Fetching security question…');
      const question = await fetchQuestion(config.userId);
      const answer = answerFor(question, config.qa || []);

      setValue(byId('password'), config.password);
      if (answer === null) {
        // ERP has three questions. Each is learned the first time it appears.
        byId('answer').focus();
        status('New security question. Type its answer and press Get OTP. The answer is saved for next time.');
        return;
      }
      setValue(byId('answer'), answer);

      // Sign in to Gmail before an OTP is spent.
      status('Checking Gmail…');
      await send({ type: 'snapshot' });

      status('Requesting OTP…');
      const { since, known } = await requestOtp(minGapMs);

      status('Waiting for the OTP mail…');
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
      if (hasGmail) status('Details saved. Type this OTP by hand. Next login is automatic.');
      else status('Details saved. Type this OTP by hand, then connect Gmail so next login is automatic.', { connect: true });
    } catch (err) {
      status(`Could not save the details: ${err.message}`, { error: true, settings: true });
    }
  }

  document.addEventListener('click', learnFromManualClick, true);

  run(false);
})();
