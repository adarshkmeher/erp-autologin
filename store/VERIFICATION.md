# ERP Auto Login 2.0.0 verification

> **Out of date.** This file describes the earlier preview that left the OTP to the student and had no Gmail access. Version 2.0.0 now saves ERP details and reads the OTP from the signed-in Gmail. Update this file, the launch captions and the store screenshots before any release.

Checked 14 December 2026 on Ubuntu with Node.js 24.21.0, Playwright 1.64.1 and Chrome for Testing 156.0.8078.4. The release is prepared locally. The [live Chrome Web Store item](https://chromewebstore.google.com/detail/iit-kgp-erp-auto-login/pgchpimfhjnpjmdpkpknedbceilhcblj) still lists 1.4.1 and describes Gmail access. Both install buttons link to that item. Version 2 has a separate download and demo.

## What was tested

| Scope | Result |
| --- | --- |
| Unit and release checks | 10 passed. Verified manifest scope, no credential handling, typed preferences, cleanup and retry, listing consistency, artwork sizes and the 55-second caption transcript. |
| Packaged extension | 23 checks passed in both headless and windowed Chrome on a virtual display. The tests unpacked the actual ZIPs in disposable profiles, opened the Chrome action popup, clicked its controls, opened it from the ERP tip, and used Chrome Extensions to check the development ID and pin the action. |
| Public ERP | Two signed-out checks passed. The protected home route reached the public sign-in form with its locked OTP field. The public expiry page showed Session expired. Storage stayed empty. Only GET requests were allowed. |
| Website | Five check groups passed. Two store links, 14 viewport widths from 320 to 1920 pixels, five demo slides, immediate reopening and reload of the demo deep link, mobile navigation, keyboard controls, FAQ, copy action, policy routes, local links and byte-identical ZIP download. No unexpected network resources or browser errors. |
| Accessibility | Automated axe checks reported no violations on 12 popup screens, the mobile and desktop landing page and demo dialog, privacy and terms. Manual assistive technology testing remains outside these checks. |
| Art and packaging | 11 source captures, five opaque 1280 × 800 listing screenshots, 440 × 280 and 1400 × 560 promos and a 128 × 128 store icon. Repeated builds produced the same extension ZIP hashes. |
| Development dependencies | `npm audit --audit-level=high` reported zero known vulnerabilities. No runtime packages are bundled. |

## What the local fixture proves

The offline fixture serves sample data on the intended routes in an isolated Chrome profile. It blocks external traffic and labels every screen **Local demo · Sample data**. The following results are specific to that fixture.

- A first visit opens normal sign-in. Chrome Password Manager filled only the username and password on the compatible sample form using a disposable dummy login. The extension did not read or submit the form.
- An editable OTP control triggered **Verification required**. The popup focused the empty field. A locked or disabled field did not trigger the prompt. No code was used. The demo verification button led to a dashboard.
- **Review portal** reopened the popup. **Save portal** needed fresh evidence of dashboard controls in the same tab. Hidden controls, an unrelated host, similar paths, a stale tab and missing dashboard navigation could not establish success. **Not now** dismissed the tip and saved nothing.
- A return with an active session reached the dashboard. Expiry, including a notice over an old dashboard, led back to sign-in. Restarting Chrome preserved the chosen switches and portal without retaining a signed-in state.
- Removing the portal kept both switches. Cancel preserved the previous state. Reset removed all local settings.
- A synthetic same-ID upgrade seeded the prototype data shapes in a disposable profile. Before opening the new popup, the worker cleared obsolete local data and the old IndexedDB database and retained the on/off preference. Unit tests covered session data and blocked database deletion. A separately installed preview cannot migrate a Store installation.

## Archive inspection

Both archives have 14 entries, a root Manifest V3 manifest, Chrome 130 minimum, the action popup and only the `storage` API permission. The script is limited to four top-level HTTPS paths at `erp.iitkgp.ac.in` and their query variants. Neither archive contains OAuth configuration, Gmail integration, broad host permissions, a fixture, test code or website code. Only the developer build keeps the public development key.

| File | SHA-256 |
| --- | --- |
| [Store upload](../dist/erp-auto-login-2.0.0.zip) | `8f5eea9fc151fb2d8263798c208c75018aab41b9ec6795235f1afaaf13f64931` |
| [Development ZIP](../site/downloads/erp-auto-login-2.0.0-dev.zip) | `d613c1696de97e2cefba6370c00e45ac0421f35e4ae178938bff9a2f9b1762a5` |

Run from the source repository after installing development dependencies and Playwright Chromium.

```sh
npm run package
npm run capture
npm run store
npm run check
xvfb-run -a --server-args="-screen 0 1800x1200x24" node test/browser.mjs --headed
npm run test:public
npm audit --audit-level=high
npm run kit
git diff --check
```

## Required live acceptance

No student account was used. The public test did not log in or request an OTP. Confirm real security questions, native autofill availability, OTP unlock and completion, dashboard controls, session reuse, natural expiry and logout with an authorized student. Verify the update from the actual signed Store build under the same item ID. Confirm public policy URLs, support details and reviewer access before submission. See the [release checklist](RELEASE.md).
