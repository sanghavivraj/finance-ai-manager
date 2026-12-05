// Money leak finder: subscriptions that got more expensive, the same charge twice, and refunds that never came.
import { pool } from '../config/db.js';
import { merchantKey } from './merchantMemory.js';

const DAY = 864e5;
const n = (v) => Math.round(parseFloat(v) * 100) / 100;
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Pure. A merchant charged at a regular rhythm whose latest charge is higher than its usual price. */
export function findPriceIncreases(rows) {
  const groups = new Map();
  for (const r of rows) {
    const k = merchantKey(r.merchant); if (!k) continue;
    if (!groups.has(k)) groups.set(k, { name: r.merchant, items: [] });
    groups.get(k).items.push({ amt: n(r.amount), t: new Date(r.date).getTime(), date: iso(r.date) });
  }
  const out = [];
  for (const [k, { name, items }] of groups) {
    if (items.length < 3) continue;
    items.sort((a, b) => a.t - b.t);
    const gaps = items.slice(1).map((x, i) => Math.round((x.t - items[i].t) / DAY));
    const g = median(gaps), every = g >= 26 && g <= 35 ? 'month' : g >= 6 && g <= 8 ? 'week' : null;
    if (!every || !gaps.every((d) => (every === 'month' ? d >= 24 && d <= 37 : d >= 5 && d <= 9))) continue;
    const last = items[items.length - 1], before = items.slice(0, -1), usual = median(before.map((x) => x.amt));
    const steadyBefore = before.every((x) => Math.abs(x.amt - usual) <= usual * 0.05);
    if (!steadyBefore || !(last.amt - usual >= 10 && last.amt >= usual * 1.03)) continue;
    const increase = n(last.amt - usual);
    out.push({ key: `price:${k}:${last.date}`, merchant: name, from: n(usual), to: last.amt, increase, every, since: last.date, extraPerYear: Math.round(increase * (every === 'month' ? 12 : 52)) });
  }
  return out.sort((a, b) => b.extraPerYear - a.extraPerYear);
}

/** Pure. Same merchant and same amount within 3 days (not savings transfers). */
export function findDoubleCharges(rows) {
  const out = [], sorted = [...rows].sort((a, b) => new Date(a.date) - new Date(b.date) || a.id - b.id);
  const used = new Set();
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]; if (used.has(a.id) || !merchantKey(a.merchant)) continue;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if ((new Date(b.date) - new Date(a.date)) / DAY > 3) break;
      if (used.has(b.id) || merchantKey(b.merchant) !== merchantKey(a.merchant) || Math.abs(n(a.amount) - n(b.amount)) > 0.005) continue;
      used.add(a.id); used.add(b.id);
      out.push({ key: `double:${a.id}:${b.id}`, merchant: a.merchant, amount: n(a.amount), first: { id: a.id, date: iso(a.date) }, second: { id: b.id, date: iso(b.date) } });
      break;
    }
  }
  return out;
}

export async function findLeaks(userId, { now = new Date(), db = pool } = {}) {
  const [hist, recent, refunds, dismissed] = await Promise.all([
    db.query(`SELECT COALESCE(NULLIF(e.merchant,''), e.item_name) AS merchant, e.amount, e.date FROM expenses e JOIN categories c ON c.id=e.category_id
              WHERE e.user_id=$1 AND e.date >= $2::date - 400 AND LOWER(c.name) NOT IN ('savings','investments') AND COALESCE(NULLIF(e.merchant,''), e.item_name) IS NOT NULL`, [userId, iso(now)]),
    db.query(`SELECT e.id, COALESCE(NULLIF(e.merchant,''), e.item_name) AS merchant, e.amount, e.date FROM expenses e JOIN categories c ON c.id=e.category_id
              WHERE e.user_id=$1 AND e.date >= $2::date - 60 AND LOWER(c.name) NOT IN ('savings','investments')`, [userId, iso(now)]),
    db.query(`SELECT e.id, COALESCE(NULLIF(e.merchant,''), e.item_name, e.description) AS merchant, e.amount, e.date, e.refund_expected_at,
                (SELECT i.date FROM incomes i WHERE i.user_id=e.user_id AND i.date >= e.date AND ABS(i.amount - e.amount) <= GREATEST(1, e.amount * 0.01)
                   AND (i.source ILIKE '%refund%' OR i.source ILIKE '%reversal%' OR (COALESCE(e.merchant,'') <> '' AND i.source ILIKE '%' || e.merchant || '%'))
                 ORDER BY i.date LIMIT 1) AS refunded_on
              FROM expenses e WHERE e.user_id=$1 AND e.refund_expected_at IS NOT NULL`, [userId]),
    db.query(`SELECT leak_key FROM leak_dismissals WHERE user_id=$1`, [userId]),
  ]);
  const gone = new Set(dismissed.rows.map((r) => r.leak_key));
  const priceIncreases = findPriceIncreases(hist.rows).filter((x) => !gone.has(x.key));
  const doubleCharges = findDoubleCharges(recent.rows).filter((x) => !gone.has(x.key));
  const missingRefunds = refunds.rows.filter((r) => !r.refunded_on).map((r) => {
    const waiting = Math.floor((now - new Date(r.refund_expected_at)) / DAY);
    return { key: `refund:${r.id}`, expenseId: r.id, merchant: r.merchant, amount: n(r.amount), paidOn: iso(r.date), waitingDays: waiting, late: waiting >= 7 };
  }).filter((x) => !gone.has(x.key));
  const arrivedRefunds = refunds.rows.filter((r) => r.refunded_on).map((r) => ({ expenseId: r.id, merchant: r.merchant, amount: n(r.amount), refundedOn: iso(r.refunded_on) }));
  const atRisk = n(priceIncreases.reduce((s, x) => s + x.extraPerYear, 0));
  const doubleTotal = n(doubleCharges.reduce((s, x) => s + x.amount, 0)), refundTotal = n(missingRefunds.filter((x) => x.late).reduce((s, x) => s + x.amount, 0));
  return { priceIncreases, doubleCharges, missingRefunds, arrivedRefunds, totals: { extraPerYearFromPriceRises: atRisk, possibleDoubleCharges: doubleTotal, lateRefunds: refundTotal },
    count: priceIncreases.length + doubleCharges.length + missingRefunds.filter((x) => x.late).length };
}

export async function dismissLeak(userId, key, db = pool) {
  if (typeof key !== 'string' || !/^(price|double|refund):[\w:. ऀ-ॿ઀-૿-]{1,180}$/.test(key)) { const e = new Error('Unknown alert'); e.status = 400; throw e; }
  await db.query(`INSERT INTO leak_dismissals (user_id, leak_key) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [userId, key]);
}

/** Mark (or unmark) an expense as "a refund is coming". */
export async function setRefundExpected(userId, expenseId, expected, db = pool) {
  const { rowCount } = await db.query(`UPDATE expenses SET refund_expected_at = ${expected ? 'COALESCE(refund_expected_at, NOW())' : 'NULL'} WHERE id=$1 AND user_id=$2`, [expenseId, userId]);
  return rowCount > 0;
}
