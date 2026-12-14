import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { HOME } from '../preferences.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

test('MV3 uses storage and Gmail only, with a real action popup', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.deepEqual(manifest.host_permissions, ['https://mail.google.com/*']);
  for (const property of ['optional_permissions', 'optional_host_permissions',
    'oauth2', 'externally_connectable', 'web_accessible_resources', 'options_ui']) {
    assert.ok(!(property in manifest), property);
  }
  assert.equal(manifest.action.default_popup, 'popup.html');
  assert.equal(manifest.incognito, 'not_allowed');
  assert.match(manifest.content_security_policy.extension_pages, /connect-src https:\/\/mail\.google\.com\/mail\/;/);
  assert.ok(manifest.description.length <= 132);
});

test('only specific top-level HTTPS pages on IIT Kharagpur can receive the script', () => {
  const routes = ['SSOAdministration/login.htm', 'SSOAdministration/logoutmsg.htm', 'IIT_ERP3/home.htm', 'IIT_ERP3/'];
  const patterns = routes.flatMap(path => ['', '?*'].map(suffix => 'https://erp.iitkgp.ac.in/' + path + suffix));
  assert.equal(HOME, 'https://erp.iitkgp.ac.in/IIT_ERP3/home.htm');
  assert.deepEqual(manifest.content_scripts, [{ matches: patterns, js: ['content.js'], run_at: 'document_idle' }]);
});

test('Gmail is read through the browser session, never through Google APIs or sign-in', () => {
  const runtime = ['content.js', 'popup.js', 'popup.html', 'service-worker.js', 'preferences.js',
    'otp.js', 'vault.js', 'keystore.js', 'learn.js'].map(read).join('\n');
  assert.doesNotMatch(runtime, /googleapis|accounts\.google|oauth|identity\.|chrome\.cookies|document\.cookie|sendBeacon|WebSocket|XMLHttpRequest|console\.|localStorage|sessionStorage/i);
  // Only the service worker reaches the network, and only Gmail's feed.
  for (const name of ['content.js', 'popup.js', 'preferences.js', 'vault.js', 'keystore.js', 'learn.js']) {
    assert.doesNotMatch(read(name), /fetch\(/, name);
  }
  assert.match(read('otp.js'), /https:\/\/mail\.google\.com\/mail\/u\/\$\{index\}\/feed\/atom\//);
  // The page script never touches extension storage; the vault key stays in
  // extension pages and the service worker.
  assert.doesNotMatch(read('content.js'), /storage\.|indexedDB/);
  assert.doesNotMatch(read('popup.html'), /<input|<form/i);
});
