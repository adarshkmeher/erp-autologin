# Chrome Web Store listing for 2.0.0

Prepared for review. Nothing has been uploaded. The [existing listing](https://chromewebstore.google.com/detail/iit-kgp-erp-auto-login/pgchpimfhjnpjmdpkpknedbceilhcblj) showed 1.4.1 on 14 December 2026. This build reads the OTP from the Gmail signed in to the browser instead of the Gmail API. Use the same item for an update so existing installations can run the migration.

## Store copy

**Name**

ERP Auto Login

**Summary**

Signs you in to IIT Kharagpur ERP: fills in your saved details and reads the OTP from the Gmail signed in to your browser.

**Description**

Sign in to ERP without typing anything.

ERP Auto Login signs you in to the IIT Kharagpur student portal. It enters your roll number, password and security answer, asks ERP for an OTP, reads the code from the ERP mail in your Gmail and finishes the sign-in.

Getting started

1. Sign in to Gmail in this browser with the account that receives ERP mail. Several signed-in accounts are fine: the extension finds the one that gets the OTP.
2. Pin ERP Auto Login and select Open ERP.
3. Sign in on ERP once by hand: roll number, password, security answer, then Get OTP. When ERP sends the OTP, your details are saved and the OTP is read from Gmail.
4. ERP asks one of three security questions. Each answer is saved the first time you type it.

Next time, open ERP and the extension signs you in. Turn automatic sign-in off at any time in Settings.

Privacy and settings

Your roll number, password and security answers stay on this device, encrypted with a key the browser keeps for this extension. To read the OTP, the extension opens the Gmail feed of the accounts signed in to this browser and takes the code from ERP’s mail. It needs no Google sign-in prompt and no Gmail API permission. Other mail is read in memory only, never stored or sent. It uses no analytics. Open Settings to remove your saved details or reset everything.

Upgrading from version 1? Your saved details are kept. The extension no longer uses the Gmail API, so you can remove its old access in your Google Account.

Supports only the IIT Kharagpur ERP at erp.iitkgp.ac.in. This is an independent tool, unaffiliated with IIT Kharagpur. Screenshots show local demo data.

## Developer dashboard notes

- **Language** English. **Category** Productivity, Tools.
- **Single purpose** Sign IIT Kharagpur students in to ERP with their saved details and the OTP that ERP mails them.
- **Storage** The extension saves the roll number, password, security answers and the Gmail address that received the last OTP, encrypted with AES-GCM under a non-extractable key in IndexedDB, plus two boolean preferences. Session storage, cleared when the browser closes, keeps the account and message ID of the last 20 OTP mails entered and which tabs have an unfinished sign-in.
- **Site access** The top-level page script runs on four paths at https://erp.iitkgp.ac.in, including their query variants. On the sign-in page it fills in the form, requests the OTP and submits it. When the user selects Get OTP by hand and ERP sends an OTP, it saves the details on the form and enters that OTP. Host access to https://mail.google.com lets the service worker read the Atom feed of the Gmail accounts signed in to the browser, to find ERP’s OTP mail.
- **Remote code** None. All runtime code, the font and visual assets are local. No analytics, developer backend, Google API or external login service is used by the extension.
- **Data practices** Review the current form against [the implemented policy](../site/privacy/index.html). The extension stores authentication information (roll number, password, security answers) locally, encrypted, and reads the subject of ERP’s OTP mail. Nothing leaves the device except requests to ERP and to Gmail’s own feed, sent by the browser with its own session. Avoid copying disclosures for version 1.4.
- **URLs to verify before submission** The repository previously used `https://erp.tryclarity.in/`, `/privacy` and `/terms`. Confirm control and serve the correct policies before entering public URLs. Verify a working support channel with the publisher. Never submit localhost addresses.

## Reviewer instructions

Open the toolbar popup and check the IIT Kharagpur destination. Select Open ERP. The portal shows its own sign-in form if you have no session. You can also choose Check current tab on an unrelated page, inspect the privacy explanation, or reset everything without signing in.

Use an institution-approved test account for authenticated review, with its mailbox signed in to Gmail in the same browser. Sign in by hand once and select Get OTP. After ERP sends the OTP, the extension saves the details, reads the OTP and signs in. Sign out, open ERP again and watch the extension sign in. Check Settings to remove the saved details. Never include credentials or codes in review notes or recordings. The fixture and demo are separate from the uploaded ZIP.

## Assets

| File | Pixels | Content |
| --- | --- | --- |
| [Store icon](store-icon-128.png) | 128 × 128 | Extension mark |
| [Screenshot 1](screenshot-1-return.png) | 1280 × 800 | Saved portal |
| [Screenshot 2](screenshot-2-setup.png) | 1280 × 800 | Portal confirmation |
| [Screenshot 3](screenshot-3-verification.png) | 1280 × 800 | OTP guidance, empty field |
| [Screenshot 4](screenshot-4-dashboard.png) | 1280 × 800 | Verified demo dashboard |
| [Screenshot 5](screenshot-5-settings.png) | 1280 × 800 | Settings and removal |
| [Small promo](promo-small-440x280.png) | 440 × 280 | Brand and campus |
| [Marquee](promo-marquee-1400x560.png) | 1400 × 560 | Brand and campus |

Image formats follow the [Chrome Web Store image guide](https://developer.chrome.com/docs/webstore/images). Prepare only the store ZIP, not the development ZIP or the handoff bundle, for the upload field.
