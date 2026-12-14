# Version 2.0.0 release checklist

> **Out of date.** This file describes the earlier preview that left the OTP to the student and had no Gmail access. Version 2.0.0 now saves ERP details and reads the OTP from the signed-in Gmail. Update this file, the launch captions and the store screenshots before any release.

This build is prepared locally. Publication requires a separate decision.

- [x] Run the unit, Chrome fixture, native autofill and site checks. Compare the hosted developer download with its ZIP.
- [x] Check the public login redirect and session-expiry page in a fresh signed-out profile.
- [x] Inspect both packaged manifests. Confirm MV3, storage only, the four intended ERP routes, no key in the store upload and no demo, test or website code.
- [x] Check five sample screenshots, both promo images, the [listing](LISTING.md) and the [55-second script](LAUNCH.md).
- [ ] With an authorized IIT Kharagpur student, verify real security questions, password-manager behavior, OTP focus and completion, dashboard recognition, active-session reuse, logout and natural expiry. Do not record personal data.
- [ ] Verify same-item update from the existing store release with disposable test data. Check cleanup, retained switch, reloaded ERP tabs and removal of any prior Google grant separately.
- [ ] Verify publisher ownership, support contact, public website and policies, including coverage of legacy users. Review the store disclosures and arrange an approved reviewer test path.
- [ ] Only after approval, submit `dist/erp-auto-login-2.0.0.zip` to the existing item. Keep the v1.4.1 disclosure and separate v2 download until the new version is live and verified. Then update the site, policies and final video shot. Never upload the development ZIP or the release kit.
