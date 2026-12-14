// Encrypted store for the user's personal data: ERP roll number, password,
// security questions and answers, and Gmail address. They are kept in
// chrome.storage.local as one AES-GCM sealed object under the key "vault".
//
// No chrome.* or IndexedDB here, so the logic runs under node for tests.
// keystore.js wires it to the browser.

export const VAULT_KEY = 'vault';
// Fields that version 1.0.0 stored as plain text. They are moved into the vault.
export const SECRET_FIELDS = ['userId', 'password', 'qa', 'gmailUser'];

export class VaultError extends Error {}

const EMPTY = Object.freeze({ userId: '', password: '', qa: [], gmailUser: '' });

const toB64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export async function seal(key, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(value));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
  return { v: 1, iv: toB64(iv), data: toB64(data) };
}

export async function unseal(key, box) {
  if (box?.v !== 1) throw new VaultError('Unknown vault format.');
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(box.iv) }, key, fromB64(box.data),
  );
  return JSON.parse(new TextDecoder().decode(plain));
}

function normalizeSecrets(value) {
  return {
    userId: typeof value?.userId === 'string' ? value.userId : '',
    password: typeof value?.password === 'string' ? value.password : '',
    qa: Array.isArray(value?.qa) ? value.qa : [],
    gmailUser: typeof value?.gmailUser === 'string' ? value.gmailUser : '',
  };
}

// storage: chrome.storage.local (or a fake with get/set/remove).
// getKey: resolves to the AES-GCM CryptoKey.
// withLock: runs fn under a lock shared by every extension page.
export function createVault({ storage, getKey, withLock }) {
  async function write(secrets) {
    const box = await seal(await getKey(), normalizeSecrets(secrets));
    await storage.set({ [VAULT_KEY]: box });
    await storage.remove(SECRET_FIELDS);
  }

  async function readUnlocked() {
    const saved = await storage.get([VAULT_KEY, ...SECRET_FIELDS]);
    const legacy = SECRET_FIELDS.some((field) => field in saved);
    let secrets = { ...EMPTY };
    if (saved[VAULT_KEY]) {
      try {
        secrets = normalizeSecrets(await unseal(await getKey(), saved[VAULT_KEY]));
      } catch (err) {
        throw new VaultError(
          'The saved ERP details could not be decrypted. Sign in to ERP by hand once to save them again.',
          { cause: err },
        );
      }
    }
    if (legacy) {
      // Plain text left by version 1.0.0: move it into the vault.
      for (const field of SECRET_FIELDS) {
        if (field in saved) secrets[field] = saved[field];
      }
      secrets = normalizeSecrets(secrets);
      await write(secrets);
    }
    return secrets;
  }

  return {
    read: () => withLock(readUnlocked),
    write: (secrets) => withLock(() => write(secrets)),
    // Read, change and write back under one lock.
    update: (change) => withLock(async () => {
      const next = change(await readUnlocked());
      if (next) await write(next);
    }),
  };
}
