export const HOME = 'https://erp.iitkgp.ac.in/IIT_ERP3/home.htm';
export const GMAIL = 'https://mail.google.com/mail/u/0/';
const preferenceKeys = ['enabled', 'newTab'];
// Data of older versions that nothing reads any more. The Google client and
// Gmail search went with the Gmail API in 2.0.0; "portal" was a 2.0.0 preview;
// "lastAttempt" timed the pause between OTP requests, gone in 2.0.0.
const obsoleteKeys = ['clientId', 'gmailQuery', 'portal', 'lastAttempt'];

export function preferences(data) {
  return {
    enabled: data.enabled !== false,
    newTab: data.newTab !== false,
  };
}

export function choices(data) {
  if (typeof data?.enabled !== 'boolean' || typeof data?.newTab !== 'boolean') {
    throw new Error('Invalid preferences');
  }
  return { enabled: data.enabled, newTab: data.newTab };
}

export async function readPreferences(local) {
  return preferences(await local.get(preferenceKeys));
}

async function cleanLocal(local) {
  // Read only the switches. The vault and its key stay untouched: they hold
  // the user's ERP details.
  const data = await local.get(preferenceKeys);
  const invalid = preferenceKeys.filter(key => key in data && typeof data[key] !== 'boolean');
  await local.remove([...obsoleteKeys, ...invalid]);
}

// Idempotent across upgrades and worker restarts. Give each step a chance even
// if another fails.
export async function migrate(storage) {
  const jobs = await Promise.allSettled([
    // Content scripts reach the vault only through the service worker.
    storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }),
    cleanLocal(storage.local),
    // The Gmail API token of 1.x.
    storage.session.remove('token'),
  ]);
  if (jobs.some(job => job.status === 'rejected')) throw new Error('Cleanup incomplete');
}
