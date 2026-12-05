// The numbers the AI is allowed to talk about. Everything is calculated HERE, in code (services/money.js),
// so the AI explains figures instead of inventing them. Only totals per category are sent, not the whole ledger.
import { pool } from '../config/db.js';
import { monthFigures, livingSeries, currentMonth, previousMonth, daysInMonth, isTransfer } from '../services/money.js';
import { detectRecurring } from '../services/recurring.js';

const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? Math.round(x * 100) / 100 : 0; };

export async function buildFacts(userId, now = new Date()) {
  const cur = currentMonth(now), prev = previousMonth(cur);
  const [f, p, series, goalRows, merchants, recent, recurring] = await Promise.all([
    monthFigures(userId, cur), monthFigures(userId, prev), livingSeries(userId, 6),
    pool.query(`SELECT name, target_amount, current_amount, deadline FROM goals WHERE user_id=$1 ORDER BY id`, [userId]),
    pool.query(`SELECT COALESCE(NULLIF(e.merchant,''), e.item_name) AS name, SUM(e.amount) AS total, COUNT(*) AS count
                FROM expenses e JOIN categories c ON c.id = e.category_id
                WHERE e.user_id=$1 AND e.date >= CURRENT_DATE - INTERVAL '90 days' AND LOWER(c.name) NOT IN ('savings','investments')
                  AND COALESCE(NULLIF(e.merchant,''), e.item_name) IS NOT NULL
                GROUP BY 1 ORDER BY total DESC LIMIT 8`, [userId]),
    pool.query(`SELECT e.date, COALESCE(NULLIF(e.merchant,''), e.item_name, e.description) AS what, c.name AS category, e.amount
                FROM expenses e JOIN categories c ON c.id = e.category_id WHERE e.user_id=$1 ORDER BY e.date DESC, e.id DESC LIMIT 8`, [userId]),
    detectRecurring(userId),
  ]);

  const day = now.getDate(), dim = daysInMonth(cur), daysLeft = Math.max(1, dim - day + 1);
  const budgetBy = new Map(f.budgetRows.map((b) => [b.category_id, n(b.amount)]));
  const categories = f.spendingRows.filter((r) => !isTransfer(r.category_name) && (n(r.spent) > 0 || budgetBy.has(r.category_id))).map((r) => {
    const spent = n(r.spent), budget = budgetBy.get(r.category_id) ?? null;
    return { name: r.category_name, spent, budget, remaining: budget === null ? null : n(budget - spent),
      usedPercent: budget ? Math.round((spent / budget) * 100) : null,
      status: budget === null ? 'no budget' : spent > budget ? 'over budget' : spent >= budget * 0.8 ? 'close to limit' : 'on track' };
  });
  const transfers = f.spendingRows.filter((r) => isTransfer(r.category_name) && n(r.spent) > 0).map((r) => ({ name: r.category_name, amount: n(r.spent) }));
  const burn = f.living / Math.max(1, day);
  return {
    today: now.toISOString().split('T')[0],
    currency: 'INR (₹)',
    month: { name: now.toLocaleString('en-IN', { month: 'long', year: 'numeric' }), day, daysInMonth: dim, daysLeft },
    income: n(f.income), spent: n(f.living), movedToSavingsAndInvestments: n(f.saved), moneyLeft: n(f.remaining),
    lastMonthSpent: n(p.living), changeVsLastMonthPercent: p.living > 0 ? Math.round(((f.living - p.living) / p.living) * 100) : null,
    spendingPerDaySoFar: n(burn), projectedMonthEndSpend: n(burn * dim),
    safeToSpendPerDay: n(Math.max(0, f.remaining) / daysLeft),
    categories, transfers,
    goals: goalRows.rows.map((g) => {
      const target = n(g.target_amount), saved = n(g.current_amount);
      const months = g.deadline ? Math.max(1, Math.round((new Date(g.deadline) - now) / (30 * 864e5))) : null;
      return { name: g.name, target, saved, percent: target ? Math.round((saved / target) * 100) : 0, deadline: g.deadline ? new Date(g.deadline).toISOString().split('T')[0] : null,
        monthlyNeeded: months && target > saved && new Date(g.deadline) > now ? n((target - saved) / months) : null };
    }),
    topMerchantsLast90Days: merchants.rows.map((m) => ({ name: m.name, total: n(m.total), times: Number(m.count) })),
    lastExpenses: recent.rows.map((e) => ({ date: new Date(e.date).toISOString().split('T')[0], what: e.what, category: e.category, amount: n(e.amount) })),
    recurringPayments: recurring.slice(0, 6),
    spendingLast6Months: series.map((s) => ({ month: s.month, year: s.year, spent: n(s.total) })),
  };
}

/** Every number and every word that appears in the facts, so we can check what the AI quotes. */
export function factIndex(facts) {
  const numbers = new Set(), words = new Set();
  const walk = (v) => {
    if (typeof v === 'number' && Number.isFinite(v)) { numbers.add(Math.round(v)); numbers.add(Math.round(Math.abs(v))); }
    else if (typeof v === 'string') words.add(v.toLowerCase());
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(facts);
  return { numbers, words };
}

/** Rupee-like numbers written in a piece of text: "₹8,355" "Rs. 1,00,000" "₹ 450.50". */
export function moneyNumbersIn(text) {
  return [...String(text || '').matchAll(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)/gi)].map((m) => Math.round(parseFloat(m[1].replace(/,/g, ''))));
}

/** Strict check for the tool-using assistant: a figure must be a known number, or a sum/difference of two known numbers
 * that BOTH appear in the answer too ("₹12,000 of ₹30,000, ₹18,000 to go"). Hidden maths ("₹2,280" alone) is flagged. */
export function unverifiedFiguresStrict(answer, known) {
  const { numbers } = factIndex(known);
  const shown = moneyNumbersIn(answer).filter((v) => numbers.has(v));
  return moneyNumbersIn(answer).filter((v) => {
    if (numbers.has(v) || v === 0) return false;
    for (let i = 0; i < shown.length; i++) for (let j = i; j < shown.length; j++) {
      if (i !== j && (Math.abs(shown[i] + shown[j] - v) <= 1 || Math.abs(shown[i] - shown[j] - v) <= 1 || Math.abs(shown[j] - shown[i] - v) <= 1)) return false;
    }
    return true;
  });
}

/** Which quoted figures could we NOT find in the facts? (A derived figure such as a sum is allowed if it adds up.) */
export function unverifiedFigures(answer, facts) {
  const { numbers } = factIndex(facts);
  const known = [...numbers];
  return moneyNumbersIn(answer).filter((v) => {
    if (numbers.has(v) || v === 0) return false;
    // allow simple derived values: the sum or the difference of two known numbers (within ₹1 rounding)
    for (let i = 0; i < known.length; i++) for (let j = i; j < known.length; j++) {
      if (Math.abs(known[i] + known[j] - v) <= 1 || Math.abs(known[i] - known[j] - v) <= 1) return false;
    }
    return true;
  });
}
