import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const listing = read('store/LISTING.md');

test('listing matches the manifest, public item and development install path', () => {
  const home = read('site/index.html');
  const item = 'https://chromewebstore.google.com/detail/iit-kgp-erp-auto-login/pgchpimfhjnpjmdpkpknedbceilhcblj';
  assert.ok(listing.includes('**Name**\n\n' + manifest.name + '\n'));
  assert.ok(listing.includes('**Summary**\n\n' + manifest.description + '\n'));
  assert.ok(listing.includes(manifest.version));
  assert.ok(listing.includes(item) && home.includes(item));
  assert.ok(home.includes('/downloads/erp-auto-login-' + manifest.version + '-dev.zip'));
  assert.ok(read('store/RELEASE.md').includes('dist/erp-auto-login-' + manifest.version + '.zip'));
});

test('five screenshots, two promos and store icon match the listing and expected PNG sizes', () => {
  const inventory = [
    ...['1-return', '2-setup', '3-verification', '4-dashboard', '5-settings']
      .map(name => ['screenshot-' + name, 1280, 800, 2]),
    ['promo-small-440x280', 440, 280, 2], ['promo-marquee-1400x560', 1400, 560, 2],
    ['store-icon-128', 128, 128, 6],
  ];
  for (const [name, width, height, type] of inventory) {
    const file = name + '.png';
    const png = readFileSync(new URL('../store/' + file, import.meta.url));
    assert.ok(listing.includes('](' + file + ')'), name);
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[24], png[25]], [width, height, 8, type], name);
  }
});

test('launch captions reproduce the voiceover over a continuous 45–60 second edit', () => {
  const rows = read('store/LAUNCH.md').split('\n').filter(line => /^\| \d\d–/.test(line));
  let time = 0;
  const words = [];
  for (const row of rows) {
    const [, span, script, title, shot] = row.split('|').map(cell => cell.trim());
    const [begin, end] = span.split('–').map(Number);
    assert.ok(begin === time && end > begin && script && title && shot);
    time = end;
    words.push(script);
  }
  assert.ok(time >= 45 && time <= 60);
  const [type, ...cues] = read('store/launch.vtt').trim().split('\n\n');
  assert.equal(type, 'WEBVTT');
  let last = 0;
  const captions = [];
  for (const cue of cues) {
    const [times, ...lines] = cue.split('\n');
    const [, start, end] = times.match(/^00:00:(\d\d\.\d{3}) --> 00:00:(\d\d\.\d{3})$/);
    assert.ok(Number(start) === last && Number(end) > last);
    last = Number(end);
    captions.push(...lines);
  }
  assert.equal(last, time);
  assert.equal(captions.join(' '), words.join(' '));
});
