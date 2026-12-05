// End-to-end check of the bank import (CSV, SMS, photo via the local AI mock) against a running API + SCRATCH database.
//   BASE=http://localhost:5051 node scripts/e2e-import.mjs
const BASE = process.env.BASE || 'http://localhost:5051';
let pass = 0; const fails = [];
const ok = (c, name, extra = '') => { if (c) pass++; else { fails.push(name); console.log('  ✗', name, extra); } };
const call = async (method, path, token, body) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let data; try { data = JSON.parse(t); } catch { data = t; } return { status: r.status, data };
};
const iso = (d) => { const x = new Date(); x.setDate(x.getDate() - d); return x.toISOString().slice(0, 10); };
const dmy = (d) => { const [y, m, dd] = iso(d).split('-'); return `${dd}/${m}/${y}`; };
async function user(tag) {
  const r = await call('POST', '/api/auth/register', null, { name: 'Import ' + tag, email: `imp_${tag}_${Date.now()}@example.test`, password: 'Import#Pass123' });
  const token = r.data.token; const cats = (await call('GET', '/api/categories', token)).data;
  return { token, cat: (n) => cats.find((c) => c.name === n).id };
}

const a = await user('a'), b = await user('b');
// what the user already saved in the app
await call('POST', '/api/incomes', a.token, { source: 'Acme salary', amount: 85000, date: iso(4) });
await call('POST', '/api/expenses', a.token, { category_id: a.cat('Food'), amount: 450, merchant: 'Swiggy', date: iso(3) });        // matches the bank
await call('POST', '/api/expenses', a.token, { category_id: a.cat('Transport'), amount: 1000, merchant: 'Uber', date: iso(2) });     // bank says 1200
await call('POST', '/api/expenses', a.token, { category_id: a.cat('Shopping'), amount: 2499, merchant: 'Myntra', date: iso(1) });   // saved twice,
await call('POST', '/api/expenses', a.token, { category_id: a.cat('Shopping'), amount: 2499, merchant: 'Myntra', date: iso(1) });   // bank shows once
for (let i = 0; i < 2; i++) await call('POST', '/api/expenses', a.token, { category_id: a.cat('Entertainment'), amount: 199, merchant: 'Netflix', date: iso(20 + i) }); // teaches Netflix -> Entertainment
const before = (await call('GET', '/api/dashboard/summary', a.token)).data;

const csv = `Statement of account XXXX1234
Date,Narration,Chq/Ref No,Value Dt,Withdrawal Amt,Deposit Amt,Closing Balance
${dmy(4)},NEFT CR-ACME CORP SALARY,000123,${dmy(4)},,"85,000.00","1,00,000.00"
${dmy(3)},UPI/DR/412345678901/SWIGGY/YESB/swiggy@ybl/Payment,412345678901,${dmy(3)},450.00,,"99,550.00"
${dmy(2)},UPI/DR/412345678999/UBER/HDFC/uber@hdfc,,${dmy(2)},1200.00,,"98,350.00"
${dmy(1)},UPI/DR/412345670000/MYNTRA/ICIC/myntra@icici,,${dmy(1)},2499.00,,"95,851.00"
${dmy(1)},UPI/DR/412345671111/NETFLIX/HDFC/netflix@hdfc,,${dmy(1)},649.00,,"95,202.00"
${dmy(1)},UPI/DR/412345672222/ZOMATO/YESB/zomato@ybl,,${dmy(1)},380.00,,"94,822.00"
${dmy(0)},UPI/CR/412345673333/RAHUL SHARMA/SBIN/rahul@oksbi,,${dmy(0)},,1500.00,"96,322.00"
${dmy(0)},POS 4512XXXXXXXX1234 RANDOM SHOP PVT,,${dmy(0)},999.00,,"95,323.00"`;

console.log('\nCSV STATEMENT');
const rv = await call('POST', '/api/import/statement', a.token, { text: csv });
ok(rv.status === 200, 'statement review answers 200', JSON.stringify(rv.data).slice(0, 200));
const R = rv.data;
ok(R.counts?.rows === 8 && R.counts.matched === 3, '8 rows read, 3 already in the app (salary, Swiggy, one Myntra)', JSON.stringify(R.counts));
ok(R.missing?.length === 4, '4 missing: Netflix, Zomato, Rahul (income), Random shop', JSON.stringify(R.missing?.map((m) => m.merchant)));
const miss = (name) => R.missing.find((m) => (m.merchant || '').toLowerCase().includes(name));
ok(miss('netflix')?.suggested?.categoryName === 'Entertainment' && /usually/i.test(miss('netflix').suggested.why), 'Netflix category learned from the user history');
ok(miss('zomato')?.suggested?.categoryName === 'Food', 'Zomato guessed as Food');
ok(miss('rahul')?.kind === 'income', 'a credit becomes an income');
ok(miss('random')?.suggested === null, 'unknown shop: no guess, the user picks');
ok(R.amountDiffers?.length === 1 && R.amountDiffers[0].bankAmount === 1200 && R.amountDiffers[0].entry.amount === 1000, 'Uber: app ₹1,000 vs bank ₹1,200');
ok(R.duplicates?.length === 1 && R.duplicates[0].amount === 2499, 'Myntra saved twice, bank shows once: 1 possible duplicate');
ok(!JSON.stringify(R).includes('412345678901') && JSON.stringify(R).includes('XXXX'), 'reference and account numbers are masked');
ok(typeof R.token === 'string' && !('rows' in R), 'review is signed; raw file is not echoed back');

console.log('\nAPPLY');
const forged = R.token.slice(0, -4) + 'abcd';
ok((await call('POST', '/api/import/apply', a.token, { token: forged, add: [{ i: miss('zomato').i, categoryId: a.cat('Food') }] })).status === 400, 'forged review refused');
ok((await call('POST', '/api/import/apply', b.token, { token: R.token, add: [{ i: miss('zomato').i, categoryId: b.cat('Food') }] })).status === 403, "another user cannot apply someone else's review");
const ap = await call('POST', '/api/import/apply', a.token, { token: R.token,
  add: [{ i: miss('netflix').i, categoryId: miss('netflix').suggested.categoryId }, { i: miss('zomato').i, categoryId: a.cat('Food') }, { i: miss('rahul').i }, { i: miss('random').i }, { i: 999, categoryId: a.cat('Food') }],
  fix: [R.amountDiffers[0].i], remove: [R.duplicates[0].id, 123456789] });
ok(ap.status === 200 && ap.data.added === 3 && ap.data.fixed === 1 && ap.data.removed === 1, 'added 3 (one needs a category), fixed 1, removed 1', JSON.stringify(ap.data));
ok(ap.data.skipped?.some((s) => s.why === 'pick a category') && ap.data.skipped.some((s) => s.i === 999) && ap.data.skipped.some((s) => s.id === 123456789), 'rows without a category, unknown rows and foreign ids are skipped, not applied');
ok((await call('POST', '/api/import/apply', a.token, { token: R.token, add: [{ i: miss('zomato').i, categoryId: a.cat('Food') }] })).status === 409, 'the same review cannot be applied twice');
const after = (await call('GET', '/api/dashboard/summary', a.token)).data;
ok(Math.abs((after.income - before.income) - 1500) < 0.01, 'income went up by exactly ₹1,500', `${before.income} -> ${after.income}`);
const exp = (await call('GET', '/api/expenses', a.token)).data;
ok(exp.filter((e) => e.merchant === 'Myntra').length === 1, 'only one Myntra left');
ok(exp.find((e) => e.merchant === 'Uber')?.amount * 1 === 1200, 'Uber corrected to ₹1,200');
ok(exp.some((e) => e.merchant === 'Zomato' && e.category_name === 'Food') && exp.some((e) => e.merchant === 'Netflix' && e.amount * 1 === 649), 'missing expenses saved with the chosen category');

console.log('\nUPLOAD THE SAME FILE AGAIN');
const again = (await call('POST', '/api/import/statement', a.token, { text: csv })).data;
ok(again.counts?.missing === 1 && again.missing[0].merchant?.toLowerCase().includes('random') && again.duplicates.length === 0 && again.amountDiffers.length === 0, 'now only the skipped shop is missing; nothing is added twice', JSON.stringify(again.counts));

console.log('\nSMS');
const sms = `Rs.649.00 debited from A/c XX1234 on ${dmy(1)} to VPA netflix@hdfc (UPI Ref No 412345671111).

Dear Customer, INR 2,310.50 spent on HDFC Bank Card XX5678 at DMART on ${iso(0)}. Avl bal: INR 45,000.00

Your OTP for transaction of Rs 5000 is 123456

Your a/c XX4321 is credited by Rs.12,000.00 on ${dmy(0)} by FREELANCE CLIENT. Avl Bal Rs.1,20,000`;
const s = await call('POST', '/api/import/sms', a.token, { text: sms });
ok(s.status === 200 && s.data.counts.rows === 3 && s.data.unreadable === 1, '3 transactions read, the OTP message ignored', JSON.stringify(s.data.counts));
ok(s.data.counts.matched === 1 && s.data.missing.length === 2, 'Netflix already saved; DMart and the freelance credit are missing');
ok(s.data.missing.find((m) => m.merchant === 'Dmart')?.suggested?.categoryName === 'Food', 'DMart guessed as Food');
ok((await call('POST', '/api/import/sms', a.token, { text: 'hello there' })).status === 422, 'text without transactions: clear 422');

console.log('\nPHOTO / PDF (local AI stand-in)');
const photo = await call('POST', '/api/import/statement', a.token, { fileBase64: Buffer.from('fake image').toString('base64'), mimeType: 'image/jpeg' });
ok(photo.status === 200 && photo.data.counts.rows >= 1 && photo.data.source === 'photo', 'a passbook photo is read into rows', JSON.stringify(photo.data).slice(0, 160));
ok((await call('POST', '/api/import/statement', a.token, { fileBase64: 'abc', mimeType: 'text/html' })).status === 400, 'unsupported file type refused');
ok((await call('POST', '/api/import/statement', a.token, { text: 'just,some\n1,2' })).status === 422, 'a CSV without date/description columns: clear 422');
ok((await call('POST', '/api/import/statement', null, { text: csv })).status === 401, 'needs login');

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
