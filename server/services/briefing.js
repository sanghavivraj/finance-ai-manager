// Weekly briefing: what changed this week, what needs attention, and up to 3 suggested actions the user can approve.
// Every number and every suggestion is computed here. The AI (optional) only rewrites the summary in friendly words.
import { pool } from '../config/db.js';
import { monthFigures, currentMonth, isTransfer } from './money.js';
import { detectRecurring } from './recurring.js';
import { findLeaks } from './leaks.js';
import { proposeAction } from '../ai/actions.js';
import { callGemini, isAIConfigured, extractJSON } from '../ai/geminiClient.js';
import { unverifiedFigures, moneyNumbersIn } from '../ai/facts.js';

const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? Math.round(x * 100) / 100 : 0; };
const inr = (v) => '₹' + Math.round(v).toLocaleString('en-IN');
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const round100 = (v) => Math.floor(v / 100) * 100;

export async function computeBriefing(userId, now = new Date(), db = pool) {
  const today = iso(now), weekStart = iso(new Date(now.getTime() - 6 * 864e5)), prevStart = iso(new Date(now.getTime() - 13 * 864e5));
  const cur = currentMonth(now);
  const [f, weekRows, bigRows, goalRows, recurring] = await Promise.all([
    monthFigures(userId, cur, db),
    db.query(`SELECT c.name, (e.date >= $2::date) AS this_week, SUM(e.amount) AS total FROM expenses e JOIN categories c ON c.id=e.category_id
              WHERE e.user_id=$1 AND e.date BETWEEN $3::date AND $4::date AND LOWER(c.name) NOT IN ('savings','investments') GROUP BY 1, 2`, [userId, weekStart, prevStart, today]),
    db.query(`SELECT COALESCE(NULLIF(e.merchant,''), e.item_name, e.description) AS what, c.name AS category, e.amount, e.date FROM expenses e JOIN categories c ON c.id=e.category_id
              WHERE e.user_id=$1 AND e.date BETWEEN $2::date AND $3::date AND LOWER(c.name) NOT IN ('savings','investments') ORDER BY e.amount DESC LIMIT 1`, [userId, weekStart, today]),
    db.query(`SELECT id, name, target_amount, current_amount, deadline FROM goals WHERE user_id=$1 ORDER BY deadline NULLS LAST, id`, [userId]),
    detectRecurring(userId, db),
  ]);
  const thisWeek = n(weekRows.rows.filter((r) => r.this_week).reduce((s, r) => s + n(r.total), 0));
  const lastWeek = n(weekRows.rows.filter((r) => !r.this_week).reduce((s, r) => s + n(r.total), 0));
  const byCat = new Map();
  for (const r of weekRows.rows) { const x = byCat.get(r.name) || { now: 0, before: 0 }; x[r.this_week ? 'now' : 'before'] += n(r.total); byCat.set(r.name, x); }
  const risers = [...byCat].filter(([, x]) => x.before > 0 && x.now >= x.before * 1.3 && x.now - x.before >= 500).sort((a, b) => (b[1].now - b[1].before) - (a[1].now - a[1].before));
  const daysInMonth = new Date(cur.year, cur.month, 0).getDate(), daysLeft = Math.max(1, daysInMonth - now.getDate() + 1);
  const left = n(f.remaining), safePerDay = n(Math.max(0, left) / daysLeft);
  const budgets = new Map(f.budgetRows.filter((b) => !isTransfer(b.category_name)).map((b) => [b.category_name, n(b.amount)]));
  const spent = new Map(f.spendingRows.map((r) => [r.category_name, n(r.spent)]));
  const over = [...budgets].filter(([c, b]) => b > 0 && (spent.get(c) || 0) > b).map(([c, b]) => ({ category: c, spent: spent.get(c) || 0, budget: b }));
  const close = [...budgets].filter(([c, b]) => b > 0 && (spent.get(c) || 0) >= b * 0.8 && (spent.get(c) || 0) <= b).map(([c, b]) => ({ category: c, spent: spent.get(c) || 0, budget: b }));
  const soon = new Date(now.getTime() + 7 * 864e5);
  const dueSoon = recurring.filter((r) => { const d = new Date(r.nextExpected); return d >= new Date(today) && d <= soon; }).slice(0, 4);
  const goals = goalRows.rows.map((g) => ({ id: g.id, name: g.name, target: n(g.target_amount), saved: n(g.current_amount), deadline: g.deadline ? iso(g.deadline) : null }));

  const highlights = [];
  if (thisWeek || lastWeek) {
    const pct = lastWeek > 0 ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100) : null;
    highlights.push({ kind: pct !== null && pct > 15 ? 'warn' : 'info', text: `You spent ${inr(thisWeek)} this week${pct === null ? '' : pct === 0 ? ', the same as last week' : pct > 0 ? `, ${pct}% more than last week (${inr(lastWeek)})` : `, ${Math.abs(pct)}% less than last week (${inr(lastWeek)})`}.` });
  }
  if (risers[0]) highlights.push({ kind: 'warn', text: `${risers[0][0]} went up from ${inr(risers[0][1].before)} to ${inr(risers[0][1].now)} this week.` });
  if (bigRows.rows[0]) highlights.push({ kind: 'info', text: `Biggest expense: ${bigRows.rows[0].what || bigRows.rows[0].category} ${inr(n(bigRows.rows[0].amount))}.` });
  for (const o of over.slice(0, 2)) highlights.push({ kind: 'bad', text: `${o.category} is over budget: ${inr(o.spent)} of ${inr(o.budget)}.` });
  for (const c of close.slice(0, 1)) highlights.push({ kind: 'warn', text: `${c.category} is close to its limit: ${inr(c.spent)} of ${inr(c.budget)}.` });
  highlights.push({ kind: left >= 0 ? 'good' : 'bad', text: left >= 0 ? `${inr(left)} left this month, about ${inr(safePerDay)} a day for ${daysLeft} day(s).` : `You are ${inr(-left)} over your income this month.` });
  for (const d of dueSoon) highlights.push({ kind: 'info', text: `Coming up: ${d.merchant} ${inr(d.amount)} around ${d.nextExpected}.` });
  const leaks = await findLeaks(userId, { now, db }).catch(() => null);
  if (leaks) {
    for (const p of leaks.priceIncreases.slice(0, 2)) highlights.push({ kind: 'warn', text: `${p.merchant} went up from ${inr(p.from)} to ${inr(p.to)} (about ${inr(p.extraPerYear)} more a year).` });
    for (const d of leaks.doubleCharges.slice(0, 1)) highlights.push({ kind: 'warn', text: `${d.merchant} charged ${inr(d.amount)} twice (${d.first.date} and ${d.second.date}). Check if both are right.` });
    for (const r of leaks.missingRefunds.filter((x) => x.late).slice(0, 1)) highlights.push({ kind: 'warn', text: `Refund of ${inr(r.amount)} from ${r.merchant} has not arrived after ${r.waitingDays} days.` });
  }

  // suggestions (each one is a signed proposal the user can approve; valid for 24 hours)
  const ideas = [];
  const goal = goals.find((g) => g.target > g.saved);
  if (goal && left > 0) {
    const amount = round100(Math.min(goal.target - goal.saved, left * 0.2));
    if (amount >= 100) ideas.push({ why: `You have ${inr(left)} left this month; saving ${inr(amount)} keeps ${inr(left - amount)} for spending.`, action: { type: 'deposit_goal', goal: goal.name, amount } });
  }
  if (now.getDate() >= 20) {
    for (const [c, b] of budgets) {
      const s = spent.get(c) || 0;
      if (b >= 1000 && s < b * 0.4) { const nb = Math.max(500, Math.ceil((s * 1.25) / 500) * 500); if (nb < b) ideas.push({ why: `${c}: only ${inr(s)} of ${inr(b)} used so far, so a smaller budget frees ${inr(b - nb)}.`, action: { type: 'set_budget', category: c, amount: nb } }); }
    }
  }
  const suggestions = [];
  for (const idea of ideas.slice(0, 3)) {
    const proposal = await proposeAction(userId, idea.action, now, db, { ttl: '24h' });
    if (proposal) suggestions.push({ why: idea.why, ...proposal });
  }
  return { period: { from: weekStart, to: today }, numbers: { thisWeek, lastWeek, moneyLeft: left, safePerDay, daysLeft, over: over.length }, highlights, suggestions, dueSoon, goals: goals.slice(0, 3) };
}

/** The briefing plus a short friendly summary. The AI may only use numbers that are in the briefing. */
export async function buildBriefing(userId, { now = new Date(), db = pool, call = callGemini } = {}) {
  const b = await computeBriefing(userId, now, db);
  const plain = b.highlights.slice(0, 3).map((h) => h.text).join(' ');
  let summary = plain, aiWritten = false;
  if (isAIConfigured() && b.highlights.length) {
    try {
      const raw = await call(`You write a short weekly money note for an Indian user. Use ONLY these facts, copy every rupee amount exactly, no new numbers.
Facts: ${JSON.stringify({ highlights: b.highlights.map((h) => h.text), suggestions: b.suggestions.map((s) => s.summary) })}
Reply with ONLY JSON: {"summary": "2 or 3 warm, plain sentences"}`, { timeoutMs: 8000 });
      const text = extractJSON(raw)?.summary;
      // amounts the AI may use: the briefing's numbers AND the amounts written inside its own sentences
      const known = { b, inText: moneyNumbersIn([...b.highlights.map((h) => h.text), ...b.suggestions.map((x) => `${x.summary} ${x.why}`)].join(' ')) };
      if (typeof text === 'string' && text.trim() && unverifiedFigures(text, known).length === 0) { summary = text.trim().slice(0, 600); aiWritten = true; }
      else if (text) console.warn('Briefing summary had numbers that are not in the briefing; using plain text.');
    } catch (e) { console.warn('Briefing summary fell back to plain text:', e.message); }
  }
  return { ...b, summary, aiWritten };
}

/** Telegram version (Markdown) with the suggestions as buttons. */
export function briefingTelegram(b) {
  const esc = (v) => String(v).replace(/([_*`\[])/g, '\\$1');
  const icon = { good: '✅', warn: '⚠️', bad: '🔴', info: '•' };
  const text = `📊 *Your weekly briefing*\n${esc(b.summary)}\n\n${b.highlights.map((h) => `${icon[h.kind] || '•'} ${esc(h.text)}`).join('\n')}`
    + (b.suggestions.length ? `\n\n💡 *Suggestions* (tap to approve):\n${b.suggestions.map((s, i) => `${i + 1}. ${esc(s.summary)}`).join('\n')}` : '');
  return { text, suggestions: b.suggestions };
}
