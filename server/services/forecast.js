// "What if" planner: a 12-month forecast of savings from the user's own last 6 months, with a scenario on top
// (save an extra amount every month, buy something in a chosen month, reach a target or goal).
import { pool } from '../config/db.js';
import { monthFigures } from './money.js';

const n = (v) => Math.round(Number(v) * 100) / 100;
const label = (y, m) => new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'short', year: '2-digit' });

/** Pure: history = [{income, living, saved}] (oldest first, months with data only).
 * pot      = money you keep: it grows by your usual surplus (income - living costs) every month
 * withPlan = the pot after the planned purchase (from the purchase month on)
 * goalSaved = what is already saved + the extra monthly saving (the extra stays yours: it moves money, it does not spend it) */
export function projectSavings(history, { months = 12, startBalance = 0, extraMonthly = 0, purchase = null, target = null, start = { year: 2026, month: 1 } } = {}) {
  const avg = (f) => (history.length ? history.reduce((s, h) => s + f(h), 0) / history.length : 0);
  const income = avg((h) => h.income), living = avg((h) => h.living), saved = avg((h) => h.saved), surplus = income - living;
  const series = []; let pot = startBalance, spent = 0, reachBase = null, reachPlan = null;
  for (let i = 1; i <= months; i++) {
    const m0 = start.month - 1 + i, year = start.year + Math.floor(m0 / 12), month = (m0 % 12) + 1, key = `${year}-${String(month).padStart(2, '0')}`;
    pot += surplus;
    if (purchase && purchase.year === year && purchase.month === month) spent = purchase.amount;
    const goalSaved = startBalance + extraMonthly * i;
    series.push({ key, label: label(year, month), baseline: n(pot), withPlan: n(pot - spent), goalSaved: n(goalSaved) });
    if (target && reachBase === null && pot >= target) reachBase = label(year, month);
    if (target && extraMonthly > 0 && reachPlan === null && goalSaved >= target) reachPlan = label(year, month);
  }
  const pk = purchase ? `${purchase.year}-${String(purchase.month).padStart(2, '0')}` : null, at = pk ? series.find((s) => s.key === pk) : null;
  return { averages: { income: n(income), living: n(living), alreadySaving: n(saved), surplus: n(surplus) }, series, reachWithoutPlan: reachBase, reachWithPlan: reachPlan,
    purchase: purchase ? { ...purchase, inRange: !!at, affordable: at ? at.withPlan >= 0 : null, balanceAfter: at ? at.withPlan : null } : null };
}

/** Forecast for one user. extraMonthly = save this much more each month; purchase = {amount, year, month}; target or goal name. */
export async function forecast(userId, { extraMonthly = 0, purchase = null, target = null, goal = null, now = new Date(), db = pool } = {}) {
  const hist = [];
  for (let k = 6; k >= 1; k--) { const d = new Date(now.getFullYear(), now.getMonth() - k, 1); hist.push(await monthFigures(userId, { month: d.getMonth() + 1, year: d.getFullYear() }, db)); }
  const history = hist.filter((h) => h.income > 0 || h.living > 0);
  let goalInfo = null, startBalance = 0;
  if (goal) {
    const { rows } = await db.query(`SELECT name, target_amount, current_amount FROM goals WHERE user_id=$1`, [userId]);
    const q = String(goal).toLowerCase(), g = rows.find((x) => x.name.toLowerCase() === q) || rows.find((x) => x.name.toLowerCase().includes(q));
    if (g) { goalInfo = { name: g.name, target: n(g.target_amount), saved: n(g.current_amount) }; target = goalInfo.target; startBalance = goalInfo.saved; }
  }
  const out = projectSavings(history, { extraMonthly: n(extraMonthly) || 0, purchase, target: target ? n(target) : null, startBalance: goalInfo ? startBalance : 0, start: { year: now.getFullYear(), month: now.getMonth() + 1 } });
  // plain explanation built from the numbers (the AI may rephrase it, never change it)
  const inr = (v) => '₹' + Math.round(v).toLocaleString('en-IN');
  const lines = [];
  if (!history.length) lines.push('There is not enough history yet: add a month or two of income and expenses for a real forecast.');
  else lines.push(`Over the last ${history.length} month(s) you earned about ${inr(out.averages.income)} and spent about ${inr(out.averages.living)} a month, so about ${inr(out.averages.surplus)} is left each month.`);
  if (target && extraMonthly > 0) lines.push(out.reachWithPlan ? `Saving ${inr(extraMonthly)} a month, you reach ${inr(target)}${goalInfo ? ` for "${goalInfo.name}"` : ''} around ${out.reachWithPlan}.` : `Saving ${inr(extraMonthly)} a month, ${inr(target)} takes longer than 12 months.`);
  if (extraMonthly > out.averages.surplus && history.length) lines.push(`${inr(extraMonthly)} a month is more than you usually have left (${inr(out.averages.surplus)}), so you would need to cut spending.`);
  if (out.purchase && !out.purchase.inRange) lines.push('That month is more than 12 months away: pick a month within the next year.');
  else if (out.purchase) lines.push(out.purchase.affordable ? `Buying for ${inr(purchase.amount)} in ${label(purchase.year, purchase.month)} looks affordable: about ${inr(out.purchase.balanceAfter)} would be left in your pot.` : `Buying for ${inr(purchase.amount)} in ${label(purchase.year, purchase.month)} is too early: your pot would be short by about ${inr(-out.purchase.balanceAfter)}.`);
  return { ...out, goal: goalInfo, target: target ? n(target) : null, extraMonthly: n(extraMonthly) || 0, explanation: lines.join(' ') };
}
