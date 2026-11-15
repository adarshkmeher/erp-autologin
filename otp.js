// Pure helpers for pulling the OTP out of a Gmail API message. No chrome.* here
// so they can be run under node for tests.

export const DEFAULT_QUERY = 'from:erpkgp@adm.iitkgp.ac.in subject:"OTP for Sign In"';
// The extension's own OAuth client. Not a secret: the implicit OAuth flow uses
// the client ID only. Users never see or change it.
export const DEFAULT_CLIENT_ID = '991394530096-hg1jkjaofr360c4h78ra0r0p0as2sn3d.apps.googleusercontent.com';

function decodeBase64Url(data) {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function collectBodies(part, out) {
  if (!part) return;
  if (part.body?.data && /^text\/(plain|html)/.test(part.mimeType || '')) {
    let text = decodeBase64Url(part.body.data);
    if (part.mimeType.startsWith('text/html')) {
      text = text.replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
    }
    out.push(text);
  }
  (part.parts || []).forEach((p) => collectBodies(p, out));
}

export function messageText(message) {
  const headers = message.payload?.headers || [];
  const subject = headers.find((h) => h.name.toLowerCase() === 'subject')?.value || '';
  const bodies = [];
  collectBodies(message.payload, bodies);
  return [subject, message.snippet || '', ...bodies].join('\n');
}

export function messageHeader(message, name) {
  const headers = message.payload?.headers || [];
  return headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
}

// Prefer a number that follows the word "OTP"; fall back to a lone 6-digit number.
export function extractOtp(text) {
  const afterWord = text.match(/\bOTP\b[^0-9]{0,120}?(\d{4,8})\b/i);
  if (afterWord) return afterWord[1];
  const sixDigits = text.match(/(?<!\d)(\d{6})(?!\d)/);
  return sixDigits ? sixDigits[1] : null;
}
