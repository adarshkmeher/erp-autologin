import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { installFixture, start } from './fixture.mjs';

export async function until(check, label, timeout = 6000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const match = await check();
    if (match) return match;
    await delay(40);
  }
  throw new Error('Timed out waiting for ' + label);
}

export async function unpack(dev = false) {
  const { version } = JSON.parse(await readFile('manifest.json', 'utf8'));
  const dir = await mkdtemp(join(tmpdir(), 'erp-chrome-'));
  const extension = join(dir, 'extension');
  const profile = join(dir, 'profile');
  const archive = `dist/erp-auto-login-${version}${dev ? '-dev' : ''}.zip`;
  execFileSync('unzip', ['-q', archive, '-d', extension]);
  return { extension, profile, remove: () => rm(dir, { recursive: true, force: true }) };
}

export async function launch({ extension, profile }, headless = true) {
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless, viewport: { width: 1280, height: 800 },
    args: [
      '--disable-extensions-except=' + extension, '--load-extension=' + extension,
      '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-background-networking',
      ...(headless ? ['--force-device-scale-factor=2', '--window-size=1500,1050', '--screen-info={3000x2100}'] : []),
    ],
  });
  context.setDefaultTimeout(6500);
  try {
    const fixture = await installFixture(context);
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const page = context.pages()[0] || await context.newPage();
    await page.goto(start);
    return { context, worker, page, fixture };
  } catch (error) {
    await context.close();
    throw error;
  }
}

// Playwright does not list the action popup among normal tabs. Attach to
// Chrome's POPUP target over the existing debugging pipe (no listening port).
export async function actionPopup(context, worker, page, trigger) {
  await page.bringToFront();
  const session = await context.newCDPSession(page);
  const url = new URL('popup.html', worker.url()).href;
  const target = async () => (await session.send('Target.getTargets')).targetInfos.find(t => t.url === url);
  if (trigger) await trigger();
  else await worker.evaluate(() => chrome.action.openPopup());
  const { targetId } = await until(target, 'action popup');
  const { sessionId } = await session.send('Target.attachToTarget', { targetId, flatten: false });
  let next = 0;
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++next;
      const timeout = setTimeout(() => finish(reject, new Error('Timeout in ' + method)), 5000);
      function finish(callback, result) {
        clearTimeout(timeout);
        session.off('Target.receivedMessageFromTarget', receive);
        session.off('Target.detachedFromTarget', lost);
        callback(result);
      }
      function lost(event) {
        if (event.sessionId === sessionId) finish(reject, new Error('Popup closed'));
      }
      function receive(event) {
        if (event.sessionId !== sessionId) return;
        const data = JSON.parse(event.message);
        if (data.id !== id) return;
        if (data.error) finish(reject, new Error(data.error.message));
        else finish(resolve, data.result);
      }
      session.on('Target.receivedMessageFromTarget', receive);
      session.on('Target.detachedFromTarget', lost);
      session.send('Target.sendMessageToTarget', {
        sessionId, message: JSON.stringify({ id, method, params }),
      }).catch(error => finish(reject, error));
    });
  }

  async function evaluate(expression) {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }

  const has = text => evaluate(`document.body?.innerText.includes(${JSON.stringify(text)})`);
  async function expect(text) {
    try {
      await until(() => has(text), text);
    } catch (error) {
      console.error('Popup heading:', await evaluate('document.querySelector("h1")?.innerText'));
      throw error;
    }
  }
  async function click(selector) {
    const rect = await evaluate(`(() => {
      const rect = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect();
      if (rect?.width) return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
    })()`);
    if (!rect) throw new Error('Missing control ' + selector);
    const press = { ...rect, button: 'left', clickCount: 1 };
    await send('Input.dispatchMouseEvent', { ...press, type: 'mousePressed' });
    await send('Input.dispatchMouseEvent', { ...press, type: 'mouseReleased' })
      .catch(error => { if (error.message !== 'Popup closed') throw error; });
  }
  async function capture() {
    await evaluate('document.fonts.ready.then(() => true)');
    await delay(140);
    const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    return Buffer.from(data, 'base64');
  }
  async function closed() {
    await until(async () => !await target(), 'action popup to close');
    await session.detach();
  }
  async function close() {
    await evaluate('setTimeout(() => window.close(), 0)');
    await closed();
  }
  await until(() => evaluate('!!document.querySelector("main h1")'), 'popup to render');
  return { expect, click, has, close, closed, capture, evaluate };
}
