# IIT KGP ERP Auto Login

A Chrome extension that signs in to <https://erp.iitkgp.ac.in/> for you. When the
login page opens it fills the roll number, waits for the security question,
fills the password and the matching answer, presses **Get OTP**, reads the OTP
from Gmail and presses **Log In**.

## Install

1. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**
   and pick this folder.
2. The extension ID is fixed by the `key` in `manifest.json`:
   `imalkfgeaongekaakhljhfnmgpkikaab`.

## Google OAuth client

The extension reads the OTP mail through the Gmail API with the read-only scope
`gmail.readonly`. A client ID is already built in (`DEFAULT_CLIENT_ID` in
`otp.js`), so the steps below are only needed to use a different Google Cloud
project. The Gmail address must be a test user of whichever project is used.

1. In Google Cloud Console create a project and enable the **Gmail API**.
2. Configure the OAuth consent screen (External, Testing) and add the Gmail
   address that receives the ERP OTP as a test user.
3. Create an OAuth client of type **Web application** with this authorised
   redirect URI:
   `https://imalkfgeaongekaakhljhfnmgpkikaab.chromiumapp.org/`
4. Paste the client ID into the extension's settings page. No client secret is
   used.

## Setup

Click the extension's toolbar icon. The settings page shows two steps:

1. **Log in to ERP once.** Press **Open ERP login** and log in by hand. When
   ERP accepts the password and security answer and sends the OTP, the
   extension saves the roll number, password, question and answer. ERP asks
   one of three questions at random; each new one is saved the first time you
   answer it by hand.
2. **Connect Gmail.** Press **Connect Gmail** (in settings, or on the ERP
   login page right after step 1) and pick the account that gets the ERP OTP.
   The address is saved from Google, so you never type it.

**Advanced** on the settings page still lets you type or change
everything, plus the OAuth client ID and Gmail search, and has **Test Gmail**.

## How it behaves

- It runs once per page load, and at most one automatic attempt every 2 minutes,
  so a failed login cannot loop and flood you with OTPs. The status card in the
  bottom-right corner has a **Try again** button.
- If ERP asks a question with no saved answer, it fills the roll number and
  password and waits for you to type the answer and press **Get OTP**. The
  answer is saved once ERP sends the OTP.
- If the saved password or answer stops working, correct it on the login page
  and press **Get OTP**: the new value replaces the old one.
- Untick the checkbox in settings to switch it off (for example before logging
  out, since the logout lands on the login page).
- The roll number, password, security questions and answers, and Gmail address
  are sealed with AES-GCM before they go into `chrome.storage.local`
  (`vault.js`). The key is a non-extractable WebCrypto key in the extension's
  IndexedDB (`keystore.js`). Plain-text data from version 1.0.0 is moved into
  the vault on first read. Content scripts cannot reach the key, so the login
  page asks the background worker for the details. Settings stay in plain
  `chrome.storage.local` of this Chrome
  profile.

## Tests

    node --test otp.test.mjs vault.test.mjs learn.test.mjs

## Chrome Web Store

`tool/package.sh` runs the tests and builds `dist/erp-auto-login-<version>.zip`
for upload. `store/LISTING.md` has the listing text and the steps before upload.
