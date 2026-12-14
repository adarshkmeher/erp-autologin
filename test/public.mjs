// Opt-in, online and signed out. Never record a trace, URL, field value or
// exception from the portal. The SSO redirect may carry sensitive parameters.
import { chromium } from 'playwright';
import { actionPopup, unpack } from './chrome.mjs';
import { host, login, expired } from './fixture.mjs';

const build = await unpack();
let context;
let step = 'load the release ZIP';
try {
  context = await chromium.launchPersistentContext(build.profile, {
    channel: 'chromium', headless: true,
    args: ['--disable-extensions-except=' + build.extension, '--load-extension=' + build.extension],
  });
  context.setDefaultTimeout(20000);
  await context.route('**/*', route => {
    const req = route.request();
    return new URL(req.url()).origin === host && req.method() === 'GET' ? route.continue() : route.abort();
  });
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  const page = context.pages()[0];
  const panel = await actionPopup(context, worker, page);
  await panel.expect('Set up your portal');
  step = 'follow the protected-home redirect to the public login page';
  const opened = context.waitForEvent('page');
  await panel.click('[data-action=open]');
  const portal = await opened;
  await portal.waitForURL(url => url.origin === host && url.pathname === login, { waitUntil: 'domcontentloaded' });
  await panel.closed();
  step = 'recognize the public form and locked OTP field';
  await portal.locator('form#loginForm #user_id').waitFor();
  await portal.locator('form#loginForm #password').waitFor();
  await portal.locator('form#loginForm #email_otp1[readonly]').waitFor();
  const signin = await actionPopup(context, worker, portal);
  await signin.expect('Sign in on ERP');
  await signin.close();
  console.log('PASS protected home, public ERP redirect, form, locked OTP field and sign-in popup');
  step = 'recognize the public session-expiry page';
  await portal.goto(host + expired);
  const logout = await actionPopup(context, worker, portal);
  await logout.expect('Session expired');
  await logout.close();
  step = 'confirm that no choices were saved';
  const count = await worker.evaluate(async () =>
    (await chrome.storage.local.getKeys()).length + (await chrome.storage.session.getKeys()).length);
  if (count) throw new Error();
  console.log('PASS public session-expiry popup and empty storage. No account or submissions.');
} catch {
  console.error('Could not ' + step + '. Check public availability and page compatibility.');
  process.exitCode = 1;
} finally {
  await context?.close();
  await build.remove();
}
