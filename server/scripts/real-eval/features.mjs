// Real-data checks: weekly briefing (real AI), bank SMS reader (18 realistic messages), leaks, tax and planner vs SQL.
import fs from 'node:fs';
import pg from 'pg';
const BASE = process.env.BASE, seed = JSON.parse(fs.readFileSync(process.env.SEED, 'utf8')), T = seed.token;
const db = new pg.Client({ database: process.env.DB_NAME, host: 'localhost', user: 'postgres', password: 'postgres' }); await db.connect();
const R = (await db.query('SELECT id FROM users WHERE email=$1', [seed.email])).rows[0].id;
const get = async (p) => (await fetch(BASE + '/api' + p, { headers: { authorization: `Bearer ${T}` } })).json();
const post = async (p, b) => (await fetch(BASE + '/api' + p, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${T}` }, body: JSON.stringify(b) })).json();
let pass = 0, n = 0; const ok = (c, name, extra = '') => { n++; if (c) pass++; console.log(`${c ? 'PASS' : 'FAIL'} ${name}${c ? '' : ' ' + extra}`); };
const amounts = (s) => [...String(s).matchAll(/₹\s*([\d,]+(?:\.\d+)?)/g)].map((m) => Math.round(parseFloat(m[1].replace(/,/g, ''))));

console.log('\nWEEKLY BRIEFING (real AI writes the summary)');
const b = await get('/ai/briefing');
const known = new Set(JSON.stringify({ h: b.highlights, s: b.suggestions }).match(/\d[\d,]*/g).map((x) => Math.round(parseFloat(x.replace(/,/g, '')))));
ok(b.aiWritten === true, 'summary written by the real AI', JSON.stringify(b.summary));
ok(amounts(b.summary).every((v) => known.has(v)), 'every amount in the AI summary comes from the computed briefing', b.summary);
ok(b.highlights.some((h) => /Netflix went up from ₹499 to ₹649/.test(h.text)), 'briefing flags the Netflix price rise');
ok(b.highlights.some((h) => /Uber charged ₹347 twice/.test(h.text)), 'briefing flags the Uber double charge');
ok(b.highlights.some((h) => /Refund of ₹2,999 from Amazon has not arrived/.test(h.text)), 'briefing flags the late Amazon refund');
console.log('   summary:', b.summary);

console.log('\nLEAKS / TAX / PLANNER vs SQL');
const L = await get('/ai/leaks');
ok(L.priceIncreases.length === 1 && L.priceIncreases[0].merchant === 'Netflix' && L.priceIncreases[0].extraPerYear === 1800, 'exactly one price rise: Netflix +₹150 (₹1,800 a year)', JSON.stringify(L.priceIncreases));
ok(L.doubleCharges.length === 1 && L.doubleCharges[0].merchant === 'Uber', 'exactly one double charge: Uber ₹347', JSON.stringify(L.doubleCharges));
ok(L.missingRefunds.length === 1 && L.missingRefunds[0].late && L.missingRefunds[0].amount === 2999, 'one late refund: Amazon ₹2,999');
const tax = await get('/tax');
const sql80c = Number((await db.query(`SELECT SUM(amount) s FROM expenses WHERE user_id=$1 AND date BETWEEN '2026-04-01' AND '2027-03-31' AND (merchant ILIKE '%ppf%' OR merchant ILIKE '%elss%' OR merchant ILIKE '%lic%')`, [R])).rows[0].s);
const sql80d = Number((await db.query(`SELECT SUM(amount) s FROM expenses WHERE user_id=$1 AND date BETWEEN '2026-04-01' AND '2027-03-31' AND merchant ILIKE '%health%'`, [R])).rows[0].s);
const sqlRent = Number((await db.query(`SELECT SUM(amount) s FROM expenses WHERE user_id=$1 AND date BETWEEN '2026-04-01' AND '2027-03-31' AND merchant ILIKE '%rent%'`, [R])).rows[0].s);
const sec = (k) => tax.sections.find((s) => s.section === k);
ok(sec('80C').used === sql80c, `80C used ₹${sql80c.toLocaleString('en-IN')} (PPF + ELSS + LIC)`, `${sec('80C').used}`);
ok(sec('80D').used === sql80d, `80D used ₹${sql80d.toLocaleString('en-IN')} (Star Health)`, `${sec('80D').used}`);
ok(sec('RENT').used === sqlRent, `rent ₹${sqlRent.toLocaleString('en-IN')}`, `${sec('RENT').used}`);
ok(!sec('80C').items.some((i) => /swiggy|uber|netflix/i.test(i.label)), 'no everyday spending wrongly counted as tax-saving');
const fc = await get('/ai/forecast?monthly=5000&goal=Goa&purchase=40000&purchaseMonth=2027-03');
const hist = (await db.query(`SELECT to_char(d,'YYYY-MM') m,
   (SELECT COALESCE(SUM(amount),0) FROM incomes WHERE user_id=$1 AND date_trunc('month',date)=d) inc,
   (SELECT COALESCE(SUM(e.amount),0) FROM expenses e JOIN categories c ON c.id=e.category_id WHERE e.user_id=$1 AND date_trunc('month',e.date)=d AND LOWER(c.name) NOT IN ('savings','investments')) liv
  FROM generate_series(date_trunc('month', current_date) - interval '6 months', date_trunc('month', current_date) - interval '1 month', interval '1 month') d`, [R])).rows.filter((r) => Number(r.inc) || Number(r.liv));
const avgInc = hist.reduce((s, r) => s + Number(r.inc), 0) / hist.length, avgLiv = hist.reduce((s, r) => s + Number(r.liv), 0) / hist.length;
ok(Math.abs(fc.averages.income - avgInc) < 1 && Math.abs(fc.averages.living - avgLiv) < 1, `planner averages match SQL (income ₹${Math.round(avgInc).toLocaleString('en-IN')}, living ₹${Math.round(avgLiv).toLocaleString('en-IN')})`, JSON.stringify(fc.averages));
ok(fc.series.length === 12 && fc.purchase?.inRange === true && fc.purchase.affordable === true, 'phone in March 2027: affordable on this history');

console.log('\nBANK SMS READER (18 realistic messages)');
const S = [
  ['HDFC Bank: Rs.450.00 debited from a/c **1234 on 02-12-26 to VPA swiggy.stores@axb (UPI Ref No 634512341234). Not you? Call 18002586161', 'out', 450, 'Swiggy'],
  ['Dear Customer, Rs.1,299.00 has been debited from your HDFC Bank Credit Card ending 5678 towards AMAZON PAY INDIA on 01/12/2026 at 18:22:41.', 'out', 1299, 'Amazon'],
  ['ICICI Bank Acct XX123 debited for Rs 649.00 on 01-Dec-26; NETFLIX credited. UPI:412398765432. Call 18002662 for dispute.', 'out', 649, 'Netflix'],
  ['Your A/c XXXXX6789 is credited with INR 85,000.00 on 01-12-2026 by NEFT from INFOSYS LIMITED. Avl Bal INR 1,02,350.75 -SBI', 'in', 85000, 'Infosys'],
  ['Rs 2,000.00 withdrawn at ATM S1AN000123 from A/c XX6789 on 03-12-26. Avl Bal Rs 98,350.75. SBI', 'out', 2000, null],
  ['INR 315.00 sent to UBER INDIA SYSTEMS PVT LTD from Axis Bank A/c no. XX4321 on 03-12-26. UPI Ref: 412355556666.', 'out', 315, 'Uber'],
  ['Kotak Bank: Rs.1850.00 spent on Kotak Debit Card XX9876 at BIGBASKET on 04-12-2026. Avl bal Rs.45,210.50', 'out', 1850, 'Bigbasket'],
  ['Paytm Payments Bank: You have received Rs.1,500 from Rahul Sharma in your Paytm Bank account on 04-12-26. UPI Ref 634500001111', 'in', 1500, 'Rahul Sharma'],
  ['Rs.2,999.00 credited to your account XX1234 on 04-12-2026 as refund from AMAZON SELLER SERVICES. -HDFC Bank', 'in', 2999, 'Amazon'],
  ['BOB: Your A/c XX5555 debited INR 22,000.00 on 03-12-26 IMPS to LANDLORD RAMESH Ref 412366667777. Bal 50,120.00', 'out', 22000, 'Landlord Ramesh'],
  ['Rs.599 debited from HDFC Bank A/c **1234 on 05-12-26 towards AIRTEL POSTPAID bill payment. Ref 9988776655', 'out', 599, 'Airtel'],
  ['Sent Rs.120.00 From HDFC Bank A/C *1234 To CHAI POINT On 05/12/26 Ref 634512349999 Not You? Call 18002586161', 'out', 120, 'Chai Point'],
  ['123456 is your OTP for transaction of INR 5,000.00 at FLIPKART. Valid for 10 mins. Do not share with anyone -HDFC Bank', null],
  ['Congrats! You are pre-approved for a Personal Loan of Rs 5,00,000 at 10.5% p.a. Apply now: hdfcbk.io/x', null],
  ['Your transaction of Rs.799.00 at MYNTRA has failed. Amount if debited will be refunded in 5-7 days. -ICICI', null],
  ['Reminder: Rs.2,499 will be debited on 10-12-2026 towards NETFLIX mandate. -Axis Bank', null],
  ['Rohan has requested money of Rs 300 from you on PhonePe. Approve only if you know them.', null],
  ['Dear SBI Customer, your A/c XX6789 is credited by Rs.412.50 on 30-11-26 towards Interest. Avl Bal Rs.98,763.25', 'in', 412.5, null],
];
const { parseBankSms } = await import('../../services/statementParse.js');
let right = 0, falsePos = 0, missed = 0;
for (const [msg, dir, amt, who] of S) {
  const r = parseBankSms(msg, new Date('2026-12-05T12:00:00'));
  if (!dir) { if (r) { falsePos++; console.log('   false positive:', msg.slice(0, 60)); } else right++; continue; }
  if (!r) { missed++; console.log('   missed:', msg.slice(0, 60)); continue; }
  const good = r.direction === dir && Math.abs(r.amount - amt) < 0.01 && (!who || (r.merchant || '').toLowerCase().includes(who.toLowerCase().split(' ')[0]));
  if (good) right++; else console.log('   wrong:', msg.slice(0, 50), '->', JSON.stringify({ d: r.direction, a: r.amount, m: r.merchant }));
}
ok(right === S.length, `SMS reader: ${right}/${S.length} right (false positives ${falsePos}, missed ${missed})`);
const ex = await post('/import/sms', { text: S.map((s) => s[0]).join('\n\n') });
ok(ex.counts?.rows === 13 && ex.unreadable === 5, `paste all 18 at once: 13 transactions read, 5 non-transactions ignored`, JSON.stringify(ex.counts));
await db.end();
console.log(`\n${pass}/${n} passed`);
