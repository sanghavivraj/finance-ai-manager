// Finds repeating payments (subscriptions, rent, SIPs): same merchant, similar amount, regular gaps.
import { pool } from '../config/db.js';
import { merchantKey } from './merchantMemory.js';

const DAY = 864e5;
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Pure: rows are {merchant, amount, date}. Returns [{merchant, amount, every:'month'|'week', count, lastDate, nextExpected, perYear}]. */
export function findRecurring(rows) {
  const groups = new Map();
  for (const r of rows) {
    const key = merchantKey(r.merchant); const amt = parseFloat(r.amount);
    if (!key || !Number.isFinite(amt)) continue;
    if (!groups.has(key)) groups.set(key, { name: r.merchant, items: [] });
    groups.get(key).items.push({ amt, t: new Date(r.date).getTime() });
  }
  const out = [];
  for (const { name, items } of groups.values()) {
    if (items.length < 3) continue;
    items.sort((a, b) => a.t - b.t);
    const gaps = items.slice(1).map((x, i) => Math.round((x.t - items[i].t) / DAY));
    const amt = median(items.map((i) => i.amt));
    const steady = items.every((i) => Math.abs(i.amt - amt) <= amt * 0.1);
    const g = median(gaps);
    const every = g >= 26 && g <= 35 ? 'month' : g >= 6 && g <= 8 ? 'week' : null;
    const regular = every && gaps.every((d) => (every === 'month' ? d >= 24 && d <= 37 : d >= 5 && d <= 9));
    if (!steady || !regular) continue;
    const last = items[items.length - 1].t;
    out.push({ merchant: name, amount: Math.round(amt * 100) / 100, every, count: items.length, lastDate: new Date(last).toISOString().split('T')[0],
      nextExpected: new Date(last + (every === 'month' ? 30 : 7) * DAY).toISOString().split('T')[0], perYear: Math.round(amt * (every === 'month' ? 12 : 52)) });
  }
  return out.sort((a, b) => b.perYear - a.perYear);
}

export async function detectRecurring(userId, db = pool) {
  const { rows } = await db.query(
    `SELECT COALESCE(NULLIF(e.merchant, ''), e.item_name) AS merchant, e.amount, e.date
     FROM expenses e WHERE e.user_id = $1 AND e.date >= CURRENT_DATE - INTERVAL '150 days'
       AND COALESCE(NULLIF(e.merchant, ''), e.item_name) IS NOT NULL`, [userId]);
  return findRecurring(rows);
}
