// Holds the vault's AES-GCM key in the extension's IndexedDB. The key is
// created non-extractable, so its raw bytes can never be read back out, even by
// the extension. Only extension pages and the service worker can use it.

import { createVault } from './vault.js';

const DB_NAME = 'erp-auto-login';
const STORE = 'keys';
const KEY_ID = 'vault';

function promised(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function openDb() {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  return promised(request);
}

async function storedKey(db) {
  return promised(db.transaction(STORE).objectStore(STORE).get(KEY_ID));
}

async function loadOrCreateKey() {
  const db = await openDb();
  try {
    const existing = await storedKey(db);
    if (existing) return existing;
    const key = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
    );
    const tx = db.transaction(STORE, 'readwrite');
    // add() rather than put(): if another extension page created a key first,
    // keep that one, so data it already sealed stays readable.
    tx.objectStore(STORE).add(key, KEY_ID);
    const added = await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve(true);
      tx.onabort = () => (tx.error?.name === 'ConstraintError' ? resolve(false) : reject(tx.error));
    });
    return added ? key : storedKey(db);
  } finally {
    db.close();
  }
}

let keyPromise = null;
function vaultKey() {
  keyPromise ??= loadOrCreateKey().catch((err) => {
    keyPromise = null;
    throw err;
  });
  return keyPromise;
}

export function browserVault() {
  return createVault({
    storage: chrome.storage.local,
    getKey: vaultKey,
    withLock: (fn) => navigator.locks.request('erp-auto-login-vault', fn),
  });
}
