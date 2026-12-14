import assert from 'node:assert/strict';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { actionPopup, launch, unpack, until } from './chrome.mjs';
import { host, home, login, start, expired, student } from './fixture.mjs';
import { audit } from './accessibility.mjs';

const capture = process.argv.includes('--capture');
const headless = !process.argv.includes('--headed');
const screenshots = new Map();
const check = label => console.log('PASS', label);
const controls = action => '[data-action="' + action + '"]';
let audits = 0;

// The extension card has a closed shadow root. Use the accessibility tree
// and a real pointer click, as the page cannot dispatch a trusted action.
async function axNodes(page) {
  const session = await page.context().newCDPSession(page);
  try {
    return (await session.send('Accessibility.getFullAXTree')).nodes;
  } finally {
    await session.detach();
  }
}

async function tipButton(page, label, click = true) {
  const find = async () => (await axNodes(page)).find(n => n.role.value === 'button' && n.name.value === label);
  if (!click) return Boolean(await find());
  const node = await until(find, 'in-page ' + label);
  const session = await page.context().newCDPSession(page);
  try {
    const { model } = await session.send('DOM.getBoxModel', { backendNodeId: node.backendDOMNodeId });
    const [x, y, , , x2, y2] = model.content;
    await page.mouse.click((x + x2) / 2, (y + y2) / 2);
  } finally {
    await session.detach();
  }
}

const tipShows = async (page, text) =>
  (await axNodes(page)).some(n => n.role.value === 'StaticText' && n.name.value === text);
const tip = (page, text, timeout = 15000) => until(() => tipShows(page, text), 'in-page ' + text, timeout);

// What a student does on ERP's own form: roll number, wait for the question,
// password and answer, Get OTP, close ERP's notice.
async function signInByHand(page, { password = student.password, question = 0 } = {}) {
  await page.locator('#user_id').fill(student.userId);
  await page.locator('#password').click();
  await page.locator('#answer:not([readonly])').waitFor();
  assert.equal(await page.locator('#question').textContent(), student.qa[question][0]);
  await page.locator('#password').fill(password);
  await page.locator('#answer').fill(student.qa[question][1]);
  await getOtp(page);
}

async function getOtp(page) {
  await page.getByRole('button', { name: 'Get OTP' }).click();
  await page.locator('#email_otp1:not([readonly])').waitFor();
  await page.locator('.swal2-confirm').click();
}

async function typeOtp(page, fixture) {
  await page.locator('#email_otp1').fill(fixture.otp);
  await page.getByRole('button', { name: 'Log in' }).click();
  await signedIn(page);
}

async function signedIn(page) {
  await page.waitForURL(host + home + '?demo=complete', { timeout: 20000 });
  await page.getByText('Welcome, Asha').waitFor();
}

function storage(worker) {
  return () => worker.evaluate(async () => ({
    local: await chrome.storage.local.get(null),
    session: await chrome.storage.session.getKeys(),
    databases: (await indexedDB.databases()).map(db => db.name),
  }));
}

// Nothing is saved in plain text: the vault is AES-GCM sealed.
function assertSealed(local) {
  assert.deepEqual(Object.keys(local.vault).sort(), ['data', 'iv', 'v']);
  const text = JSON.stringify(local);
  for (const secret of [student.userId, student.password, ...student.qa.flat()]) assert.ok(!text.includes(secret));
}

async function run(build) {
  const { context, worker, page, fixture } = await launch(build, headless);
  const errors = [];
  context.on('weberror', error => errors.push(error.error().name));
  const stored = storage(worker);
  async function popup(tab, expected, name, trigger) {
    const panel = await actionPopup(context, worker, tab, trigger);
    await panel.expect(expected);
    assert.ok(await panel.evaluate('document.body.scrollWidth <= 360 && document.body.scrollHeight < 600'));
    if (name) await scan(panel, name);
    return panel;
  }
  async function scan(panel, name) {
    await audit(panel, name);
    audits++;
    if (capture) screenshots.set(name, await panel.capture());
  }
  // Clears the 2-minute pause between automatic OTP requests.
  const allowRequest = () => worker.evaluate(() => chrome.storage.local.remove('lastAttempt'));
  try {
    const id = await worker.evaluate(() => chrome.runtime.id);
    console.log('Chrome', context.browser().version(), 'extension', id);
    const empty = { local: {}, session: [], databases: [] };
    let panel = await popup(page, 'Set up automatic sign-in', 'setup');
    assert.deepEqual(await stored(), empty);
    await panel.click('#privacy');
    await panel.expect('Privacy & permissions');
    await scan(panel, 'privacy');
    await panel.click(controls('back'));
    await panel.expect('Set up automatic sign-in');
    await panel.click(controls('check'));
    await panel.expect('Unsupported portal');
    await scan(panel, 'unsupported');
    await panel.click(controls('back'));
    await panel.expect('Set up automatic sign-in');
    check('first-time setup and explicit unsupported-tab check');

    // Two Gmail accounts; ERP mail goes to the second. It already holds an
    // old ERP OTP, and the first holds another sender's OTP.
    fixture.signInToGmail('personal@example.com', 'student@example.com');
    fixture.mailTo = 1;
    fixture.receive(0, 'Your OTP for the library is 777777', 'library@example.com');
    fixture.receive(1, 'OTP for Sign In in ERP Portal of IIT Kharagpur is 111111');

    const opened = context.waitForEvent('page');
    await panel.click(controls('open'));
    const erp = await opened;
    await erp.waitForURL(host + login + '?demo=signed-out');
    await panel.closed();
    assert.equal(fixture.launches, 1);
    await tip(erp, 'Sign in once by hand');
    panel = await popup(erp, 'Sign in once by hand', 'login');
    await panel.click(controls('close'));
    await panel.closed();
    assert.deepEqual(await stored(), empty);
    assert.equal(fixture.feedReads, 0, 'Gmail is read only once details are saved');
    check('Open ERP reaches sign-in; nothing is saved or read before a sign-in');

    await signInByHand(erp);
    await tip(erp, 'Details saved');
    const learned = await stored();
    assertSealed(learned.local);
    assert.deepEqual(learned.databases, ['erp-auto-login']);
    assert.equal(fixture.otpRequests, 1);
    if (capture) screenshots.set('verification-page', await erp.screenshot());
    panel = await popup(erp, 'Verification required', 'otp');
    await panel.click(controls('otp'));
    await panel.closed();
    assert.equal(await erp.evaluate(() => document.activeElement.id), 'email_otp1');
    await typeOtp(erp, fixture);
    check('a manual sign-in that ERP accepts saves the details, sealed');

    panel = await popup(erp, 'Signed in', 'signed-in');
    await panel.click(controls('close'));
    await panel.closed();
    panel = await popup(page, 'student@example.com', 'saved');
    for (const text of ['Automatic', student.userId, '1 of 3 saved']) assert.ok(await panel.has(text), text);
    await panel.close();
    check('popup shows the saved roll number and finds the Gmail account that gets ERP mail');

    await erp.goto(host + expired);
    panel = await popup(erp, 'Session expired', 'expired');
    await panel.click(controls('login'));
    await panel.closed();
    await signedIn(erp);
    assert.equal(fixture.otpRequests, 2);
    assert.equal(typeof (await stored()).local.lastAttempt, 'number');
    check('automatic sign-in answers the question, reads the new OTP from the right account and submits');

    // Within the pause nothing is requested until the user asks; ERP's own
    // resend wait still applies to Try again.
    await erp.goto(host + login);
    await tip(erp, 'Paused');
    assert.equal(fixture.otpRequests, 2);
    await tipButton(erp, 'Try again');
    await tip(erp, 'Wait a minute between OTP requests, then try again.');
    await worker.evaluate(() => chrome.storage.local.set({ lastAttempt: Date.now() - 61 * 1000 }));
    await tipButton(erp, 'Try again');
    await signedIn(erp);
    assert.equal(fixture.otpRequests, 3);
    check('a second sign-in within 2 minutes waits for Try again, then a minute');

    await allowRequest();
    fixture.signInToGmail();
    await erp.goto(host + login);
    await tip(erp, 'Sign in to Gmail');
    assert.ok(await tipButton(erp, 'Open Gmail', false));
    assert.equal(fixture.otpRequests, 3, 'no OTP is requested when no Gmail account can be read');
    panel = await popup(page, 'Sign in to Gmail');
    await panel.close();
    fixture.signInToGmail('student@example.com');
    fixture.mailTo = 0;
    await tipButton(erp, 'Try again');
    await signedIn(erp);
    check('signed out of Gmail: no OTP request, then Try again after signing in');

    // ERP asks a question with no saved answer: the user answers it once.
    await allowRequest();
    fixture.question = 1;
    await erp.goto(host + login);
    await tip(erp, 'New security question');
    assert.equal(await erp.evaluate(() => document.activeElement.id), 'answer');
    assert.equal(await erp.inputValue('#password'), student.password);
    await erp.locator('#answer').fill(student.qa[1][1]);
    await getOtp(erp);
    await tip(erp, 'Details saved');
    await typeOtp(erp, fixture);
    panel = await popup(page, '2 of 3 saved');
    await panel.close();
    await allowRequest();
    await erp.goto(host + login);
    await signedIn(erp);
    check('a new security question is answered by hand once, then answered automatically');

    // A changed ERP password: ERP refuses it, the user corrects it once.
    await allowRequest();
    fixture.question = 0;
    fixture.password = 'changed-fixture-password';
    await erp.goto(host + login);
    await tip(erp, 'ERP didn’t send an OTP');
    await erp.locator('.swal2-confirm').click();
    await erp.locator('#password').fill(fixture.password);
    await getOtp(erp);
    await tip(erp, 'Details saved');
    await typeOtp(erp, fixture);
    await allowRequest();
    await erp.goto(host + login);
    await signedIn(erp);
    check('a refused password is corrected by hand once, then used');

    await erp.goto(host + expired);
    await erp.close();
    panel = await popup(page, 'student@example.com');
    await panel.click('#navigation');
    await panel.expect('Save settings');
    await scan(panel, 'settings');
    await panel.click('[name=enabled]');
    await panel.click('[name=newTab]');
    await panel.click(controls('settings'));
    await panel.expect('Settings saved.');
    await panel.expect('Paused');
    await allowRequest();
    const requests = fixture.otpRequests;
    await panel.click(controls('open'));
    await page.waitForURL(host + login + '?demo=signed-out');
    await panel.closed();
    assert.equal(context.pages().length, 1);
    panel = await popup(page, 'Automatic sign-in is off');
    await panel.close();
    assert.equal(await tipShows(page, 'Sign in once by hand'), false);
    assert.equal(fixture.otpRequests, requests);
    assert.equal(await page.inputValue('#user_id'), '');
    check('automatic sign-in off: ERP opens in the same tab and nothing is filled in');

    await page.goto(start);
    panel = await popup(page, 'Paused');
    await panel.click('#navigation');
    await panel.expect('Remove saved details');
    await panel.click(controls('askForget'));
    await panel.expect('Remove saved details?');
    await scan(panel, 'confirm removal');
    await panel.click(controls('cancel'));
    await panel.expect('Reset everything');
    assert.ok((await stored()).local.vault);
    await panel.click(controls('askForget'));
    await panel.click(controls('forget'));
    await panel.expect('Saved details removed.');
    await panel.expect('Set up automatic sign-in');
    assert.deepEqual((await stored()).local, { enabled: false, newTab: false });
    await panel.click('#navigation');
    await panel.click(controls('askReset'));
    await panel.expect('Reset everything?');
    await scan(panel, 'confirm reset');
    await panel.click(controls('reset'));
    await panel.expect('Everything reset.');
    assert.deepEqual((await stored()).local, {});
    await panel.close();
    check('remove, cancel and reset have distinct effects');

    await page.goto(host + home + '?demo=complete');
    panel = await popup(page, 'Signed in');
    await page.evaluate(() => {
      const alert = document.createElement('div');
      alert.setAttribute('role', 'alert');
      alert.textContent = 'Your session has expired. Sign in again.';
      document.body.append(alert);
    });
    await panel.expect('Session expired');
    assert.equal(await panel.has('Signed in'), false);
    await panel.close();
    check('expiry notice takes precedence over a dashboard still in the DOM');
    await page.goto(host + home + '?demo=unverified');
    panel = await popup(page, 'Can’t verify this page');
    await panel.close();
    for (const url of [start + 'lookalike', host + '/IIT_ERP3/home.htm.extra']) {
      await page.goto(url);
      panel = await popup(page, 'Set up automatic sign-in');
      await panel.click(controls('check'));
      await panel.expect('Unsupported portal');
      await panel.close();
    }
    check('hidden logout, lookalike origin and similar paths cannot produce a signed-in state');

    await page.goto(host + login);
    panel = await popup(page, 'Sign in once by hand');
    await page.evaluate(() => {
      document.querySelector('#email_otp1').disabled = true;
      document.querySelector('#email_otp1').readOnly = false;
    });
    const inspect = () => panel.evaluate("chrome.runtime.sendMessage({type:'snapshot'}).then(r => r.data.page)");
    assert.equal(await inspect(), 'login');
    await page.evaluate(() => { document.querySelector('#email_otp1').disabled = false; });
    await panel.expect('Verification required');
    await page.evaluate(() => { document.querySelector('#email_otp1').readOnly = true; });
    await panel.expect('Sign in once by hand');
    assert.equal(await inspect(), 'login');
    await panel.close();
    check('open popup follows editable, disabled and read-only OTP field changes');
    check(`axe accessibility scans of ${audits} popup screens`);
    assert.deepEqual(fixture.unexpected, []);
    assert.deepEqual(errors, []);
    check('no external fixture traffic or uncaught page errors');
  } finally {
    await context.close();
  }
}

async function restart(build) {
  let browser = await launch(build, headless);
  try {
    browser.fixture.signInToGmail('student@example.com');
    await browser.page.goto(host + login);
    await signInByHand(browser.page);
    await tip(browser.page, 'Details saved');
    await browser.context.close();
    browser = await launch(build, headless);
    const { context, worker, page, fixture } = browser;
    fixture.signInToGmail('other@example.com', 'student@example.com');
    fixture.mailTo = 1;
    let panel = await actionPopup(context, worker, page);
    await panel.expect('Found with your next OTP');
    assert.ok(await panel.has(student.userId));
    const opened = context.waitForEvent('page');
    await panel.click(controls('open'));
    await signedIn(await opened);
    assertSealed((await storage(worker)()).local);
    panel = await actionPopup(context, worker, page);
    await panel.expect('student@example.com');
    await panel.close();
    check('saved details and their key survive a browser restart and sign in automatically');
  } finally {
    await browser.context.close();
  }
}

async function upgrade(build) {
  // Install a synthetic 1.4.1 with its data shape: a vault sealed by the same
  // keystore, the Gmail API client and a cached token. Preserve the public ID.
  const manifestFile = join(build.extension, 'manifest.json');
  const workerFile = join(build.extension, 'background.js');
  const source = await readFile(manifestFile);
  const { name, key, background, permissions } = JSON.parse(source);
  await writeFile(manifestFile, JSON.stringify({
    manifest_version: 3, name, key, background: { ...background, service_worker: 'background.js' }, permissions, version: '1.4.1',
  }));
  await writeFile(workerFile, "import { browserVault } from './keystore.js';\nself.seal = secrets => browserVault().write(secrets);\n");
  let browser = await launch(build, headless);
  try {
    assert.equal(await browser.worker.evaluate(() => chrome.runtime.getManifest().version), '1.4.1');
    await browser.worker.evaluate(async ({ userId, password, qa }) => {
      await self.seal({ userId, password, qa: qa.map(([q, a]) => ({ q, a })), gmailUser: 'student@example.com' });
      await chrome.storage.local.set({ enabled: true, clientId: 'fixture', gmailQuery: 'fixture', lastAttempt: 2 });
      await chrome.storage.session.set({ token: { value: 'fixture' } });
    }, student);
    await browser.context.close();
    await writeFile(manifestFile, source);
    await unlink(workerFile);
    browser = await launch(build, headless);
    const { worker, context, page, fixture } = browser;
    assert.equal(await worker.evaluate(() => chrome.runtime.getManifest().version), '2.0.0');
    assert.equal(new URL(worker.url()).pathname, '/service-worker.js');
    await until(() => worker.evaluate(async () => !(await chrome.storage.local.getKeys()).includes('clientId')),
      'cleanup before opening any popup');
    const { local, session } = await storage(worker)();
    assert.deepEqual(Object.keys(local).sort(), ['enabled', 'lastAttempt', 'vault']);
    assert.deepEqual(session, []);
    fixture.signInToGmail('student@example.com');
    const panel = await actionPopup(context, worker, page);
    await panel.expect('student@example.com');
    assert.ok(await panel.has('3 of 3 saved'));
    await panel.close();
    check('same-ID synthetic 1.4.1 upgrade keeps saved details and drops the Gmail API settings');
  } finally {
    await browser.context.close();
  }
}

async function extensionsPage(build) {
  const { context, worker, page } = await launch(build, headless);
  try {
    const id = await worker.evaluate(() => chrome.runtime.id);
    assert.equal(id, 'imalkfgeaongekaakhljhfnmgpkikaab');
    await page.goto('chrome://extensions/');
    await page.getByText('ERP Auto Login', { exact: true }).first().waitFor();
    await page.goto('chrome://extensions/?id=' + id);
    const pinned = () => worker.evaluate(async () => (await chrome.action.getUserSettings()).isOnToolbar);
    if (!await pinned()) await page.getByText('Pin to toolbar', { exact: true }).click();
    await until(pinned, 'pinned toolbar action');
    check('development build appears under Extensions with its public ID and can be pinned');
  } finally {
    await context.close();
  }
}

const store = await unpack();
try { await run(store); } finally { await store.remove(); }
const saved = await unpack();
try { await restart(saved); } finally { await saved.remove(); }
const dev = await unpack(true);
try { await upgrade(dev); } finally { await dev.remove(); }
const pin = await unpack(true);
try { await extensionsPage(pin); } finally { await pin.remove(); }

if (capture) {
  await mkdir('site/assets/screens', { recursive: true });
  for (const [name, data] of screenshots) await writeFile('site/assets/screens/' + name + '.png', data);
}
