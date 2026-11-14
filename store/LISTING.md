# Chrome Web Store listing

Everything to paste into the Chrome Web Store Developer Dashboard
(<https://chrome.google.com/webstore/devconsole>) for **IIT KGP ERP Auto Login**.

Build the upload with `tool/package.sh`. It writes `dist/erp-auto-login-<version>.zip`.

## Before the first upload

1. **Developer account.** Register once (US$5 fee) and verify the contact email.
   Declare yourself a **non-trader** (you do not sell anything).
2. **Gmail scope.** `gmail.readonly` is a *restricted* Google scope. While the
   OAuth consent screen is in **Testing**, only the test users listed there
   (at most 100) can connect Gmail. Everyone else gets "Access blocked".
   To let anyone use it, the Google Cloud project needs OAuth verification for
   a restricted scope, which includes a yearly third-party security assessment
   (CASA). Until then, publish as **Unlisted** or **Private** and add each user
   as a test user.
3. **Extension ID.** The store rejects a manifest with a `key` field, so
   `tool/package.sh` removes it. The store then gives the extension a new ID.
   After the first upload, copy the new ID from the dashboard and add this
   redirect URI to the OAuth client in Google Cloud Console
   (APIs & Services → Credentials → the Web client):
   `https://<new-id>.chromiumapp.org/`
   Without it, "Connect Gmail" fails with `redirect_uri_mismatch` for store
   installs. Keep the old URI for the unpacked developer copy.
   Optional: to give the unpacked copy the store ID too, copy the public key
   from the dashboard's **Package** tab into `key` in `manifest.json`.
4. **OAuth consent screen.** Set the home page to `https://erp.tryclarity.in/`,
   the privacy policy to `https://erp.tryclarity.in/privacy` and the terms to
   `https://erp.tryclarity.in/terms`.

## Package tab

Upload `dist/erp-auto-login-1.1.0.zip`.

## Store listing tab

**Name** (from the manifest): IIT KGP ERP Auto Login

**Summary** (from the manifest, 78 of 132 characters):
Fills the IIT Kharagpur ERP login form, reads the OTP from Gmail and signs in.

**Description:**

```
Signing in to the IIT Kharagpur ERP takes a roll number, a password, a security question and an OTP from your mail. This extension does all of it for you.

When the ERP login page opens, the extension:
• fills in your roll number and password;
• answers the security question that ERP asks, from the answers you saved;
• presses "Get OTP", finds the OTP mail in your Gmail and reads the code;
• types the OTP and presses "Log In".

Safe by design
• It tries at most once every 2 minutes, so a failed login never floods you with OTPs. A "Try again" button lets you retry by hand.
• If ERP asks a question you have not answered yet, it stops and adds that question to the settings page.
• You can switch automatic login off at any time with one checkbox.

Your data stays with you
• Your ERP details are stored only in your own Chrome profile, encrypted with AES-GCM.
• Gmail access is read-only and is used only to find the ERP OTP mail. You can change the Gmail search on the settings page.
• No server, no analytics, no tracking. Nothing is sold or shared.

Set up
1. Click the extension icon to open its settings.
2. Enter your roll number, ERP password, your three security questions with their answers, and your Gmail address. Press Save.
3. Press "Connect Gmail" and allow read-only access.
4. Press "Find latest OTP mail" to check that it finds an ERP OTP mail.

Your ERP details are encrypted (AES-GCM) in your Chrome profile. Anyone who can use your Chrome profile can still use the extension to sign in as you, so do not use it on a shared or public computer.

This is an unofficial tool. IIT Kharagpur and the ERP team did not make it and do not support it.

Privacy policy: https://erp.tryclarity.in/privacy
Terms of service: https://erp.tryclarity.in/terms
```

**Category:** Productivity → Tools

**Language:** English

**Graphic assets** (all in `store/`):

| Field | File | Size |
|---|---|---|
| Store icon | `store-icon-128.png` | 128 × 128 |
| Screenshot 1 | `screenshot-1-settings.png` | 1280 × 800 |
| Screenshot 2 | `screenshot-2-how-it-works.png` | 1280 × 800 |
| Small promo tile | `promo-small-440x280.png` | 440 × 280 |
| Marquee promo tile (optional) | `promo-marquee-1400x560.png` | 1400 × 560 |

**Official URL:** `https://erp.tryclarity.in` (verified in Google Search
Console with the same Google account as the developer account).

**Homepage URL:** `https://erp.tryclarity.in/`

**Support URL:** `https://erp.tryclarity.in/` (or a support email or GitHub
issues page, if you have one).

**Mature content:** No.

## Privacy practices tab

**Single purpose:**

```
Sign the user in to the IIT Kharagpur ERP (erp.iitkgp.ac.in) automatically: fill the login form with the user's saved details, read the sign-in OTP from the user's Gmail, and submit the form.
```

**Permission justifications:**

`storage`:
```
Stores the user's ERP roll number, password, security questions and answers, and Gmail address in chrome.storage.local, encrypted with AES-GCM (256-bit, non-extractable WebCrypto key), so the extension can fill the ERP login form. Also stores settings (on/off, Gmail search, OAuth client ID, time of last attempt) in chrome.storage.local, and the short-lived Gmail access token in chrome.storage.session.
```

`unlimitedStorage`:
```
Keeps the encryption key for the user's saved ERP details in the extension's IndexedDB safe from eviction under storage pressure. If Chrome evicted the key, the encrypted details could no longer be read. The extension stores only a few kilobytes.
```

`identity`:
```
Uses chrome.identity.launchWebAuthFlow to let the user sign in with Google and grant read-only Gmail access, which the extension needs to read the ERP sign-in OTP mail.
```

Host permission `https://erp.iitkgp.ac.in/*`:
```
The content script runs on the ERP login page (erp.iitkgp.ac.in/SSOAdministration/login.htm) to fill the roll number, password, security answer and OTP, and to press the login buttons.
```

Host permission `https://gmail.googleapis.com/*`:
```
Calls the Gmail API (read-only) to search for the ERP sign-in OTP mail and read the OTP from it. The search is set on the settings page; by default it matches only mail from erpkgp@adm.iitkgp.ac.in with the subject "OTP for Sign In".
```

**Remote code:** No, I am not using remote code. (All JavaScript is in the
package. The extension only fetches JSON data from the Gmail API.)

**Data usage — what the extension collects or uses** (tick these):

- Personally identifiable information (roll number, Gmail address)
- Authentication information (ERP password, security answers, Google access token)
- Personal communications (reads the ERP OTP mail in Gmail)

Leave the others unticked: health, financial and payment, location, web
history, user activity, website content.

**Certify all three:**

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** `https://erp.tryclarity.in/privacy`

## Distribution tab

- **Payments:** Free.
- **Visibility:** Unlisted until the Gmail scope is verified (see above), then Public.
- **Regions:** All regions (or India only).

## Test instructions tab (for the reviewer)

```
The extension only works with an IIT Kharagpur ERP account, which reviewers do not have. To see it work without an account:
1. Click the extension icon. The settings page opens.
2. Fill any values and press Save. They are stored in chrome.storage.local.
3. Open https://erp.iitkgp.ac.in/SSOAdministration/login.htm. A status box appears in the bottom-right corner and the roll number field is filled. Because the account does not exist, the login stops with the message "ERP did not return a security question. Check the roll number."
Gmail access is read-only. It runs the Gmail search set on the settings page, which by default matches only mail from erpkgp@adm.iitkgp.ac.in with the subject "OTP for Sign In", and reads the OTP from the newest match. The user can change this search.
```

## Review risks

- **Name.** "IIT KGP" is the name of a real institution. The description and
  privacy policy say the tool is unofficial, which the impersonation policy
  asks for. If a reviewer still objects, rename to something like
  "ERP Auto Login for IIT Kharagpur students".
- **Stored credentials.** Version 1.1.0 encrypts the roll number, password,
  security questions and answers, and Gmail address at rest with AES-GCM, as
  the User Data Policy FAQ (question 9) requires. Plain-text data from 1.0.0
  is moved into the encrypted vault on first read.
