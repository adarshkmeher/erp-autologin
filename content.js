// Top frame of known ERP pages only. On the sign-in page it does what a person
// does by hand: roll number, wait for the security question, password and
// answer, Get OTP, read the OTP from Gmail, Log In. When the user selects Get
// OTP by hand and ERP sends an OTP, it saves the roll number, password,
// question and answer on the form (encrypted, by the service worker), then
// reads that OTP from Gmail and signs in. Elsewhere it reports the page state
// to the popup.
(() => {
  if (window !== window.top || location.origin !== 'https://erp.iitkgp.ac.in') return;
  const loginPath = '/SSOAdministration/login.htm';
  const expiredPath = '/SSOAdministration/logoutmsg.htm';
  const homePaths = ['/IIT_ERP3/home.htm', '/IIT_ERP3/'];
  if (![loginPath, expiredPath, ...homePaths].includes(location.pathname)) return;

  const GMAIL = 'https://mail.google.com/mail/u/0/';
  const OTP_WAIT_MS = 90 * 1000;
  const OTP_POLL_MS = 3000;
  const byId = id => document.getElementById(id);
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const normalize = text => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  function visible(element) {
    return Boolean(element && !element.closest('[hidden], [inert], [aria-hidden="true"]')
      && element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
      && [...element.getClientRects()].some(rect => rect.width > 0 && rect.height > 0));
  }

  function otpField() {
    const field = document.querySelector('#loginForm input#email_otp1');
    return visible(field) && !field.readOnly && !field.matches(':disabled') ? field : null;
  }

  function dashboardVisible() {
    // The student guide shows both account and navigation controls after
    // sign-in. A redirect, an OTP request or a bare shell is insufficient.
    let logout = false;
    let navigation = false;
    for (const control of document.querySelectorAll('a, button, [role="button"], [role="menuitem"]')) {
      if (control.matches(':disabled, [aria-disabled="true"]')) continue;
      const label = (control.getAttribute('aria-label') || control.textContent.trim()
        || control.getAttribute('title') || '').trim();
      if (/^log\s*out$/i.test(label) && visible(control)) logout = true;
      if (/^(home|academic|switch login)$/i.test(label) && visible(control)) navigation = true;
      if (logout && navigation) return true;
    }
    return false;
  }

  function detect() {
    const path = location.pathname;
    if (path === expiredPath) return 'expired';
    if (path !== loginPath && !homePaths.includes(path)) return 'unknown';
    // Expiry can leave the previous menu in the DOM under a dialog.
    for (const notice of document.querySelectorAll('dialog[open], [role="alert"], [role="alertdialog"], [role="dialog"], .swal2-popup')) {
      if (visible(notice) && /\bsession (?:has (?:been )?|is )?(?:expired|invalidated|timed out)\b/i.test(notice.textContent)) {
        return 'expired';
      }
    }
    if (otpField()) return 'verification';
    const form = byId('loginForm');
    if (form) {
      return visible(form.querySelector('#user_id')) && visible(form.querySelector('#password'))
        ? 'login' : 'unknown';
    }
    if (path === loginPath || document.querySelector('input[type="password"]')) return 'unknown';
    return dashboardVisible() ? 'dashboard' : 'unknown';
  }

  async function send(message) {
    const result = await chrome.runtime.sendMessage(message);
    if (!result?.ok) throw new Error('No response from ERP Auto Login.');
    return result.data;
  }

  function focusOtp() {
    if (detect() !== 'verification') return false;
    const field = otpField();
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: 'center' });
    return document.activeElement === field;
  }

  async function review(note) {
    try {
      await send({ type: 'review' });
    } catch {
      note.textContent = 'Select ERP Auto Login from the browser’s extensions menu.';
    }
  }

  const openGmail = () => window.open(GMAIL, '_blank', 'noopener');
  const tryAgain = () => run(true);

  // ---- card ---------------------------------------------------------------

  const tips = {
    login: {
      title: 'Sign in once by hand',
      text: 'Enter your roll number, password and security answer, then select Get OTP. When ERP accepts them, they’re saved, encrypted, and the OTP is read from Gmail.',
    },
    verification: {
      title: 'Verification required', text: 'Enter your one-time password in ERP’s OTP field.',
      actions: [['Go to OTP', note => { if (!focusOtp()) note.textContent = 'Close any ERP notice, then select the OTP field.'; }]],
    },
    expired: {
      title: 'Session expired', text: 'Open ERP Auto Login to sign in again.',
      actions: [['Open extension', review]],
    },
  };
  let prefs;
  let state;
  let dismissed;
  let message;
  let card;
  let shown;
  let generation = 0;

  // Progress of a sign-in or a save. kind: busy, ok, error or info.
  function show(title, text, kind = 'busy', actions = []) {
    message = { title, text, kind, actions };
    render();
  }

  function current() {
    if (!prefs?.enabled) return null;
    if (message && (state === 'login' || state === 'verification')) return message;
    // A saved account signs in by itself and reports through `message`.
    if (state === 'login' && prefs.saved) return null;
    return state !== dismissed ? tips[state] || null : null;
  }

  function render() {
    const view = current();
    if (shown === view) return;
    shown = view;
    card?.remove();
    card = undefined;
    if (!view) return;
    card = document.createElement('div');
    const root = card.attachShadow({ mode: 'closed' });
    root.innerHTML = `
      <style>
        :host { all: initial; position: fixed; right: 18px; bottom: 18px; z-index: 2147483647; }
        aside { position: relative; box-sizing: border-box; background: #fff; color: #142642;
          border: 1px solid #d8e2f4; border-radius: 16px; width: min(320px, 100vw - 36px);
          padding: 16px 32px 16px 18px; box-shadow: 0 12px 42px #172c5024;
          font: 14px/1.5 system-ui, sans-serif; }
        small { color: #2056cd; font-weight: 650; }
        strong { display: flex; align-items: center; gap: 8px; margin-top: 4px; font-size: 16px; }
        .mark { flex: none; display: none; width: 18px; height: 18px; border-radius: 50%;
          color: #fff; font-size: 12px; line-height: 18px; text-align: center; }
        .busy .mark { display: block; box-sizing: border-box; border: 2.5px solid #dce6fb;
          border-top-color: #2257db; animation: spin .8s linear infinite; }
        .ok .mark { display: block; background: #0b8a5f; }
        .error .mark { display: block; background: #bd2537; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @media (prefers-reduced-motion: reduce) { .busy .mark { animation-duration: 2.4s; } }
        p { color: #475972; margin: 3px 0 0; overflow-wrap: anywhere; }
        .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
        .actions:empty { display: none; }
        button { font: inherit; font-weight: 600; padding: 7px 12px;
          color: white; background: #2257db; border: 0; border-radius: 9px; cursor: pointer; }
        button:hover { background: #153ea7; color: white; }
        button.secondary { color: #344159; background: #fff; border: 1px solid #ced8eb; }
        button.secondary:hover { background: #f4f7fc; color: #344159; }
        .close { background: none; color: #536784; position: absolute; right: 6px; top: 6px;
          width: 32px; height: 32px; padding: 0; margin: 0; font-size: 20px; }
        .close:hover { background: #f2f6fe; color: #2257db; }
        @media (max-width: 580px), (max-height: 480px) {
          :host { position: static; }
          aside { margin: 14px auto; }
        }
      </style>
      <aside aria-label="ERP Auto Login">
        <small>ERP Auto Login</small>
        <div role="status"><strong><span class="mark" aria-hidden="true"></span><span></span></strong><p></p></div>
        <div class="actions"></div>
        <button class="close" type="button" aria-label="Dismiss">×</button>
      </aside>`;
    const aside = root.querySelector('aside');
    const note = root.querySelector('p');
    aside.className = view.kind || '';
    root.querySelector('.mark').textContent = { ok: '✓', error: '!' }[view.kind] || '';
    root.querySelector('strong span:last-child').textContent = view.title;
    note.textContent = view.text;
    root.querySelector('.close').onclick = () => {
      if (view === message) message = undefined;
      else dismissed = state;
      render();
    };
    (view.actions || []).forEach(([label, action], index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      if (index) button.className = 'secondary';
      button.onclick = event => { if (event.isTrusted) action(note); };
      root.querySelector('.actions').append(button);
    });
    document.body.append(card);
  }

  // ---- automatic sign-in ----------------------------------------------------

  class Stop extends Error {
    constructor(title, text, actions = []) {
      super(text);
      this.title = title;
      this.actions = actions;
    }
  }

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

  async function fetchQuestion(userId) {
    const label = byId('question');
    const before = label.textContent;
    const input = byId('user_id');
    setValue(input, userId);
    // Blank the label so a repeat of the same question still counts as loaded.
    label.textContent = '';
    // ERP loads the security question from the roll number's blur handler.
    input.dispatchEvent(new FocusEvent('blur'));
    const loaded = await waitFor(() => !byId('answer').readOnly && label.textContent.trim(), 10000);
    if (!loaded) {
      label.textContent = before;
      throw new Stop('No security question', 'ERP didn’t return a security question. Check your roll number and sign in by hand.');
    }
    return label.textContent.trim();
  }

  // The saved answer, or null when this question has none yet.
  function answerFor(question, qa) {
    const wanted = normalize(question);
    const saved = qa.map(item => ({ have: normalize(item?.q), a: item?.a })).filter(item => item.a && item.have);
    const match = saved.find(item => item.have === wanted)
      || saved.find(item => item.have.includes(wanted) || wanted.includes(item.have));
    return match ? match.a : null;
  }

  // The service worker marks this tab while an OTP the extension requested or
  // entered has not led to the dashboard. Loading the sign-in page then
  // doesn't start another automatic sign-in, so an OTP that ERP refuses can't
  // cause a loop of requests.
  const pending = value => send({ type: 'pending', value });

  async function requestOtp() {
    const otpInput = byId('email_otp1');
    // Clear what an earlier request on this page left behind, so the outcome
    // read below belongs to this request.
    document.querySelector('.swal2-confirm')?.click();
    otpInput.readOnly = true;
    const request = await send({ type: 'attempt', at: Date.now() });
    if (request.noMail) {
      throw new Stop('Sign in to Gmail', 'Sign in to the Gmail account that gets ERP mail in this browser, then try again.',
        [['Open Gmail', openGmail], ['Try again', tryAgain]]);
    }
    await pending(true);
    byId('getotp').click();
    const outcome = await waitFor(() => {
      if (!otpInput.readOnly) return 'sent';
      if (document.querySelector('.swal2-popup.swal2-icon-error')) return 'error';
      return null;
    }, 20000);
    if (outcome === 'sent') return request;
    const detail = document.querySelector('.swal2-html-container')?.textContent.trim();
    throw new Stop('ERP didn’t send an OTP', `${detail ? detail + ' ' : ''}Correct the password or answer here and select Get OTP. The new details are saved when ERP accepts them.`,
      [['Try again', tryAgain]]);
  }

  // Polls Gmail for the OTP of `request`, enters it and submits the form.
  // Stops quietly once `current` turns false.
  async function enterOtp(request, current = () => true) {
    show('Signing in', 'Reading the OTP from Gmail…');
    const deadline = Date.now() + OTP_WAIT_MS;
    let otp;
    while (!otp) {
      if (Date.now() >= deadline) {
        throw new Stop('No OTP mail yet', 'Type the OTP from your mail, or try again.',
          [['Open Gmail', openGmail], ['Try again', tryAgain]]);
      }
      const found = await send({ type: 'checkOtp', since: request.since, known: request.known });
      if (!current()) return;
      otp = found?.otp;
      if (!otp) await sleep(OTP_POLL_MS);
    }
    setValue(byId('email_otp1'), otp);
    document.querySelector('.swal2-confirm')?.click();
    show('Signing in', 'Verifying the OTP…');
    await pending(true);
    byId('loginFormSubmitButton').click();
  }

  let running = false;
  async function run(manual) {
    if (running || detect() !== 'login' && !manual) return;
    running = true;
    try {
      const saved = await send({ type: 'credentials' });
      if (!saved?.userId || !saved.password) return;
      if (!manual && await pending()) {
        throw new Stop('Sign-in didn’t finish', 'ERP returned to the sign-in page. Select Try again, or sign in by hand.',
          [['Try again', tryAgain]]);
      }
      if (!['loginForm', 'user_id', 'password', 'question', 'answer', 'getotp', 'email_otp1', 'loginFormSubmitButton']
        .every(id => byId(id))) {
        throw new Stop('Unexpected page', 'The ERP sign-in page looks different. Sign in by hand.');
      }
      show('Signing in', 'Getting your security question…');
      const question = await fetchQuestion(saved.userId);
      const answer = answerFor(question, saved.qa || []);
      setValue(byId('password'), saved.password);
      if (answer === null) {
        // ERP has three questions. Each is learned the first time it appears.
        byId('answer').focus();
        show('New security question', 'Type the answer and select Get OTP. It’s saved for next time.', 'info');
        return;
      }
      setValue(byId('answer'), answer);
      show('Signing in', 'Requesting an OTP…');
      await enterOtp(await requestOtp());
    } catch (error) {
      stopped(error);
    } finally {
      running = false;
    }
  }

  function stopped(error) {
    if (error instanceof Stop) show(error.title, error.message, 'error', error.actions);
    else show('Couldn’t sign in', 'Reload the page to try again, or sign in by hand.', 'error', [['Try again', tryAgain]]);
  }

  // ---- a manual Get OTP ---------------------------------------------------

  // Each manual click gets a number. Only the latest click may save or sign
  // in, so a rejected earlier attempt cannot overwrite a corrected retry.
  let clicks = 0;

  async function manualGetOtp(event) {
    // This script's own clicks are not trusted events. While it signs in, its
    // OTP check also finds the OTP of a manual resend: it takes the newest.
    if (!event.isTrusted || running || !prefs?.enabled || !event.target.closest?.('#getotp')) return;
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
    const mine = ++clicks;
    const current = () => mine === clicks;
    document.querySelector('.swal2-confirm')?.click();
    otpInput.readOnly = true;
    // List the OTP mails Gmail holds now, while ERP sends the new one.
    const listed = send({ type: 'attempt', at: Date.now() }).catch(() => null);
    const outcome = await waitFor(() => {
      if (!current()) return 'superseded';
      if (!otpInput.readOnly) return 'sent';
      if (document.querySelector('.swal2-popup.swal2-icon-error')) return 'rejected';
      return null;
    }, 20000);
    if (outcome !== 'sent' || !current() || running) return;
    running = true;
    try {
      let saved;
      try {
        saved = await send({ type: 'learn', seen });
        // Automatic sign-in was turned off meanwhile.
        if (!saved) return;
        prefs.saved = true;
      } catch {
        saved = false;
      }
      const request = await listed;
      if (!current()) return;
      const kept = saved ? 'Your details are saved.' : 'Your details couldn’t be saved.';
      if (!request) {
        throw new Stop('Couldn’t read Gmail', `${kept} Type the OTP from your mail.`, [['Open Gmail', openGmail]]);
      }
      if (request.noMail) {
        throw new Stop('Sign in to Gmail', `${kept} Type this OTP yourself, or sign in to the Gmail account that gets ERP mail in this browser and try again.`,
          [['Open Gmail', openGmail], ['Try again', tryAgain]]);
      }
      await enterOtp(request, current);
    } catch (error) {
      if (current()) stopped(error);
    } finally {
      running = false;
    }
  }

  document.addEventListener('click', manualGetOtp, true);

  // ---- page state -------------------------------------------------------------

  let started = false;
  function refresh() {
    const next = detect();
    if (next !== state) {
      dismissed = undefined;
      state = next;
      if (chrome.runtime?.id) chrome.runtime.sendMessage({ type: 'pageChanged' }).catch(() => {});
      if (state === 'dashboard') pending(false).catch(() => {});
    }
    render();
    if (!started && state === 'login' && prefs?.enabled && prefs.saved) {
      started = true;
      run(false);
    }
  }

  async function loadPreferences() {
    const current = ++generation;
    try {
      const result = await send({ type: 'tips' });
      if (current === generation) prefs = result;
    } catch {
      // An extension update invalidates old content scripts.
      prefs = undefined;
    }
    refresh();
  }

  chrome.runtime.onMessage.addListener((request, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (request.type === 'inspect') {
      generation++;
      prefs = request.prefs;
      refresh();
      reply(state);
    }
    if (request.type === 'focusOtp') reply(focusOtp());
  });

  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; refresh(); });
  });
  observer.observe(document.body, {
    childList: true, subtree: true, attributes: true, characterData: true,
    attributeFilter: ['readonly', 'disabled', 'hidden', 'inert', 'open', 'class', 'style',
      'aria-hidden', 'aria-disabled', 'aria-label', 'title', 'role'],
  });
  window.addEventListener('pageshow', loadPreferences);
  window.addEventListener('popstate', refresh);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) loadPreferences();
  });
  loadPreferences();
})();
