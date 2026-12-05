// Tax helper (India): tracks tax-saving payments during the tax year (1 April to 31 March) and shows how much of each
// limit is used. These deductions apply ONLY under the OLD tax regime. This is guidance, not tax advice.
//
// Limits and section numbers: Income-tax Act, 2025 (in force from 1 April 2026) renumbered the sections but kept the limits.
// Check the Income Tax Department before relying on them, and update this table when the law changes.
import { pool } from '../config/db.js';

export const SECTIONS = {
  '80C': { newSection: '123', name: 'Investments & payments (PPF, ELSS, EPF/VPF, life insurance, tuition fees, home-loan principal, NSC, SSY, 5-year tax-saver FD)', limit: 150000,
    match: /\b(ppf|public provident|elss|tax ?saver|epf|vpf|provident fund|lic\b|life insurance|term (plan|insurance)|nsc|sukanya|ssy|tuition|school fee|ulip|home loan principal)\b/i },
  '80D': { newSection: '126', name: 'Health insurance (you, family and parents)', limit: 25000, seniorLimit: 50000, parentsLimit: 25000, seniorParentsLimit: 50000,
    match: /\b(health insurance|mediclaim|medical insurance|star health|niva bupa|care health|hdfc ergo|icici lombard health|aditya birla health|preventive health check)\b/i },
  '80CCD(1B)': { newSection: null, name: 'Extra NPS contribution (on top of 80C)', limit: 50000, match: /\b(nps|national pension)\b/i },
  RENT: { newSection: null, name: 'Rent paid (for HRA, or 80GG if you get no HRA)', limit: null, match: /\b(rent|house rent|landlord)\b/i },
};
const n = (v) => Math.round(parseFloat(v) * 100) / 100;
const iso = (d) => new Date(d).toISOString().slice(0, 10);

/** Tax year that contains `date`: 2026 means 1 Apr 2026 – 31 Mar 2027. */
export function taxYear(date = new Date()) {
  const d = new Date(date); const fy = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return { fy, from: `${fy}-04-01`, to: `${fy + 1}-03-31`, label: `${fy}-${String(fy + 1).slice(2)}` };
}

/** Which section an expense belongs to (pure). Rent only counts in Bills; insurance/investments in any category. */
export function classify(e) {
  const text = `${e.merchant || ''} ${e.item_name || ''} ${e.description || ''}`;
  for (const [sec, s] of Object.entries(SECTIONS)) if (s.match.test(text)) { if (sec === 'RENT' && e.category && !/bills/i.test(e.category)) continue; return sec; }
  return null;
}

export async function taxSummary(userId, { now = new Date(), db = pool, senior = false, parents = 'none' } = {}) {
  const ty = taxYear(now);
  const [exp, items] = await Promise.all([
    db.query(`SELECT e.id, e.amount, e.date, e.merchant, e.item_name, e.description, c.name AS category FROM expenses e JOIN categories c ON c.id=e.category_id
              WHERE e.user_id=$1 AND e.date BETWEEN $2 AND $3 ORDER BY e.date`, [userId, ty.from, ty.to]),
    db.query(`SELECT id, section, label, amount, date, expense_id, kind FROM tax_items WHERE user_id=$1 AND fy=$2 ORDER BY date NULLS LAST, id`, [userId, ty.fy]),
  ]);
  const excluded = new Set(items.rows.filter((i) => i.kind === 'exclude').map((i) => i.expense_id));
  const bySec = Object.fromEntries(Object.keys(SECTIONS).map((k) => [k, { items: [], total: 0 }]));
  for (const e of exp.rows) {
    const sec = classify(e); if (!sec || excluded.has(e.id)) continue;
    bySec[sec].items.push({ source: 'detected', expenseId: e.id, label: e.merchant || e.item_name || e.description, amount: n(e.amount), date: iso(e.date) });
  }
  for (const i of items.rows.filter((x) => x.kind === 'manual' && bySec[x.section])) bySec[i.section].items.push({ source: 'added', id: i.id, label: i.label, amount: n(i.amount), date: i.date ? iso(i.date) : null });
  const daysLeft = Math.max(0, Math.ceil((new Date(`${ty.to}T23:59:59`) - now) / 864e5));
  const sections = Object.entries(SECTIONS).map(([k, s]) => {
    const total = n(bySec[k].items.reduce((t, x) => t + x.amount, 0));
    let limit = s.limit;
    if (k === '80D') limit = (senior ? s.seniorLimit : s.limit) + (parents === 'senior' ? s.seniorParentsLimit : parents === 'yes' ? s.parentsLimit : 0);
    const counted = limit == null ? total : Math.min(total, limit);
    return { section: k, newSection: s.newSection, name: s.name, limit, used: total, counted, remaining: limit == null ? null : n(Math.max(0, limit - total)), items: bySec[k].items };
  });
  const deductible = n(sections.filter((s) => s.limit != null).reduce((t, s) => t + s.counted, 0));
  const tips = [];
  const c80 = sections.find((s) => s.section === '80C'), d80 = sections.find((s) => s.section === '80D'), nps = sections.find((s) => s.section === '80CCD(1B)');
  if (c80.remaining > 0) tips.push(`You can still use ₹${c80.remaining.toLocaleString('en-IN')} of the 80C limit before 31 March (for example PPF or ELSS).`);
  if (d80.used === 0) tips.push('No health insurance premium found this year. A family health policy can also lower tax under 80D (old regime).');
  if (nps.used === 0) tips.push('NPS gives an extra ₹50,000 deduction on top of 80C under the old regime.');
  return { taxYear: ty, daysLeft, sections, deductibleUnderOldRegime: deductible,
    // a simple estimate of tax saved at each slab rate (30% / 20% / 5%) plus 4% cess, so the user sees the size of the benefit
    estimatedSaving: { at30: Math.round(deductible * 0.312), at20: Math.round(deductible * 0.208), at5: Math.round(deductible * 0.052) },
    tips,
    note: 'These deductions count only if you choose the OLD tax regime. Under the NEW regime (the default) they do not apply, but income up to ₹12 lakh (₹12.75 lakh for salaried people) can be tax-free. From 1 April 2026 the sections have new numbers under the Income-tax Act, 2025 (80C is now 123, 80D is now 126); the limits are the same. This is a guide, not tax advice.' };
}

export async function addTaxItem(userId, { section, label, amount, date }, { now = new Date(), db = pool } = {}) {
  if (!SECTIONS[section]) { const e = new Error('Unknown section'); e.status = 400; throw e; }
  const ty = taxYear(date ? new Date(date) : now);
  const { rows } = await db.query(`INSERT INTO tax_items (user_id, fy, section, label, amount, date, kind) VALUES ($1,$2,$3,$4,$5,$6,'manual') RETURNING id`,
    [userId, ty.fy, section, String(label).slice(0, 80), amount, date || iso(now)]);
  return rows[0].id;
}
export async function excludeExpense(userId, expenseId, { now = new Date(), db = pool } = {}) {
  const { rows } = await db.query(`SELECT date FROM expenses WHERE id=$1 AND user_id=$2`, [expenseId, userId]);
  if (!rows[0]) return false;
  await db.query(`INSERT INTO tax_items (user_id, fy, section, expense_id, kind) VALUES ($1,$2,'X',$3,'exclude')`, [userId, taxYear(rows[0].date).fy, expenseId]);
  return true;
}
export async function removeTaxItem(userId, id, db = pool) {
  const { rowCount } = await db.query(`DELETE FROM tax_items WHERE id=$1 AND user_id=$2`, [id, userId]);
  return rowCount > 0;
}
