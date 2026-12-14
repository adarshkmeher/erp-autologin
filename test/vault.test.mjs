import test from 'node:test';
import assert from 'node:assert/strict';
import { createVault, seal, unseal, VAULT_KEY, VaultError } from '../vault.js';

const newKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

function fakeStorage(initial = {}) {
  const data = structuredClone(initial);
  return {
    data,
    async get(keys) {
      return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, structuredClone(data[k])]));
    },
    async set(items) { Object.assign(data, structuredClone(items)); },
    async remove(keys) { keys.forEach((k) => delete data[k]); },
  };
}

function vaultWith(storage, key) {
  let chain = Promise.resolve();
  const withLock = (fn) => {
    const run = chain.then(fn);
    chain = run.catch(() => {});
    return run;
  };
  return createVault({ storage, getKey: async () => key, withLock });
}

const secrets = {
  userId: '21EE10001', password: 'hunter2', gmailUser: 'me@example.com',
  qa: [{ q: 'First school', a: 'DPS' }],
};

test('seal and unseal round-trip, with a fresh IV each time', async () => {
  const key = await newKey();
  const a = await seal(key, secrets);
  const b = await seal(key, secrets);
  assert.notEqual(a.iv, b.iv);
  assert.deepEqual(await unseal(key, a), secrets);
});

test('stored vault holds no plain-text secret', async () => {
  const storage = fakeStorage();
  await vaultWith(storage, await newKey()).write(secrets);
  const raw = JSON.stringify(storage.data);
  for (const value of ['21EE10001', 'hunter2', 'me@example.com', 'DPS', 'First school']) {
    assert.ok(!raw.includes(value), `${value} found in storage`);
  }
});

test('a tampered vault does not decrypt', async () => {
  const key = await newKey();
  const box = await seal(key, secrets);
  const bytes = Uint8Array.from(atob(box.data), (c) => c.charCodeAt(0));
  bytes[0] ^= 1;
  box.data = btoa(String.fromCharCode(...bytes));
  await assert.rejects(unseal(key, box));
});

test('moves plain-text data from version 1.0.0 into the vault', async () => {
  const storage = fakeStorage({ ...secrets, enabled: true, gmailQuery: 'q' });
  const vault = vaultWith(storage, await newKey());
  assert.deepEqual(await vault.read(), secrets);
  assert.deepEqual(Object.keys(storage.data).sort(), ['enabled', 'gmailQuery', VAULT_KEY]);
  assert.deepEqual(await vault.read(), secrets);
});

test('a vault sealed with a lost key gives a clear error', async () => {
  const storage = fakeStorage();
  await vaultWith(storage, await newKey()).write(secrets);
  await assert.rejects(vaultWith(storage, await newKey()).read(), VaultError);
});

test('empty storage reads as empty secrets', async () => {
  assert.deepEqual(await vaultWith(fakeStorage(), await newKey()).read(),
    { userId: '', password: '', qa: [], gmailUser: '' });
});

test('concurrent updates do not lose a question', async () => {
  const storage = fakeStorage();
  const vault = vaultWith(storage, await newKey());
  await vault.write(secrets);
  const add = (q) => vault.update((s) => ({ ...s, qa: [...s.qa, { q, a: '' }] }));
  await Promise.all([add('Pet name'), add('Birth city')]);
  assert.deepEqual((await vault.read()).qa.map((item) => item.q), ['First school', 'Pet name', 'Birth city']);
});
