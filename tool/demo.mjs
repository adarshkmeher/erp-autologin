import { launch, unpack } from '../test/chrome.mjs';
import { student } from '../test/fixture.mjs';

const build = await unpack(true);
try {
  const { context, fixture } = await launch(build, false);
  // One fake Gmail account receives the fixture's OTP mail.
  fixture.signInToGmail('student@example.com');
  console.log('Local demo in Chrome for Testing with a fake ERP and a fake Gmail account. Close Chrome to end.');
  console.log(`Sign in by hand once: roll number ${student.userId}, password ${student.password}.`);
  console.log(`Security answers: ${student.qa.map(([question, answer]) => `${question} ${answer}`).join(' | ')}`);
  console.log('The OTP for the first, manual sign-in is printed here. Later sign-ins read it from the fake Gmail.');
  let shown = null;
  const timer = setInterval(() => {
    if (fixture.otp && fixture.otp !== shown) console.log('Fake Gmail received OTP', (shown = fixture.otp));
  }, 500);
  await new Promise(resolve => context.once('close', resolve));
  clearInterval(timer);
} finally {
  await build.remove();
}
