import assert from 'node:assert/strict';
import test from 'node:test';
import { migrate, readPreferences, choices } from '../preferences.js';

function storage(data, session) {
  return {
    session: { async remove(key) { delete session[key]; } },
    local: {
      async setAccessLevel({ accessLevel }) { this.accessLevel = accessLevel; },
      async get(keys) {
        assert.deepEqual(keys, ['enabled', 'newTab'], 'must not read the vault or other data');
        return Object.fromEntries(keys.filter(key => key in data).map(key => [key, data[key]]));
      },
      async remove(keys) { for (const key of [keys].flat()) delete data[key]; },
    },
  };
}

test('upgrade keeps the vault and cooldown, drops the Gmail API settings and token', async () => {
  const data = {
    enabled: false, lastAttempt: 1, vault: { v: 1 }, clientId: 'fixture', gmailQuery: 'fixture',
    portal: 'iit-kgp', newTab: 'true',
  };
  const session = { token: { value: 'fixture' } };
  const area = storage(data, session);
  await migrate(area);
  assert.deepEqual(data, { enabled: false, lastAttempt: 1, vault: { v: 1 } });
  assert.deepEqual(session, {});
  assert.equal(area.local.accessLevel, 'TRUSTED_CONTEXTS');
  assert.deepEqual(await readPreferences(area.local), { enabled: false, newTab: true });
});

test('migration is idempotent and keeps typed settings', async () => {
  const original = { enabled: true, newTab: false, vault: { v: 1 } };
  const data = { ...original };
  const area = storage(data, {});
  await migrate(area);
  await migrate(area);
  assert.deepEqual(data, original);
  assert.deepEqual(await readPreferences(area.local), { enabled: true, newTab: false });
});

test('a failed step is reported while the others still complete', async () => {
  const data = { clientId: 'fixture', vault: { v: 1 } };
  const area = storage(data, {});
  area.local.setAccessLevel = async () => { throw new Error('unsupported'); };
  await assert.rejects(migrate(area), /Cleanup incomplete/);
  assert.deepEqual(data, { vault: { v: 1 } });
});

test('settings writes allow only explicit switches, never arbitrary message fields', () => {
  assert.throws(() => choices({ enabled: 'yes', newTab: true }));
  assert.throws(() => choices({ enabled: true }));
  assert.deepEqual(choices({ enabled: false, newTab: true, password: 'fixture', vault: {} }),
    { enabled: false, newTab: true });
});
