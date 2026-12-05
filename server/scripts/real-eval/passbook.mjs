// Draws a realistic passbook page (known rows), sends it to the REAL Gemini through /api/import/statement,
// and compares every extracted row with the truth. Variants: clean PNG, PDF, and a tilted, blurry phone photo.
//   BASE=http://localhost:5051 TOKEN=... OUT=dir node scripts/real-eval/passbook.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../../client/package.json', import.meta.url));
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE, T = process.env.TOKEN, OUT = process.env.OUT;
const rows = [
  ['02-11-2026', 'UPI/DR/412345670001/SWIGGY/YESB/swiggy@ybl', 412.00, null],
  ['03-11-2026', 'NEFT CR-INFOSYS LTD SALARY NOV', null, 85000.00],
  ['03-11-2026', 'UPI/DR/412345670002/LANDLORD RENT/SBIN', 22000.00, null],
  ['05-11-2026', 'ACH DR PPF DEPOSIT 0012', 5000.00, null],
  ['07-11-2026', 'POS 4512XXXXXXXX1234 NETFLIX COM', 649.00, null],
  ['09-11-2026', 'UPI/DR/412345670003/BIGBASKET/HDFC', 1850.00, null],
  ['11-11-2026', 'UPI/DR/412345670004/UBER INDIA/ICIC', 315.00, null],
  ['12-11-2026', 'UPI/CR/412345670005/RAHUL SHARMA/SBIN', null, 1500.00],
  ['15-11-2026', 'BIL/ONL/BESCOM ELECTRICITY', 1750.00, null],
  ['18-11-2026', 'UPI/DR/412345670006/AIRTEL/AXIS', 599.00, null],
  ['20-11-2026', 'ATW 0456 MG ROAD BANGALORE', 2000.00, null],
  ['23-11-2026', 'UPI/DR/412345670007/AMAZON PAY/YESB', 2999.00, null],
  ['25-11-2026', 'UPI/CR/412345670008/AMAZON REFUND/YESB', null, 2999.00],
  ['26-11-2026', 'UPI/DR/412345670009/UBER INDIA/ICIC', 347.00, null],
  ['27-11-2026', 'UPI/DR/412345670010/UBER INDIA/ICIC', 347.00, null],
  ['30-11-2026', 'INT CREDIT SB A/C', null, 412.50],
];
let bal = 18250.75; const withBal = rows.map(([d, desc, dr, cr]) => { bal = Math.round((bal - (dr || 0) + (cr || 0)) * 100) / 100; return [d, desc, dr, cr, bal]; });
const fmt = (v) => (v == null ? '' : v.toLocaleString('en-IN', { minimumFractionDigits: 2 }));
const page = (photo, hard = false) => `<!doctype html><html><head><style>
body{margin:0;background:${photo ? '#6b6158' : '#fff'};font-family:'Courier New',monospace}
.sheet{width:900px;margin:${photo ? '40px' : '0'};padding:28px 32px;background:#fbf8ef;color:#1e2a5a;${photo ? (hard ? 'transform:rotate(4.5deg) skewY(-1.5deg);filter:blur(0.9px) brightness(0.78) contrast(0.85);box-shadow:30px 30px 60px rgba(0,0,0,.6);' : 'transform:rotate(-2.5deg) skewX(1deg);filter:blur(0.6px) contrast(0.92);box-shadow:30px 30px 60px rgba(0,0,0,.55);') : ''}}
h1{font-size:20px;margin:0}.meta{font-size:13px;margin:6px 0 14px}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{border:1px solid #9aa3c7;padding:5px 6px;text-align:left}td.n{text-align:right}
th{background:#e6e9f6}</style></head><body><div class="sheet">
<h1>STATE BANK OF INDIA · SAVINGS ACCOUNT PASSBOOK</h1>
<div class="meta">A/c No: 30451298765432 &nbsp; Branch: MG Road, Bengaluru &nbsp; IFSC: SBIN0001234 &nbsp; Page 14</div>
<table><tr><th>Date</th><th>Particulars</th><th>Withdrawals</th><th>Deposits</th><th>Balance</th></tr>
<tr><td>01-11-2026</td><td>B/F OPENING BALANCE</td><td></td><td></td><td class="n">18,250.75</td></tr>
${withBal.map(([d, desc, dr, cr, b]) => `<tr><td>${d}</td><td>${desc}</td><td class="n">${fmt(dr)}</td><td class="n">${fmt(cr)}</td><td class="n">${fmt(b)}</td></tr>`).join('')}
</table></div></body></html>`;
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const p = await browser.newPage(); await p.setViewport({ width: 1000, height: 900, deviceScaleFactor: 1.5 });
await p.setContent(page(false)); const clean = Buffer.from(await p.screenshot({ type: 'png', fullPage: true })); fs.writeFileSync(`${OUT}/passbook-clean.png`, clean);
const pdf = Buffer.from(await p.pdf({ format: 'A4', printBackground: true })); fs.writeFileSync(`${OUT}/passbook.pdf`, pdf);
await p.setContent(page(true)); const photo = Buffer.from(await p.screenshot({ type: 'jpeg', quality: 55, fullPage: true })); fs.writeFileSync(`${OUT}/passbook-photo.jpg`, photo);
await p.setContent(page(true, true)); const hard = Buffer.from(await p.screenshot({ type: 'jpeg', quality: 45, fullPage: true })); fs.writeFileSync(`${OUT}/passbook-photo-hard.jpg`, hard);
await browser.close();

const truth = rows.map(([d, , dr, cr]) => { const [dd, mm, yy] = d.split('-'); return { date: `${yy}-${mm}-${dd}`, amount: dr || cr, direction: dr ? 'out' : 'in' }; });
const summary = [];
for (const [name, buf, mime] of [['clean scan (PNG)', clean, 'image/png'], ['statement PDF', pdf, 'application/pdf'], ['phone photo (tilted, blurry JPEG)', photo, 'image/jpeg'], ['hard phone photo (more tilt, dark, low quality)', hard, 'image/jpeg']]) {
  const t0 = performance.now();
  const r = await fetch(`${BASE}/api/import/statement`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${T}` }, body: JSON.stringify({ fileBase64: buf.toString('base64'), mimeType: mime }) });
  const data = await r.json(); const ms = Math.round(performance.now() - t0);
  if (r.status !== 200) { summary.push({ name, status: r.status, error: String(data.error).slice(0, 200), ms }); console.log(name, r.status, String(data.error).slice(0, 200)); continue; }
  // every row the AI read lands in one of: matched, missing, amountDiffers (all carry date + amount + direction)
  const got = [...data.missing.map((m) => ({ date: m.date, amount: m.amount, direction: m.kind === 'income' ? 'in' : 'out' })),
    ...data.amountDiffers.map((m) => ({ date: m.date, amount: m.bankAmount, direction: m.entry.kind === 'income' ? 'in' : 'out' }))];
  const matchedCount = data.counts.matched;
  const used = new Set(); let exact = 0;
  for (const g of got) { const k = truth.findIndex((t, i) => !used.has(i) && t.date === g.date && Math.abs(t.amount - g.amount) < 0.01 && t.direction === g.direction); if (k >= 0) { used.add(k); exact++; } }
  const wrong = got.length - exact;
  summary.push({ name, ms, rowsRead: data.counts.rows, truthRows: truth.length, exactRowsOutsideMatched: exact, alreadyInAppMatched: matchedCount, wrongRows: wrong, flaggedByBalanceCheck: data.missing.filter((m) => m.check).length, accountNumberMasked: !JSON.stringify(data).includes('30451298765432') });
  console.log(JSON.stringify(summary[summary.length - 1]));
}
fs.writeFileSync(`${OUT}/passbook-results.json`, JSON.stringify(summary, null, 1));
