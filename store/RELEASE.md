# Version 2.0.0 release checklist

This build is prepared locally. Publication requires a separate decision. The upload is `dist/erp-auto-login-2.0.0.zip`. Never upload the development ZIP, which carries the public development key.

## Done

- [x] Unit tests (34), packaged extension tests in Chrome for Testing (20) and site checks (5) pass.
- [x] The store ZIP has 18 files, Manifest V3, Chrome 130 minimum, the `storage` permission and host access to `https://mail.google.com/*` only, and no `key`.
- [x] Store screenshots, promo tiles and the [listing](LISTING.md) describe version 2: saved details and the OTP read from the signed-in Gmail. They use local demo data.
- [x] Live check in Brave on 14 December 2026 with the build before the request wait was removed. Automatic sign-in filled in the details, answered the security question, requested the OTP, read it from the signed-in Gmail and reached the dashboard.

## Before submission

- [ ] Live check of the current build: a manual Get OTP, signing in again right away, an OTP that ERP refuses and a new security question. Do not record personal data.
- [ ] Review commit `4b42928`, which was committed without a code review.
- [ ] Publish `site/` to the public website so `/privacy` shows the version 2 policy. On 14 December 2026 the live page still described the version 1.4.1 Gmail API access.
- [ ] Verify an update from the store release 1.4.1 under the same item ID with disposable test data. Check that the vault and the on/off switch survive and that the old Google settings are removed.
- [ ] Confirm the publisher account, support contact and an approved reviewer test path.
- [ ] Fill in the developer dashboard from [LISTING.md](LISTING.md) and submit to the existing item.

## After approval

- [ ] Point the site's install buttons at version 2 and drop the separate version 1.4.1 disclosure.
- [ ] Update [LAUNCH.md](LAUNCH.md), the captions and [VERIFICATION.md](VERIFICATION.md), which still describe the earlier preview.
