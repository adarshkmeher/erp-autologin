# ERP Auto Login

An independent Manifest V3 extension for IIT Kharagpur students. **Version 2.0.0 is an unpublished developer preview.** The [existing Chrome Web Store listing](https://chromewebstore.google.com/detail/iit-kgp-erp-auto-login/pgchpimfhjnpjmdpkpknedbceilhcblj) offered version 1.4.1 on 14 December 2026. That version reads the OTP through the Gmail API with an OAuth consent screen. Version 2 reads it from the Gmail already signed in to the browser, with no Google API. The landing page labels both builds and links directly to the listing.

## Try version 2

1. Use desktop Chrome 130 or later. For testing, use a fresh profile without an older copy of the extension.
2. Download the [development ZIP](site/downloads/erp-auto-login-2.0.0-dev.zip) and unzip it. In `chrome://extensions`, enable **Developer mode** and select **Load unpacked**. Pick the extracted folder containing `manifest.json`. Keep the folder in place. See [Chrome’s guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world).
3. Sign in to Gmail at `mail.google.com` in the same browser profile, with the account that receives ERP’s OTP mail. Other signed-in accounts can stay.
4. Pin the extension. Select **Open ERP**. Sign in once by hand: roll number, password and security answer, then **Get OTP**. When ERP sends the OTP, the extension saves these details in an encrypted vault, reads the OTP from Gmail and submits.
5. On a future visit select **Open ERP**. The extension fills in your details, answers the security question, selects **Get OTP**, reads the new OTP from Gmail and submits. A card on the page shows each step.
6. If ERP asks a security question it hasn’t seen or refuses your password, answer or correct it by hand once. The extension saves the new value when ERP accepts it.

The popup lists the saved roll number, how many of ERP’s three security answers are saved, and the Gmail address the OTP came from. The gear opens Settings: **Sign in automatically**, **Open in a new tab**, **Remove saved details** (keeps the switches) and **Reset everything**. Neither removal signs you out of ERP or Gmail. After installation or an update, reload any open ERP tabs.

### Reading the OTP

The service worker requests `https://mail.google.com/mail/u/N/feed/atom/%5Eall` for each signed-in account slot, `N` from 0 to 5, with the browser’s Gmail cookies. The feed’s title holds the account address. A slot past the last account redirects to `u/0`, which ends the scan. ERP mail can skip the inbox, so the feed reads All Mail. It lists the newest 20 unread messages.

Only entries from `erpkgp@adm.iitkgp.ac.in` with “OTP” in the subject count. The code must be newer than the OTP request, less 5 minutes for clock skew, and not one already used. When several accounts are signed in, every account is scanned. The account that received the OTP is saved and read first next time. [otp.js](otp.js) holds the parser. The content script polls every 3 seconds for up to 90 seconds.

Every **Get OTP** is read, whether the extension or you select it. When you select it by hand, the OTP mails already in Gmail at that moment are set aside. A mail that arrives in the same second still counts as new. The extension remembers the OTP mails it has entered until the browser closes, and never enters one twice. There is no wait between OTP requests. If ERP refuses an OTP the extension requested or entered, the extension doesn’t start another automatic sign-in in that tab until you select **Try again** or reach the dashboard. If no Gmail account is signed in, the extension doesn’t request an OTP and offers **Sign in to Gmail** instead.

## Scope and evidence

Only the HTTPS origin `erp.iitkgp.ac.in` is supported. The [manifest](manifest.json) registers the top frame of four paths, with and without queries. The script also checks the exact origin and path. The repository’s original manifest and login code at commit `8aff741` identify this portal, its login form and its OTP control. No institution or subdomain is inferred from a page title.

| Path | Evidence and behavior |
| --- | --- |
| [Protected home](https://erp.iitkgp.ac.in/IIT_ERP3/home.htm) | The signed-out live check follows this path to the normal ERP login form. All launches use this fixed address. A bare login URL can return a different page. |
| [Sign-in](https://erp.iitkgp.ac.in/SSOAdministration/login.htm) | `#loginForm`, `#user_id`, `#password`, `#question` and `#answer` (read-only until ERP loads the question on user ID blur), `#getotp` and `#email_otp1` (read-only until ERP sends the OTP). ERP reports errors in a SweetAlert2 dialog. |
| [Session expiry](https://erp.iitkgp.ac.in/SSOAdministration/logoutmsg.htm) | Public expiry notice. A visible session-expiry dialog also takes precedence over a dashboard. |
| [ERP application root](https://erp.iitkgp.ac.in/IIT_ERP3/) and protected home | Both are tested locally as possible dashboard routes. See the [public ERP integration’s home route](https://pkg.go.dev/github.com/metakgp/iitkgp-erp-login-go#pkg-constants) and [IIT Kharagpur’s student guide, page 26](https://student.iitkgp.ac.in/docs/UGAdmManual2024.pdf#page=26) for the dashboard controls. Authenticated live markup is unverified. |

Sign-in requires a supported dashboard path, visible **Logout** and a second visible navigation control such as **Home**, **Academic** or **Switch Login**, with no login or verification form. The popup checks the current top frame again before saving. It never infers success from a stored choice, redirect or OTP request. A page it cannot verify gets a neutral message. The popup reports what is visible now. Only ERP can confirm whether a previously loaded tab still has a valid session. Reopening protected home triggers that check.

## Data and permissions

- **Permissions** are `storage` and the host `https://mail.google.com/*`, for the Gmail feed. No identity, OAuth client, cookies, tabs, scripting or unlimited storage. The page CSP allows `connect-src https://mail.google.com/mail/` only. The static [content script](content.js) runs on four ERP paths. See [Chrome’s host permissions](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions#host-permissions).
- **Saved details** are the roll number, password, security questions and answers, and the Gmail address that receives ERP mail. [vault.js](vault.js) seals them with AES-GCM under a non-extractable key in IndexedDB ([keystore.js](keystore.js)). Local storage also holds the two switches. Session storage, cleared when the browser closes, holds the keys (account and message ID) of the last 20 OTP mails entered and the tabs where a sign-in hasn’t finished. Storage access is limited to trusted extension contexts. The content script talks only to the service worker. No analytics, sync or developer backend.
- **Learning** happens when you select **Get OTP** by hand and ERP confirms the OTP was sent. [learn.js](learn.js) merges the values typed on the page into the vault, and the extension then reads that OTP from Gmail. A vault the browser can no longer decrypt is replaced on the next manual sign-in.
- **Upgrade** runs on worker startup, installation, update and first use. [Migration code](preferences.js) keeps the vault and the on/off switch. It removes the old Gmail API settings (`clientId`, `gmailQuery`, `portal`), the last OTP request time and the session access token. If loading fails, close older extension pages and click **Retry**.
- The development ZIP preserves the repository’s original [public development key](https://developer.chrome.com/docs/extensions/reference/manifest/key) and ID `imalkfgeaongekaakhljhfnmgpkikaab`. The store ZIP omits the key. Only an update under the **same extension ID** can clean the old installation. Remove any unused separate copy. Version 2 no longer uses the old Gmail API authorization. Revoke it in [Google Account connections](https://myaccount.google.com/connections).

## Build and verify

Use Node.js 24, npm, Python 3, Bash and `unzip`. The extension itself has no runtime dependencies. Build from the repository root.

```sh
npm ci
npx playwright install chromium
npm run check
```

| Command | Result |
| --- | --- |
| `npm test` | Manifest, data handling, preference migration, cleanup failures, artwork, listing and timed captions |
| `npm run package` or `tool/package.sh` | Syntax and unit checks, deterministic allowlisted store and development ZIPs, manifest and asset validation, updated site download |
| `npm run test:browser` | Packaged action popup and page flows in Chrome for Testing with fresh profiles: manual sign-in that saves details, automatic sign-in with two fixture Gmail accounts, Get OTP selected again, a refused OTP, Gmail signed out, new question, changed password, restart and same-ID upgrade |
| `npm run test:site` | Loopback preview, responsive screenshots in `dist/preview/`, demo, download, links, keyboard interaction and axe scans |
| `npm run test:public` | Optional online signed-out smoke check. Uses public ERP GET requests only. No password or verification submission. |
| `npm run demo` | Windowed Chrome for Testing with the development ZIP and a labeled offline fixture. Pin the extension and choose Open ERP. Close the window to discard the profile. |
| `npm run capture` then `npm run store` | Recapture popup and demo images, then render the five listing screenshots and two promotional images |
| `npm run kit` | Rebuild both packages and bundle the release materials with a SHA-256 inventory |
| `npm run preview` | Serve only the static site and development ZIP on loopback, default port 4173 |

The fixture intercepts requests for the real portal paths and the Gmail feed inside an isolated browser with DNS disabled. It uses a sample student, fake Gmail accounts, no external server and no real account. The ZIP contains no fixture code. The tests open the Chrome action via `chrome.action.openPopup()`, use real pointer input, exercise the in-page shortcut and check the installed extension in `chrome://extensions`.

### Preview routes

[Home](http://127.0.0.1:4173/) · [Demo](http://127.0.0.1:4173/#demo) · [Setup](http://127.0.0.1:4173/#how) · [Supported portals](http://127.0.0.1:4173/#portals) · [Install](http://127.0.0.1:4173/#install) · [Developer preview](http://127.0.0.1:4173/#preview) · [Privacy](http://127.0.0.1:4173/privacy/) · [Terms](http://127.0.0.1:4173/terms/)

### Handoff

- [Store upload](dist/erp-auto-login-2.0.0.zip), [unpacked development build](site/downloads/erp-auto-login-2.0.0-dev.zip) and [complete handoff kit](dist/erp-auto-login-2.0.0-kit.zip) generated by `npm run kit`
- [Listing and screenshot inventory](store/LISTING.md), [release gates](store/RELEASE.md), [55-second launch script](store/LAUNCH.md), [timed captions](store/launch.vtt) and [artwork notes](store/ARTWORK.md)
- [Verification record](store/VERIFICATION.md). A real student sign-in, OTP reading from a real Gmail session, authenticated dashboard, session reuse and expiry still require authorized live acceptance.

The static site root is `site/`. No script deploys it, submits a ZIP or changes the store listing.
