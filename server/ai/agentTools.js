// Tools the AI can call to look things up. Every number is computed HERE (SQL + code) for the logged-in user only.
// The AI never sees other users' data, never writes anything, and cannot run its own queries.
import { pool } from '../config/db.js';
import { monthFigures, currentMonth, isTransfer } from '../services/money.js';
import { detectRecurring } from '../services/recurring.js';
import { forecast } from '../services/forecast.js';
import { findLeaks } from '../services/leaks.js';
import { taxSummary } from '../services/tax.js';

const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? Math.round(x * 100) / 100 : 0; };
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const str = (v, max = 60) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const int = (v, lo, hi) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : null; };
const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v)) ? v : null);
function range(args, defaultDays = 90, now = new Date()) {
  let to = day(args.to) || iso(now), from = day(args.from) || iso(new Date(new Date(to).getTime() - defaultDays * 864e5));
  if (from > to) [from, to] = [to, from];
  const earliest = iso(new Date(new Date(to).getTime() - 3 * 366 * 864e5));       // at most 3 years at once
  return { from: from < earliest ? earliest : from, to };
}
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const TOOL_DECLARATIONS = [
  { name: 'month_summary', description: 'Income, spending, savings and money left for one month, with spending and budget per category.',
    parametersJsonSchema: { type: 'object', properties: { month: { type: 'integer', description: '1-12, default this month' }, year: { type: 'integer' } } } },
  { name: 'search_transactions', description: 'Find the user\'s expenses or incomes by merchant/text, category, date range, amount range and weekday/weekend. Returns count, total, average, largest and up to 20 items.',
    parametersJsonSchema: { type: 'object', properties: {
      text: { type: 'string', description: 'merchant or note text, e.g. "swiggy"' }, category: { type: 'string', description: 'Food, Shopping, Transport, Bills, Entertainment, Savings or Investments' },
      from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' }, minAmount: { type: 'number' }, maxAmount: { type: 'number' },
      days: { type: 'string', enum: ['all', 'weekend', 'weekday'] }, kind: { type: 'string', enum: ['expense', 'income'] }, limit: { type: 'integer' } } } },
  { name: 'spending_breakdown', description: 'Total spending grouped by category, merchant, weekday or month for a date range (savings and investments excluded unless grouped by category).',
    parametersJsonSchema: { type: 'object', properties: { by: { type: 'string', enum: ['category', 'merchant', 'weekday', 'month'] }, from: { type: 'string' }, to: { type: 'string' }, top: { type: 'integer' } }, required: ['by'] } },
  { name: 'goals_status', description: 'All savings goals with saved amount, target, deadline and the monthly amount needed.', parametersJsonSchema: { type: 'object', properties: {} } },
  { name: 'what_if_saving', description: 'If the user saves a fixed amount every month, how many months until a goal (or a target amount) is reached, and on which date.',
    parametersJsonSchema: { type: 'object', properties: { monthlyAmount: { type: 'number' }, goal: { type: 'string', description: 'goal name, optional' }, target: { type: 'number', description: 'target amount when there is no goal' } }, required: ['monthlyAmount'] } },
  { name: 'can_afford', description: 'Can the user afford a purchase now or later? Uses money left this month and the average monthly surplus of the last 3 months.',
    parametersJsonSchema: { type: 'object', properties: { amount: { type: 'number' } }, required: ['amount'] } },
  { name: 'forecast_plan', description: 'A 12-month forecast from the user\'s last 6 months: average income, spending and monthly surplus; when a goal or target is reached if they save an extra amount each month; and whether a purchase in a given month is affordable. Use for "when will I reach", "can I afford X in <month>", "what if I save".',
    parametersJsonSchema: { type: 'object', properties: { monthlyAmount: { type: 'number', description: 'extra saving per month' }, goal: { type: 'string' }, target: { type: 'number' },
      purchaseAmount: { type: 'number' }, purchaseMonth: { type: 'string', description: 'YYYY-MM' } } } },
  { name: 'money_leaks', description: 'Subscriptions whose price went up, the same charge twice within 3 days, and refunds that have not arrived.', parametersJsonSchema: { type: 'object', properties: {} } },
  { name: 'tax_summary', description: 'Indian tax-saving items this tax year (80C, 80D, NPS 80CCD(1B), rent): used, limit and remaining. Valid only under the old tax regime.', parametersJsonSchema: { type: 'object', properties: {} } },
  { name: 'recurring_payments', description: 'Payments that repeat every week or month (subscriptions, rent, EMIs), with the next expected date.', parametersJsonSchema: { type: 'object', properties: {} } },
];

async function categoryId(name, db) {
  if (!str(name)) return null;
  const { rows } = await db.query(`SELECT id FROM categories WHERE LOWER(name)=LOWER($1)`, [str(name)]);
  return rows[0]?.id ?? null;
}

const TOOLS = {
  async month_summary(userId, a, db, now) {
    const cur = currentMonth(now);
    const month = int(a.month, 1, 12) ?? cur.month, year = int(a.year, 2000, cur.year) ?? cur.year;
    const f = await monthFigures(userId, { month, year }, db);
    const budgets = new Map(f.budgetRows.map((b) => [b.category_id, n(b.amount)]));
    return { month, year, income: n(f.income), spent: n(f.living), movedToSavingsAndInvestments: n(f.saved), moneyLeft: n(f.remaining),
      categories: f.spendingRows.filter((r) => n(r.spent) > 0 || budgets.has(r.category_id)).map((r) => ({ name: r.category_name, spent: n(r.spent), budget: budgets.get(r.category_id) ?? null })) };
  },
  async search_transactions(userId, a, db, now) {
    const { from, to } = range(a, 90, now); const limit = int(a.limit, 1, 20) ?? 10;
    if (a.kind === 'income') {
      const p = [userId, from, to]; let w = '';
      if (str(a.text)) { p.push(`%${str(a.text)}%`); w += ` AND source ILIKE $${p.length}`; }
      if (Number(a.minAmount) > 0) { p.push(Number(a.minAmount)); w += ` AND amount >= $${p.length}`; }
      if (Number(a.maxAmount) > 0) { p.push(Number(a.maxAmount)); w += ` AND amount <= $${p.length}`; }
      const { rows } = await db.query(`SELECT date, source AS what, amount FROM incomes WHERE user_id=$1 AND date BETWEEN $2 AND $3${w} ORDER BY date DESC`, p);
      return summarize(rows.map((r) => ({ date: iso(r.date), what: r.what, category: 'Income', amount: n(r.amount) })), limit, { from, to, kind: 'income' });
    }
    const p = [userId, from, to]; let w = '';
    if (str(a.text)) { p.push(`%${str(a.text)}%`); w += ` AND (e.merchant ILIKE $${p.length} OR e.description ILIKE $${p.length} OR e.item_name ILIKE $${p.length})`; }
    const cid = await categoryId(a.category, db); if (str(a.category) && !cid) return { error: `There is no category called "${str(a.category)}".` };
    if (cid) { p.push(cid); w += ` AND e.category_id = $${p.length}`; }
    if (Number(a.minAmount) > 0) { p.push(Number(a.minAmount)); w += ` AND e.amount >= $${p.length}`; }
    if (Number(a.maxAmount) > 0) { p.push(Number(a.maxAmount)); w += ` AND e.amount <= $${p.length}`; }
    if (a.days === 'weekend') w += ' AND EXTRACT(ISODOW FROM e.date) IN (6,7)';
    if (a.days === 'weekday') w += ' AND EXTRACT(ISODOW FROM e.date) BETWEEN 1 AND 5';
    const { rows } = await db.query(`SELECT e.date, COALESCE(NULLIF(e.merchant,''), e.item_name, e.description) AS what, c.name AS category, e.amount
      FROM expenses e JOIN categories c ON c.id=e.category_id WHERE e.user_id=$1 AND e.date BETWEEN $2 AND $3${w} ORDER BY e.date DESC, e.id DESC LIMIT 5000`, p);
    return summarize(rows.map((r) => ({ date: iso(r.date), what: r.what, category: r.category, amount: n(r.amount) })), limit, { from, to, kind: 'expense', days: a.days || 'all' });
  },
  async spending_breakdown(userId, a, db, now) {
    const { from, to } = range(a, 90, now); const top = int(a.top, 1, 12) ?? 8;
    const key = { category: 'c.name', merchant: "COALESCE(NULLIF(e.merchant,''), e.item_name, 'Other')", weekday: 'EXTRACT(DOW FROM e.date)::int', month: "to_char(e.date, 'YYYY-MM')" }[a.by];
    if (!key) return { error: 'by must be category, merchant, weekday or month' };
    const { rows } = await db.query(`SELECT ${key} AS k, SUM(e.amount) AS total, COUNT(*)::int AS count FROM expenses e JOIN categories c ON c.id=e.category_id
      WHERE e.user_id=$1 AND e.date BETWEEN $2 AND $3 ${a.by === 'category' ? '' : "AND LOWER(c.name) NOT IN ('savings','investments')"}
      GROUP BY 1 ORDER BY ${a.by === 'month' || a.by === 'weekday' ? '1' : 'total DESC'} LIMIT $4`, [userId, from, to, a.by === 'month' ? 40 : top]);
    return { from, to, by: a.by, rows: rows.map((r) => ({ name: a.by === 'weekday' ? WEEKDAYS[r.k] : String(r.k), total: n(r.total), count: r.count })), total: n(rows.reduce((s, r) => s + n(r.total), 0)) };
  },
  async goals_status(userId, _a, db, now) {
    const { rows } = await db.query(`SELECT name, target_amount, current_amount, deadline FROM goals WHERE user_id=$1 ORDER BY id`, [userId]);
    return { goals: rows.map((g) => {
      const target = n(g.target_amount), saved = n(g.current_amount), months = g.deadline ? Math.max(1, Math.ceil((new Date(g.deadline) - now) / (30.44 * 864e5))) : null;
      return { name: g.name, target, saved, remaining: n(Math.max(0, target - saved)), percent: target ? Math.round((saved / target) * 100) : 0, deadline: g.deadline ? iso(g.deadline) : null,
        monthlyNeeded: months && target > saved ? n((target - saved) / months) : null };
    }) };
  },
  async what_if_saving(userId, a, db, now) {
    const monthly = n(a.monthlyAmount); if (!(monthly > 0)) return { error: 'monthlyAmount must be more than 0' };
    let name = null, target = n(a.target), saved = 0;
    if (str(a.goal)) {
      const { rows } = await db.query(`SELECT name, target_amount, current_amount FROM goals WHERE user_id=$1`, [userId]);
      const q = str(a.goal).toLowerCase(), g = rows.find((x) => x.name.toLowerCase() === q) || rows.find((x) => x.name.toLowerCase().includes(q));
      if (!g) return { error: `No goal called "${str(a.goal)}". Goals: ${rows.map((x) => x.name).join(', ') || 'none'}` };
      name = g.name; target = n(g.target_amount); saved = n(g.current_amount);
    }
    if (!(target > 0)) return { error: 'Give a goal name or a target amount.' };
    const remaining = n(Math.max(0, target - saved)), months = Math.ceil(remaining / monthly);
    const reach = new Date(now.getFullYear(), now.getMonth() + months, 1);
    return { goal: name, target, alreadySaved: saved, remaining, monthlyAmount: monthly, monthsNeeded: months, reachedBy: `${reach.toLocaleString('en-IN', { month: 'long' })} ${reach.getFullYear()}` };
  },
  async can_afford(userId, a, db, now) {
    const amount = n(a.amount); if (!(amount > 0)) return { error: 'amount must be more than 0' };
    const cur = currentMonth(now), f = await monthFigures(userId, cur, db);
    const past = [];
    for (let k = 1; k <= 3; k++) { const d = new Date(now.getFullYear(), now.getMonth() - k, 1); past.push(await monthFigures(userId, { month: d.getMonth() + 1, year: d.getFullYear() }, db)); }
    const withData = past.filter((m) => m.income > 0 || m.living > 0);
    const avgSurplus = withData.length ? n(withData.reduce((s, m) => s + (m.income - m.living - m.saved), 0) / withData.length) : null;
    const left = n(f.remaining), daysLeft = Math.max(1, new Date(cur.year, cur.month, 0).getDate() - now.getDate() + 1);
    const monthsToSave = amount <= left ? 0 : avgSurplus > 0 ? Math.ceil((amount - Math.max(0, left)) / avgSurplus) : null;
    return { amount, moneyLeftThisMonth: left, leftAfterBuyingNow: n(left - amount), safePerDayAfterBuying: n(Math.max(0, left - amount) / daysLeft), averageMonthlySurplusLast3Months: avgSurplus,
      monthsToSaveIfNotNow: monthsToSave, verdict: amount <= left * 0.5 ? 'affordable now' : amount <= left ? 'affordable now but tight' : monthsToSave ? `save for about ${monthsToSave} month(s)` : 'not affordable on current savings' };
  },
  async forecast_plan(userId, a, db, now) {
    let purchase = null;
    if (Number(a.purchaseAmount) > 0) { const m = String(a.purchaseMonth || '').match(/^(\d{4})-(\d{2})$/); if (!m) return { error: 'purchaseMonth must be YYYY-MM' }; purchase = { amount: n(a.purchaseAmount), year: +m[1], month: +m[2] }; }
    const f = await forecast(userId, { extraMonthly: Math.max(0, n(a.monthlyAmount)), target: Number(a.target) > 0 ? n(a.target) : null, goal: str(a.goal), purchase, now, db });
    return { averages: f.averages, goal: f.goal, target: f.target, extraMonthly: f.extraMonthly, reachWithPlan: f.reachWithPlan, reachWithoutPlan: f.reachWithoutPlan, purchase: f.purchase,
      explanation: f.explanation, chart: f.series.map((x) => ({ month: x.label, pot: x.baseline, afterPurchase: x.withPlan, goalSaved: x.goalSaved })) };
  },
  async money_leaks(userId, _a, db, now) { const l = await findLeaks(userId, { now, db }); return { priceIncreases: l.priceIncreases.slice(0, 5), doubleCharges: l.doubleCharges.slice(0, 5), refundsNotArrived: l.missingRefunds.slice(0, 5), totals: l.totals }; },
  async tax_summary(userId, _a, db, now) { const t = await taxSummary(userId, { now, db }); return { taxYear: t.taxYear.label, daysLeft: t.daysLeft, sections: t.sections.map(({ items, ...x }) => ({ ...x, items: items.length })), deductibleUnderOldRegime: t.deductibleUnderOldRegime, tips: t.tips, note: t.note }; },
  async recurring_payments(userId, _a, db) { return { payments: (await detectRecurring(userId, db)).slice(0, 12) }; },
};

function summarize(items, limit, meta) {
  const total = n(items.reduce((s, x) => s + x.amount, 0));
  const largest = items.reduce((m, x) => (!m || x.amount > m.amount ? x : m), null);
  return { ...meta, count: items.length, total, average: items.length ? n(total / items.length) : 0, largest, items: items.slice(0, limit) };
}

/** Run one tool call from the AI. Unknown tools or bad arguments return an error object (never throw to the model). */
export async function runTool(userId, name, args, { db = pool, now = new Date() } = {}) {
  const fn = TOOLS[name];
  if (!fn) return { error: `Unknown tool ${name}` };
  try { return await fn(userId, args && typeof args === 'object' ? args : {}, db, now); }
  catch (e) { console.error(`AI tool ${name} failed:`, e.message); return { error: 'That lookup failed.' }; }
}
export const TOOL_NAMES = Object.keys(TOOLS);
export { isTransfer };
