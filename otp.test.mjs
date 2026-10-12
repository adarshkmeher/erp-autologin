import test from 'node:test';
import assert from 'node:assert/strict';
import { extractOtp, messageText } from './otp.js';

const b64url = (s) => Buffer.from(s).toString('base64url');

test('takes the number that follows the word OTP', () => {
  assert.equal(extractOtp('Dear 21EE10001, the OTP for sign in to ERP is 482913. Valid for 10 minutes.'), '482913');
});

test('reads the real ERP mail wording', () => {
  const text = 'OTP for Sign In in ERP Portal of IIT Kharagpur is 417324\nThe OTP for Sign In in ERP Portal of  IIT Kharagpur is    417324';
  assert.equal(extractOtp(text), '417324');
});

test('ignores earlier numbers such as a roll number or year', () => {
  assert.equal(extractOtp('IIT Kharagpur 2026\nYour OTP: 0471'), '0471');
});

test('falls back to a lone six digit number', () => {
  assert.equal(extractOtp('Use 135790 to sign in'), '135790');
  assert.equal(extractOtp('Ref 1234567890 only'), null);
});

test('returns null when there is no code', () => {
  assert.equal(extractOtp('Welcome to ERP'), null);
});

test('reads subject, snippet and nested html body', () => {
  const message = {
    snippet: 'snippet text',
    payload: {
      headers: [{ name: 'Subject', value: 'ERP sign in' }],
      mimeType: 'multipart/alternative',
      parts: [{
        mimeType: 'text/html',
        body: { data: b64url('<style>p{margin:123456px}</style><p>Your OTP is <b>907856</b></p>') },
      }],
    },
  };
  const text = messageText(message);
  assert.match(text, /ERP sign in/);
  assert.equal(extractOtp(text), '907856');
});
