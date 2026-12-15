import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir, readFile } from 'node:fs/promises';
import { preview } from '../tool/preview.mjs';
import { audit } from './accessibility.mjs';

const listing = 'https://chromewebstore.google.com/detail/iit-kgp-erp-auto-login/pgchpimfhjnpjmdpkpknedbceilhcblj';
const out = 'dist/preview';
await mkdir(out, { recursive: true });
const { server, url } = await preview();
const errors = [];
let browser;

async function checkLinks(page) {
  const links = await page.locator('a').evaluateAll(anchors => anchors.map(a => a.href));
  for (const link of new Set(links)) {
    const to = new URL(link);
    if (to.origin !== url) {
      assert.ok(link === listing || ['erp.iitkgp.ac.in', 'myaccount.google.com', 'developers.google.com'].includes(to.hostname), link);
      assert.equal(to.protocol, 'https:');
      continue;
    }
    const response = await fetch(to);
    assert.ok(response.ok, link);
    if (to.hash) assert.ok((await response.text()).includes(`id="${to.hash.slice(1)}"`), link);
  }
}

async function screenshot(page, name, fullPage = false) {
  await page.screenshot({ path: out + '/' + name + '.png', fullPage, animations: 'disabled' });
}

try {
  browser = await chromium.launch({ channel: 'chromium' });
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.setDefaultTimeout(6000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', log => { if (log.type() === 'error') errors.push(log.text()); });
  page.on('response', response => { if (!response.ok()) errors.push(response.url()); });
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === url) return route.continue();
    errors.push('external resource');
    return route.abort();
  });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await checkLinks(page);
  const storeLinks = page.getByRole('link', { name: 'Add to Chrome', exact: true });
  assert.equal(await storeLinks.count(), 2);
  for (const cta of await storeLinks.all()) {
    assert.equal(await cta.getAttribute('href'), listing);
    assert.equal(await cta.getAttribute('target'), '_blank');
    assert.match(await cta.getAttribute('rel'), /noopener/);
    const label = await cta.getAttribute('aria-describedby');
    assert.match(await page.locator('#' + label).innerText(), /Gmail/);
  }
  console.log('PASS both Add to Chrome links target the published item with a Gmail note');
  for (const width of [1920, 1440, 1280, 1181, 1024, 960, 820, 781, 768, 540, 430, 390, 375, 320]) {
    await page.setViewportSize({ width, height: width < 770 ? 844 : 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, 'Overflow at ' + width);
    assert.equal(await page.locator('h1').evaluate(h => Math.round(h.clientHeight / parseFloat(getComputedStyle(h).lineHeight))), 2, 'Title at ' + width);
    if ([1440, 390].includes(width)) {
      await audit(page, 'landing ' + width);
      await screenshot(page, 'full-' + width, true);
    }
    if ([1920, 1440, 1280, 1024, 820, 768, 390, 320].includes(width)) await screenshot(page, 'home-' + width);
  }
  console.log('PASS landing page fits 14 widths from 320 to 1920 px');
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: width === 390 ? 760 : 840 });
    await page.getByText('View demo', { exact: true }).click();
    await page.locator('dialog[open]').waitFor();
    await page.locator('#demo-shot').evaluate(img => img.decode());
    await audit(page, 'dialog ' + width);
    await page.getByRole('button', { name: 'Next' }).click();
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.locator('#number').textContent(), '1 of 4');
    for (const [index, name] of ['setup', 'otp', 'saved', 'dashboard'].entries()) {
      if (index) await page.keyboard.press('ArrowRight');
      const shot = page.locator('#demo-shot');
      assert.equal(await shot.getAttribute('src'), '/assets/screens/' + name + '.png');
      await shot.evaluate(img => img.decode());
      assert.ok(await page.locator('dialog').evaluate(box => box.scrollWidth <= box.clientWidth));
      if (['otp', 'dashboard'].includes(name)) await screenshot(page, 'demo-' + name + '-' + width);
    }
    await page.getByRole('button', { name: 'Done' }).click();
    await page.locator('dialog').waitFor({ state: 'hidden' });
    await page.locator('.floating').click();
    await page.keyboard.press('Escape');
    await page.locator('dialog').waitFor({ state: 'hidden' });
  }
  await page.goto(url + '/#demo');
  await page.locator('dialog[open]').waitFor();
  // Close and immediately follow the deep link again in the same frame.
  // A delayed close event must not erase the new navigation.
  const cleared = await page.evaluate(() => {
    document.getElementById('close').click();
    const hash = location.hash;
    location.hash = '#demo';
    return hash;
  });
  assert.equal(cleared, '');
  await page.locator('dialog[open]').waitFor();
  assert.equal(page.url(), url + '/#demo');
  await page.reload();
  await page.locator('dialog[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog').waitFor({ state: 'hidden' });
  assert.equal(page.url(), url + '/');
  await page.goto(url + '/#demo');
  await page.locator('dialog[open]').waitFor();
  await page.locator('#close').click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  console.log('PASS four-step demo on desktop and mobile, keyboard navigation and Escape');
  for (const key of ['otp', 'saved', 'setup']) {
    await page.locator(`[data-shot="${key}"]`).click();
    await page.locator('#step-shot').evaluate(img => img.decode());
    assert.equal(await page.locator('#step-shot').getAttribute('src'), '/assets/screens/' + key + '.png');
  }
  await page.setViewportSize({ width: 360, height: 740 });
  await page.locator('#menu').click();
  await page.locator('.nav nav a[href="#faq"]').click();
  assert.equal(page.url(), url + '/#faq');
  assert.equal(await page.locator('#menu').getAttribute('aria-expanded'), 'false');
  for (const entry of await page.locator('details').all()) {
    await entry.locator('summary').click();
    assert.ok(await entry.locator('p').isVisible());
  }
  await page.locator('.button.guide').click();
  assert.equal(page.url(), url + '/#install');
  assert.equal(await page.locator('a[download], a[href$=".zip"]').count(), 0);
  for (const path of ['/', '/privacy/', '/terms/']) {
    await page.goto(url + path);
    assert.doesNotMatch(await page.locator('body').innerText(), /1\.4\.1|developer preview|unpublished|Gmail API/i, path);
  }
  for (const path of ['/', '/privacy/', '/terms/']) {
    await page.goto(url + path);
    assert.match(await page.title(), /IIT KGP ERP Auto Login/, path);
    assert.match(await page.locator('.wordmark').first().innerText(), /IIT KGP ERP Auto Login/, path);
    const canonical = await page.locator('link[rel=canonical]').getAttribute('href');
    assert.equal(canonical, 'https://erp.tryclarity.in' + path.replace(/(.)\/$/, '$1'), path);
  }
  const robots = await (await fetch(url + '/robots.txt')).text();
  assert.match(robots, /Allow: \/\n[\s\S]*Sitemap: https:\/\/erp\.tryclarity\.in\/sitemap\.xml/);
  const sitemap = await (await fetch(url + '/sitemap.xml')).text();
  for (const loc of ['/', '/privacy', '/terms']) assert.ok(sitemap.includes('<loc>https://erp.tryclarity.in' + loc + '</loc>'), loc);
  console.log('PASS mobile menu, setup screenshots, FAQ, no ZIP downloads or old version wording, IIT KGP name, canonical URLs, robots and sitemap');
  for (const path of ['privacy', 'terms']) {
    await page.goto(url + '/' + path + '/');
    await checkLinks(page);
    await audit(page, path);
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 820 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await screenshot(page, path + '-' + width);
    }
    assert.equal((await fetch(url + '/' + path)).status, 200);
  }
  for (const path of ['/manifest.json', '/.git/config', '/vercel.json', '/assets/../package.json', '/missing']) {
    assert.equal((await fetch(url + path)).status, 404);
  }
  assert.deepEqual(errors, []);
  console.log('PASS local links, policies, accessibility scans, no external resources or browser errors');
} finally {
  await browser?.close();
  server.close();
}
