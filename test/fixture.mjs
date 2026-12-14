import { readFile } from 'node:fs/promises';

export const host = 'https://erp.iitkgp.ac.in';
export const home = '/IIT_ERP3/home.htm';
export const login = '/SSOAdministration/login.htm';
export const expired = '/SSOAdministration/logoutmsg.htm';
export const start = 'https://demo.invalid/';
export const gmail = 'https://mail.google.com';
export const erpSender = 'erpkgp@adm.iitkgp.ac.in';
// The fixture account. ERP asks one of three questions, chosen by
// fixture.question for each sign-in page.
export const student = {
  userId: '21XX00001', password: 'offline-fixture-password',
  qa: [['Name of your first school?', 'fixture school'], ['Favourite colour?', 'fixture colour'],
    ['Town of birth?', 'fixture town']],
};

const escapeXml = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// Gmail's Atom feed for one signed-in account, newest mail first.
function atom(account) {
  const entries = [...account.mail].sort((a, b) => b.issued - a.issued).map(mail => `
  <entry>
    <title>${escapeXml(mail.title)}</title>
    <summary>${escapeXml(mail.title)}</summary>
    <link rel="alternate" href="${gmail}/mail/u/0?message_id=${mail.id}" type="text/html" />
    <modified>${new Date(mail.issued).toISOString()}</modified>
    <issued>${new Date(mail.issued).toISOString()}</issued>
    <id>tag:gmail.google.com,2004:${mail.id}</id>
    <author><name>sender</name><email>${escapeXml(mail.from)}</email></author>
  </entry>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed version="0.3" xmlns="http://purl.org/atom/ns#">
  <title>Gmail - All Mail for ${escapeXml(account.address)}</title>
  <tagline>New messages in your Gmail All Mail</tagline>
  <fullcount>${account.mail.length}</fullcount>${entries}
</feed>`;
}

export async function installFixture(context) {
  const read = path => readFile(new URL('./fixture/' + path, import.meta.url), 'utf8');
  const [style, welcome, form, dashboard, logout] = await Promise.all(
    ['portal.css', 'start.html', 'login.html', 'dashboard.html', 'expired.html'].map(read));
  // gmail: the accounts signed in to Gmail, in account order.
  // mailTo: the index of the account that receives ERP mail; an index with
  // no account loses the mail. mailCode: set to mail a code ERP won't accept.
  // password: set to make ERP expect a changed password.
  const fixture = {
    active: false, launches: 0, unexpected: [], question: 0, password: null, otp: null, otpRequests: 0, mailTo: 0, mailDelay: 0,
    mailCode: null, gmail: [], feedReads: 0, seq: 1,
  };
  fixture.signInToGmail = (...addresses) => {
    fixture.gmail = addresses.map(address => ({ address, mail: [] }));
  };
  fixture.receive = (index, title, from = erpSender) => {
    fixture.gmail[index]?.mail.push({ id: String(fixture.seq++), title, from, issued: Date.now() });
  };
  const font = await readFile(new URL('../fonts/inter.woff2', import.meta.url));
  // Isolated profile, no real portal requests. Even the font is served here.
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === gmail && route.request().method() === 'GET') {
      const slot = url.pathname.match(/^\/mail\/u\/(\d+)\/feed\/atom\/%5Eall$/);
      if (!slot) {
        fixture.unexpected.push('Unexpected Gmail request');
        return route.abort();
      }
      fixture.feedReads++;
      if (!fixture.gmail.length) return route.fulfill({ status: 401, body: 'Unauthorized' });
      // Gmail serves the first account for a slot past the last one.
      const account = fixture.gmail[Number(slot[1])];
      if (!account) return route.fulfill({ status: 302, headers: { location: gmail + '/mail/u/0/feed/atom/%5Eall' } });
      return route.fulfill({ contentType: 'text/xml; charset=UTF-8', body: atom(account) });
    }
    if (route.request().method() !== 'GET' || ![host, 'https://demo.invalid'].includes(url.origin)) {
      fixture.unexpected.push('Unexpected network request');
      return route.abort();
    }
    const html = body => route.fulfill({
      contentType: 'text/html; charset=utf-8',
      headers: { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
        <title>ERP · Local demo</title><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>${style}</style></head><body>
        <header><div class="brand"><span class="seal">K</span>IIT Kharagpur <small>Student ERP</small></div>
        <strong class="demo">Local demo · Sample data</strong></header>
        ${body}</body></html>`,
    });
    if (url.pathname === '/inter.woff2') return route.fulfill({ body: font, contentType: 'font/woff2' });
    if (url.pathname === '/favicon.ico') return route.fulfill({ status: 204 });
    if (url.origin !== host) return html(url.pathname === '/' ? welcome : dashboard);
    if (url.pathname === expired) {
      fixture.active = false;
      return html(logout);
    }
    if (url.pathname === login) return html(form);
    // ERP's own endpoints, as the sign-in page calls them.
    if (url.pathname === '/SSOAdministration/getSecurityQues.htm') {
      return route.fulfill({ contentType: 'text/plain', body: student.qa[fixture.question][0] });
    }
    if (url.pathname === '/SSOAdministration/getEmilOTP.htm') {
      const [, answer] = student.qa[fixture.question];
      const ok = url.searchParams.get('user_id') === student.userId
        && url.searchParams.get('password') === (fixture.password ?? student.password)
        && url.searchParams.get('answer') === answer;
      if (!ok) return route.fulfill({ contentType: 'text/plain', body: 'ERROR' });
      fixture.otpRequests++;
      fixture.otp = String(100000 + Math.floor(Math.random() * 900000));
      const code = fixture.mailCode ?? fixture.otp;
      setTimeout(() => fixture.receive(fixture.mailTo,
        `OTP for Sign In in ERP Portal of IIT Kharagpur is ${code}`), fixture.mailDelay);
      return route.fulfill({ contentType: 'text/plain', body: 'SENT' });
    }
    if (url.pathname === '/SSOAdministration/auth.htm') {
      if (fixture.otp && url.searchParams.get('otp') === fixture.otp) {
        fixture.otp = null;
        return html(`<script>location.replace('${home}?demo=complete')</script>`);
      }
      return html(`<script>location.replace('${login}?demo=wrong-otp')</script>`);
    }
    if (url.pathname === home || url.pathname === '/IIT_ERP3/') {
      if (url.search === '?demo=complete') fixture.active = true;
      if (url.search === '?demo=unverified') return html('<main><h1>Welcome</h1><a href="/">Home</a><button hidden>Logout</button></main>');
      if (!url.search) fixture.launches++;
      if (fixture.active) return html(dashboard);
      // Playwright intercepts only the first request of an HTTP redirect
      // chain. Use a new navigation so every document stays offline.
      return html(`<script>location.replace('${login}?demo=signed-out')</script>`);
    }
    return html(welcome);
  });
  return fixture;
}
