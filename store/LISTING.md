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

## Developer dashboard

Field by field, in dashboard order. Text in a box is ready to paste.

### Package

Upload `dist/erp-auto-login-2.0.0.zip` to the existing item. Never upload the development ZIP. The name, summary, version and icons come from its manifest.

Version 1.4 asked for host access to `erp.iitkgp.ac.in` and `gmail.googleapis.com`. Version 2 asks for `mail.google.com` instead. Chrome treats that as a new permission and [asks existing users to accept it or keep the extension disabled](https://developer.chrome.com/docs/webstore/update). Review can take longer when [each requested permission must be checked](https://developer.chrome.com/docs/webstore/review-process).

### Store listing

- **Description** The text above.
- **Category** Productivity, Tools. **Language** English.
- **Store icon** [store-icon-128.png](store-icon-128.png).
- **Screenshots** The five 1280 × 800 images under Assets, in order.
- **Small promo tile** [promo-small-440x280.png](promo-small-440x280.png). **Marquee** [promo-marquee-1400x560.png](promo-marquee-1400x560.png).
- **Video** None. [LAUNCH.md](LAUNCH.md) still describes the earlier preview.
- **Homepage URL** `https://erp.tryclarity.in/`, once version 2 of the site is published there. **Support URL** A support channel the publisher controls.
- **Mature content** Off.

### Privacy practices

**Single purpose description**

```text
Signs IIT Kharagpur students in to the ERP portal (erp.iitkgp.ac.in): it fills in their saved roll number, password and security answer, requests the OTP and enters the OTP that ERP emails to them, read from the Gmail account signed in to the browser.
```

**storage justification**

```text
Stores the student's ERP roll number, password, security questions and answers and the Gmail address that receives ERP's OTP mail, encrypted with AES-GCM under a non-extractable key, plus two on/off settings. Session storage, cleared when the browser closes, keeps the IDs of the last 20 OTP mails entered, so that one code is never entered twice, and which tabs have a sign-in in progress. Nothing is synced or sent to the developer.
```

**Host permission justification**

```text
https://mail.google.com/*: the background worker requests the Gmail Atom feed (mail.google.com/mail/u/N/feed/atom) of each account signed in to the browser, using the browser's existing Gmail session, to read the OTP from ERP's own mail (sender erpkgp@adm.iitkgp.ac.in). It uses only those entries, never opens full messages and never changes the mailbox. No Google API, OAuth or identity permission is used.

Content script on erp.iitkgp.ac.in (sign-in, session-expiry and two dashboard paths only): on the ERP sign-in page it fills in the saved details, answers the security question ERP shows, selects Get OTP and submits the OTP. On the dashboard paths it only checks that sign-in finished.
```

**Remote code** No, I am not using remote code. All scripts, the font and images are in the package.

**Data usage** Version 2 handles the following, and the [user data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) requires disclosure even of data kept only on the device.

| Checkbox | Tick | What the extension handles |
| --- | --- | --- |
| Personally identifiable information | Yes | Roll number and the Gmail address that receives ERP mail |
| Health information | No | |
| Financial and payment information | No | |
| Authentication information | Yes | ERP password, security answers and the OTP |
| Personal communications | Yes | Sender, subject and preview of recent unread mail in the Gmail feed, discarded except for ERP's OTP |
| Location | No | |
| Web history | No | |
| User activity | No | It reacts to one click, on ERP’s Get OTP button, and logs nothing |
| Website content | Yes | The security question and form on the ERP sign-in page |

Tick all three certifications: no sale or transfer of user data to third parties outside the approved use cases, no use or transfer unrelated to the single purpose, and no use for creditworthiness or lending. They are true for this build.

**Privacy policy URL** `https://erp.tryclarity.in/privacy/`, only after `site/` is published there. On 14 December 2026 that address still showed the version 1.4.1 policy for Gmail API access, which doesn't match this build.

### Distribution

Free. Public. All regions, or India only if the publisher prefers. Don't publish a test build as a separate public item: test items need "DEVELOPMENT BUILD" or "BETA" in the name and description.

## Reviewer instructions

Paste into **Test instructions**. ERP accounts exist only for IIT Kharagpur students and staff. Arrange an institution-approved test account before submission if possible, and never put credentials or codes in review notes or recordings.

```text
ERP Auto Login works only on the IIT Kharagpur ERP (erp.iitkgp.ac.in), whose accounts are restricted to the institute.

Without an account: open the toolbar popup and select Open ERP. ERP shows its own sign-in form and the popup says "Sign in once by hand". The extension reads no mail until Get OTP is selected on ERP, and saves nothing until ERP accepts the details and sends an OTP. Open Settings to see "Sign in automatically", "Open in a new tab", "Remove saved details" and "Reset everything". On any other site, "Check current tab" shows "Unsupported portal".

With an ERP account: sign in to the account's Gmail at mail.google.com in the same browser. On ERP, enter the roll number, password and security answer, then select Get OTP. When ERP sends the OTP, the extension saves the details encrypted on the device, reads the OTP from ERP's mail in Gmail and submits it. Log out, select Open ERP again and the extension signs in without typing. Remove the saved details in Settings.
```

## Assets

| File | Pixels | Content |
| --- | --- | --- |
| [Store icon](store-icon-128.png) | 128 × 128 | Extension mark |
| [Screenshot 1](screenshot-1-return.png) | 1280 × 800 | Saved details: roll number, answers, OTP mail |
| [Screenshot 2](screenshot-2-setup.png) | 1280 × 800 | Sign in once by hand |
| [Screenshot 3](screenshot-3-verification.png) | 1280 × 800 | Sign-in page while the OTP is read from Gmail |
| [Screenshot 4](screenshot-4-dashboard.png) | 1280 × 800 | Demo dashboard and Signed in |
| [Screenshot 5](screenshot-5-settings.png) | 1280 × 800 | Settings and removal |
| [Small promo](promo-small-440x280.png) | 440 × 280 | Brand and campus |
| [Marquee](promo-marquee-1400x560.png) | 1400 × 560 | Brand and campus |

Image formats follow the [Chrome Web Store image guide](https://developer.chrome.com/docs/webstore/images). Prepare only the store ZIP, not the development ZIP or the handoff bundle, for the upload field.
