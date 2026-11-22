// Password-reset by e-mail, end to end, using a tiny fake SMTP server (nothing is really sent).
//   node scripts/e2e-email.mjs        (uses DB finance_demo; refuses finance_manager)
import net from 'node:net';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const require = createRequire(path.join(root, 'package.json'));
const dotenv = require('dotenv'); dotenv.config({ path: path.join(root, '.env') });
const DB = process.env.E2E_DB || 'finance_demo';
if (DB === 'finance_manager') { console.error('Refusing to run against the real database'); process.exit(2); }
const pg = require('pg');
const db = new pg.Pool({ host: process.env.DB_HOST, port: process.env.DB_PORT, user: process.env.DB_USER, password: process.env.DB_PASS, database: DB });

let pass = 0; const fails = [];
const ok = (c, n, x = '') => { if (c) pass++; else { fails.push(n + ' ' + x); console.log('  ✗', n, x); } };

// ---- fake SMTP server that keeps every mail it receives
const mails = [];
const smtp = net.createServer((sock) => {
  let data = '', inData = false, cur = { to: [], body: '' };
  sock.write('220 fake.smtp ESMTP\r\n');
  sock.on('data', (chunk) => {
    data += chunk.toString();
    while (true) {
      if (inData) {
        const end = data.indexOf('\r\n.\r\n'); if (end === -1) return;
        cur.body = data.slice(0, end); data = data.slice(end + 5); inData = false; mails.push(cur); cur = { to: [], body: '' }; sock.write('250 queued\r\n'); continue;
      }
      const nl = data.indexOf('\r\n'); if (nl === -1) return;
      const line = data.slice(0, nl); data = data.slice(nl + 2);
      if (/^(EHLO|HELO)/i.test(line)) sock.write('250-fake.smtp\r\n250 8BITMIME\r\n');
      else if (/^MAIL FROM/i.test(line)) sock.write('250 ok\r\n');
      else if (/^RCPT TO/i.test(line)) { cur.to.push(line.replace(/^RCPT TO:\s*<?/i, '').replace(/>.*$/, '')); sock.write('250 ok\r\n'); }
      else if (/^DATA/i.test(line)) { inData = true; sock.write('354 go\r\n'); }
      else if (/^QUIT/i.test(line)) { sock.write('221 bye\r\n'); sock.end(); }
      else sock.write('250 ok\r\n');
    }
  });
  sock.on('error', () => {});
});
await new Promise((r) => smtp.listen(2525, '127.0.0.1', r));

// ---- the real server, pointed at the fake SMTP
const PORT = 5052, BASE = `http://localhost:${PORT}`;
const child = spawn('node', ['index.js'], { cwd: root, env: { ...process.env, PORT: String(PORT), DB_NAME: DB, TELEGRAM_BOT_TOKEN: '', SMTP_HOST: '127.0.0.1', SMTP_PORT: '2525', SMTP_FROM: 'FinanceAI <no-reply@financeai.test>', REGISTER_RATE_MAX: '5000', RESET_RATE_MAX: '5000', NODE_ENV: 'test' }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; child.stdout.on('data', (d) => (log += d)); child.stderr.on('data', (d) => (log += d));
for (let i = 0; i < 40 && !/Server on/.test(log); i++) await new Promise((r) => setTimeout(r, 250));
const call = async (m, p, b) => { const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); let d = null; try { d = await r.json(); } catch { /* */ } return { status: r.status, data: d }; };
const wait = async (cond, ms = 4000) => { for (let t = 0; t < ms; t += 100) { if (cond()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const codeIn = (m) => (m.body.match(/code is: (\d{6})/) || [])[1];

try {
  console.log('PASSWORD RESET BY EMAIL');
  const email = `reset_${Date.now()}@example.test`, oldPw = 'Strict#Pass123', newPw = 'Brand#New456';
  const reg = await call('POST', '/api/auth/register', { name: 'Reset Person', email, password: oldPw });
  ok(reg.status === 200, 'account created');
  const oldToken = reg.data.token;

  const fp = await call('POST', '/api/auth/forgot-password', { email: email.toUpperCase() });
  ok(fp.status === 200 && !/\d{6}/.test(JSON.stringify(fp.data)), 'forgot-password answers 200 and never puts the code in the HTTP response');
  ok(await wait(() => mails.length === 1), 'one email arrives at the SMTP server');
  const m = mails[0];
  ok(m && m.to[0].toLowerCase() === email, 'email is addressed to the account', JSON.stringify(m?.to));
  ok(/Subject:.*password reset/i.test(m?.body || ''), 'email has a clear subject');
  ok(/From:.*financeai/i.test(m?.body || ''), 'email has the configured From name');
  const code = codeIn(m || { body: '' });
  ok(/^\d{6}$/.test(code || ''), 'email contains a 6-digit code', code);
  ok(/15 minutes/.test(m?.body || ''), 'email says how long the code lasts');
  ok(!/password_hash|\$2[aby]\$/.test(m?.body || ''), 'email contains no secrets');

  const ghost = await call('POST', '/api/auth/forgot-password', { email: `nobody_${Date.now()}@example.test` });
  await new Promise((r) => setTimeout(r, 600));
  ok(ghost.status === 200 && ghost.data.message === fp.data.message && mails.length === 1, 'unknown email: same answer, and no email is sent');

  ok((await call('POST', '/api/auth/reset-password', { email, code: '000000', newPassword: newPw })).status === 400, 'a wrong code is refused');
  ok((await call('POST', '/api/auth/reset-password', { email, code, newPassword: 'short' })).status === 400, 'the right code with a weak new password is refused');
  ok((await call('POST', '/api/auth/reset-password', { email, code, newPassword: 12345678 })).status === 400, 'a numeric new password is refused, not a crash');
  ok((await call('POST', '/api/auth/reset-password', { email, code, newPassword: 'x'.repeat(500) })).status === 400, 'an absurdly long new password is refused');
  ok((await call('POST', '/api/auth/reset-password', { email, code: '12ab56', newPassword: newPw })).status === 400, 'a code with letters is refused');

  const good = await call('POST', '/api/auth/reset-password', { email: email.toUpperCase(), code, newPassword: newPw });
  ok(good.status === 200, 'the right code resets the password', JSON.stringify(good.data));
  ok((await call('GET', '/api/auth/me', null)).status === 401, 'sanity: no token, no access');
  ok((await call('POST', '/api/auth/login', { email, password: oldPw })).status === 401, 'the old password no longer works');
  const meOld = await fetch(BASE + '/api/auth/me', { headers: { Authorization: 'Bearer ' + oldToken } }); ok(meOld.status === 401, 'a login from BEFORE the reset is signed out (someone who stole it is locked out)');
  ok((await call('POST', '/api/auth/login', { email, password: newPw })).status === 200, 'the new password works');
  ok((await call('POST', '/api/auth/reset-password', { email, code, newPassword: 'Third#Pass789' })).status === 400, 'the same code cannot be used twice');

  // brute force lock
  await call('POST', '/api/auth/forgot-password', { email });
  await wait(() => mails.length === 2); const code2 = codeIn(mails[1]);
  let last; for (let i = 0; i < 5; i++) last = await call('POST', '/api/auth/reset-password', { email, code: '111111', newPassword: newPw });
  const after = await call('POST', '/api/auth/reset-password', { email, code: code2, newPassword: 'Fourth#Pass000' });
  ok(after.status === 429 || after.status === 400, 'after 5 wrong guesses even the right code is locked out', `got ${after.status}`);
  const stillOld = await call('POST', '/api/auth/login', { email, password: newPw }); ok(stillOld.status === 200, 'a locked-out attacker did not change the password');

  // expiry
  await call('POST', '/api/auth/forgot-password', { email }); await wait(() => mails.length === 3); const code3 = codeIn(mails[2]);
  await db.query(`UPDATE users SET reset_code_expires = NOW() - INTERVAL '1 minute' WHERE LOWER(email)=LOWER($1)`, [email]);
  ok((await call('POST', '/api/auth/reset-password', { email, code: code3, newPassword: 'Fifth#Pass111' })).status === 400, 'an expired code is refused');

  // new request replaces the old code
  await call('POST', '/api/auth/forgot-password', { email }); await wait(() => mails.length === 4); const code4 = codeIn(mails[3]);
  await call('POST', '/api/auth/forgot-password', { email }); await wait(() => mails.length === 5); const code5 = codeIn(mails[4]);
  ok((await call('POST', '/api/auth/reset-password', { email, code: code4, newPassword: 'Sixth#Pass222' })).status === 400 || code4 === code5, 'asking for a new code cancels the previous one');
  ok((await call('POST', '/api/auth/reset-password', { email, code: code5, newPassword: 'Sixth#Pass222' })).status === 200, 'the newest code works');

  // SMTP down: the request must still answer cleanly
  smtp.close(); for (const s of []) s.destroy();
  const down = await call('POST', '/api/auth/forgot-password', { email });
  ok(down.status === 200, 'if the mail server is down, forgot-password still answers 200 (and does not leak that)', `got ${down.status}`);
} finally {
  child.kill('SIGKILL'); smtp.close(); await db.end();
}
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log(fails.map((f) => ' - ' + f).join('\n')); process.exit(1); }
process.exit(0);
