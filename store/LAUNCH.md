# Launch video · 55 seconds

> **Out of date.** This file describes the earlier preview that left the OTP to the student and had no Gmail access. Version 2.0.0 now saves ERP details and reads the OTP from the signed-in Gmail. Update this file, the launch captions and the store screenshots before any release.

Record a student returning to the IIT Kharagpur dashboard, then show how they saved the portal. Keep **Local demo · Sample data** visible throughout. The dashboard is illustrative.

## Capture setup

1. Run `npm ci`, `npx playwright install chromium` and `npm run package` in the repository. Use `npm run preview` in a separate terminal for the opening and closing shots at `http://127.0.0.1:4173/`.
2. Run `npm run demo`. Use only the new Chrome for Testing window. It contains the development ZIP in a temporary profile and serves the portal locally. No network login is needed. Record the window at 100% zoom, including the toolbar. Hide unrelated windows and notifications.
3. In the puzzle-piece menu, pin **ERP Auto Login**. Keep the first tab, **Start with the extension**, open. Record the setup sequence below first, then the return sequence. Edit them into the order shown.
4. For setup, select the pinned icon and **Open ERP**. Leave every input blank. Choose **Get OTP** in the fixture. Reopen the popup, select **Go to OTP field**, then use **Verify demo** with the field still empty. On the dashboard select **Review portal**, keep the switches on and choose **Save portal**. Close the dashboard tab without selecting Logout.
5. For the return shot, stay in the same demo window and select the pinned icon on the first tab. Click **Open ERP**. The fixture reuses the active session. Wait for **Welcome, Asha**. Reopen the popup and hold on **Signed in**. Select **View dashboard**.
6. For the expiry shot, click **Logout** in the demo dashboard. Open the extension, click **Go to sign-in** and stop at the blank login page. Close the entire demo window to discard this profile.

Never use a real account, record a mailbox or type an OTP. Keep the address bar out of the crop while retaining the pinned extension icon. Use a persistent demo label when a crop hides the fixture header.

## Edit timeline

| Time | Voiceover | On-screen text | Capture and edit |
| --- | --- | --- | --- |
| 00–05 | Need your timetable before class? Open ERP Auto Login in Chrome. | Get back into your ERP faster. | Begin on the landing page headline. Cut to the pinned icon on the first demo tab. |
| 05–13 | Your IIT Kharagpur portal is already saved. Choose Open ERP, and the portal checks your session. | Open your saved portal | Use the return shot. Hold on the green Saved label, then click Open ERP. |
| 13–20 | Still signed in? You’re back at your dashboard, with today’s classes right there. | Active session · Dashboard | Show Asha’s classes. Reopen the popup to show Signed in, then choose View dashboard. |
| 20–29 | The first time, sign in on ERP as usual. Chrome can offer your saved password when the form supports it. | First visit · Sign in on ERP | Cut back to setup. Show Set up your portal, Open ERP and the blank demo form. Avoid simulating autofill. |
| 29–37 | If ERP asks for a code, enter it there. The extension never opens your inbox. | Verification stays on ERP | Show Get OTP and Verification required. Choose Go to OTP field. Hold on the empty field. Cut directly to the demo dashboard. |
| 37–44 | Once the dashboard opens, choose your preferences and save your portal. | Choose what to remember | Select Review portal. Show both switches, click Save portal and hold on the confirmation. |
| 44–50 | If your session expires, ERP takes you through sign-in again. | Session expired · Sign in again | Use the expiry shot. End on the empty sign-in form. |
| 50–55 | Try the developer preview. Follow the install guide to get started. | Developer preview · Install guide | Return to the landing page. Select Try v2 without inbox access. Frame the v2 column with Download ZIP and Load unpacked. Keep the version label visible if the Store button is in frame. |

Use the [timed captions](launch.vtt) with this cut. Check the final recording frame by frame around verification and transitions.

**After v2 goes live** replace the last shot and caption. Say “Add ERP Auto Login from the Chrome Web Store.” Show “Add to Chrome” and follow the site link to the verified v2 listing. Stop before installation. The current store release uses Gmail and cannot demonstrate the v2 flow.
