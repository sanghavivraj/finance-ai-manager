// Compare bank rows (passbook, statement, SMS) with what the user already saved in FinanceAI.
// Result: what is missing from the app, what may be saved twice, and where the amount differs.
// Nothing is changed here: the user picks what to apply, and it runs through a signed, single-use confirmation.
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { merchantKey, suggestCategory } from './merchantMemory.js';
import { createExpense, createIncome, deleteExpense, setExpenseAmount } from './ledger.js';

const secret = () => { if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set'); return process.env.JWT_SECRET; };
const DAY = 864e5;
const days = (a, b) => Math.abs(new Date(a) - new Date(b)) / DAY;
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const num = (v) => Math.round(parseFloat(v) * 100) / 100;

// Plain-word category guesses when this user has no history with the merchant yet
const RULES = [
  ['Investments', /\b(sip|zerodha|groww|upstox|mutual fund|\bmf\b|ppf|nps|stocks?|demat|kuvera|coin by)\b/i],
  ['Savings', /\b(fixed deposit|recurring deposit|\bfd\b|\brd\b|to savings|sweep)\b/i],
  ['Food', /\b(swiggy|zomato|blinkit|zepto|instamart|bigbasket|dmart|grocer|restaurant|cafe|food|dominos|mcdonald|kfc|pizza|bakery|starbucks|chai|dunzo)\b/i],
  ['Transport', /\b(uber|ola|rapido|metro|irctc|railway|petrol|fuel|diesel|cng|hpcl|bpcl|iocl|indian oil|shell|fastag|toll|parking|redbus|indigo|air india|makemytrip)\b/i],
  ['Shopping', /\b(amazon|flipkart|myntra|ajio|nykaa|zara|h&m|meesho|reliance trends|croma|decathlon|tata cliq|lifestyle|westside|snitch)\b/i],
  ['Entertainment', /\b(netflix|spotify|hotstar|prime video|bookmyshow|pvr|inox|youtube|sony liv|zee5|steam|playstation)\b/i],
  ['Bills', /\b(electricity|bescom|msedcl|tata power|adani|airtel|jio|vodafone|\bvi\b|bsnl|broadband|recharge|rent|emi|loan|insurance|lic|premium|hospital|pharmacy|apollo|medplus|clinic|gas|water bill|maintenance|society|school|fees|atm)\b/i],
];

async function categoriesFor(userId, db) {
  const { rows } = await db.query(`SELECT c.id, c.name FROM categories c
    WHERE NOT EXISTS (SELECT 1 FROM user_disabled_categories d WHERE d.user_id=$1 AND d.category_id=c.id) ORDER BY c.id`, [userId]);
  return rows;
}
async function suggestFor(userId, r, cats, db) {
  if (r.direction === 'in') return null;
  const learned = r.merchant ? await suggestCategory(userId, r.merchant, db) : null;
  if (learned) return { categoryId: learned.category_id, categoryName: learned.name, why: `You usually put ${r.merchant} in ${learned.name}` };
  const text = `${r.merchant ?? ''} ${r.description ?? ''}`;
  for (const [name, re] of RULES) if (re.test(text)) { const c = cats.find((x) => x.name === name); if (c) return { categoryId: c.id, categoryName: c.name, why: 'Guessed from the name' }; }
  return null;                                                    // unknown: the user picks
}
const similar = (a, b) => {
  const ka = merchantKey(a), kb = merchantKey(b);
  if (!ka || !kb) return false;
  return ka.includes(kb) || kb.includes(ka) || ka.split(' ').some((w) => w.length >= 4 && kb.split(' ').includes(w));
};

/** Compare bank rows with the user's saved expenses and incomes. */
export async function reconcile(userId, rows, { source = 'statement', db = pool, now = new Date() } = {}) {
  const list = rows.filter((r) => r && r.amount > 0 && r.date).map((r, i) => ({ ...r, i, merchant: r.merchant || (/\batm\b/i.test(r.description) ? 'ATM cash' : null) }));
  if (!list.length) return { source, period: null, counts: { rows: 0, matched: 0, missing: 0, duplicates: 0, amountDiffers: 0 }, missing: [], duplicates: [], amountDiffers: [], token: null };
  const from = list.reduce((m, r) => (r.date < m ? r.date : m), list[0].date), to = list.reduce((m, r) => (r.date > m ? r.date : m), list[0].date);
  const [exp, inc, cats] = await Promise.all([
    db.query(`SELECT e.id, e.amount, e.date, e.merchant, e.description, c.name AS category FROM expenses e JOIN categories c ON c.id=e.category_id
              WHERE e.user_id=$1 AND e.date BETWEEN $2::date - 3 AND $3::date + 3 ORDER BY e.date, e.id`, [userId, from, to]),
    db.query(`SELECT id, amount, date, source FROM incomes WHERE user_id=$1 AND date BETWEEN $2::date - 3 AND $3::date + 3 ORDER BY date, id`, [userId, from, to]),
    categoriesFor(userId, db),
  ]);
  const app = { out: exp.rows.map((e) => ({ kind: 'expense', id: e.id, amount: num(e.amount), date: iso(e.date), name: e.merchant || e.description, category: e.category, used: false })),
    in: inc.rows.map((e) => ({ kind: 'income', id: e.id, amount: num(e.amount), date: iso(e.date), name: e.source, used: false })) };

  // 1. exact matches: same amount, date within 3 days, closest date first, similar name breaks ties
  const unmatched = [];
  for (const r of [...list].sort((a, b) => a.date.localeCompare(b.date))) {
    const best = app[r.direction].filter((a) => !a.used && Math.abs(a.amount - r.amount) < 0.01 && days(a.date, r.date) <= 3)
      .sort((a, b) => days(a.date, r.date) - days(b.date, r.date) || Number(similar(b.name, r.merchant)) - Number(similar(a.name, r.merchant)))[0];
    if (best) { best.used = true; best.matchedRow = r.i; } else unmatched.push(r);
  }
  // 2. same payee and day, different amount
  const amountDiffers = [], missingRows = [];
  for (const r of unmatched) {
    const near = app[r.direction].find((a) => !a.used && days(a.date, r.date) <= 2 && similar(a.name, r.merchant) && Math.abs(a.amount - r.amount) <= Math.max(a.amount, r.amount) * 0.5);
    if (near) { near.used = true; amountDiffers.push({ row: r, entry: { kind: near.kind, id: near.id, amount: near.amount, date: near.date, name: near.name, category: near.category } }); }
    else missingRows.push(r);
  }
  // 3. saved twice in the app: same amount + day + payee more often than the bank shows it
  const groups = new Map();
  for (const a of [...app.out, ...app.in]) {
    if (a.date < from || a.date > to) continue;
    const k = `${a.kind}|${a.amount}|${a.date}|${merchantKey(a.name)}`;
    if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a);
  }
  const duplicates = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const inBank = g.filter((a) => a.matchedRow !== undefined).length;
    const extra = g.filter((a) => a.matchedRow === undefined).slice(0, g.length - Math.max(1, inBank));
    for (const a of extra) duplicates.push({ kind: a.kind, id: a.id, amount: a.amount, date: a.date, name: a.name, category: a.category, timesSaved: g.length, timesInBank: inBank });
  }
  const missing = [];
  for (const r of missingRows) missing.push({ row: r, kind: r.direction === 'in' ? 'income' : 'expense', suggested: await suggestFor(userId, r, cats, db) });

  // everything the user may apply is signed: the client sends back only indexes and category choices
  const token = jwt.sign({ purpose: 'import', uid: userId, jti: crypto.randomUUID(), source,
    m: missing.map((x) => [x.row.i, x.kind, x.row.date, x.row.amount, (x.row.merchant || '').slice(0, 60), x.row.description.slice(0, 120)]),
    f: amountDiffers.filter((x) => x.entry.kind === 'expense').map((x) => [x.row.i, x.entry.id, x.row.amount]),
    d: duplicates.filter((x) => x.kind === 'expense').map((x) => x.id) }, secret(), { expiresIn: '30m' });
  return {
    source, period: { from, to },
    counts: { rows: list.length, matched: list.length - unmatched.length, missing: missing.length, duplicates: duplicates.length, amountDiffers: amountDiffers.length },
    missing: missing.map((x) => ({ i: x.row.i, kind: x.kind, date: x.row.date, amount: x.row.amount, merchant: x.row.merchant, description: x.row.description, check: x.row.check, suggested: x.suggested })),
    amountDiffers: amountDiffers.map((x) => ({ i: x.row.i, bankAmount: x.row.amount, date: x.row.date, merchant: x.row.merchant, entry: x.entry })),
    duplicates,
    categories: cats,
    token,
  };
}

/** Apply what the user ticked. Single use: the same review cannot be applied twice. */
export async function applyImport(userId, token, { add = [], fix = [], remove = [] } = {}, db = pool) {
  let t;
  try { t = jwt.verify(token, secret()); } catch { const e = new Error('This review expired. Please upload it again.'); e.status = 400; throw e; }
  if (t.purpose !== 'import' || t.uid !== userId) { const e = new Error('This review is not valid.'); e.status = 403; throw e; }
  const claim = await db.query(`INSERT INTO ai_actions (user_id, type, params, summary, proposal_id) VALUES ($1,'import',$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`,
    [userId, JSON.stringify({ add: add.length, fix: fix.length, remove: remove.length }), `import from ${t.source}`, t.jti]);
  if (claim.rowCount === 0) { const e = new Error('This review was already applied.'); e.status = 409; throw e; }
  const cats = await categoriesFor(userId, db);
  const result = { added: 0, fixed: 0, removed: 0, skipped: [] };
  const byIndex = new Map(t.m.map((m) => [m[0], m]));
  for (const a of add) {
    const m = byIndex.get(Number(a?.i));
    if (!m) { result.skipped.push({ i: a?.i, why: 'not in this review' }); continue; }
    byIndex.delete(Number(a.i));                                  // each row at most once
    const [, kind, date, amount, merchant, description] = m;
    try {
      if (kind === 'income') { await createIncome(userId, { source: (merchant || description || 'Bank credit').slice(0, 50), amount, date }, db); result.added++; continue; }
      const cat = cats.find((c) => c.id === Number(a.categoryId));
      if (!cat) { result.skipped.push({ i: a.i, why: 'pick a category' }); continue; }
      await createExpense(userId, { category_id: cat.id, amount, date, merchant: merchant || null, description: `From bank: ${description}`.slice(0, 255), payment_method: 'bank' });
      result.added++;
    } catch (e) { result.skipped.push({ i: a.i, why: e.message }); }
  }
  const fixes = new Map(t.f.map((f) => [f[0], f]));
  for (const i of fix) {
    const f = fixes.get(Number(i)); if (!f) { result.skipped.push({ i, why: 'not in this review' }); continue; }
    fixes.delete(Number(i));
    const ok = await setExpenseAmount(userId, f[1], f[2], db).catch((e) => { result.skipped.push({ i, why: e.message }); return null; });
    if (ok) result.fixed++;
  }
  const allowed = new Set(t.d);
  for (const id of remove) {
    if (!allowed.has(Number(id))) { result.skipped.push({ id, why: 'not in this review' }); continue; }
    allowed.delete(Number(id));
    if (await deleteExpense(userId, Number(id), db)) result.removed++;
  }
  return result;
}
