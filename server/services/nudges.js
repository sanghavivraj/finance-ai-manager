// Proactive Telegram nudges: budget warnings (80% / 100%), an unusual-spending day, and a Sunday summary.
// Each nudge has a dedupe key and is claimed in notification_log BEFORE sending, so nobody gets it twice,
// even after a restart or with two servers running.
import { pool } from '../config/db.js';
import { monthFigures, currentMonth, previousMonth, isTransfer } from './money.js';
import { buildBriefing, briefingTelegram } from './briefing.js';
import { detectRecurring } from './recurring.js';

const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const num = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
export const mdEscape = (v) => String(v ?? '').replace(/([_*`\[])/g, '\\$1');
const iso = (d) => d.toISOString().split('T')[0];
/** Week id like 2026-W47 (Monday based). */
export const weekKey = (d) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((t - y0) / 864e5 + 1) / 7)).padStart(2, '0')}`;
};
export const isQuietHour = (d) => d.getHours() < 8 || d.getHours() >= 22;

/** Pure: budget warnings from this month's figures. */
export function budgetNudges(figures) {
  const spentBy = new Map(figures.spendingRows.map((r) => [r.category_id, num(r.spent)]));
  const tag = `${figures.year}-${String(figures.month).padStart(2, '0')}`;
  const out = [];
  for (const b of figures.budgetRows) {
    if (isTransfer(b.category_name)) continue;                    // saving more than planned is good news, never a warning
    const limit = num(b.amount), spent = spentBy.get(b.category_id) || 0;
    if (limit <= 0) continue;
    const pct = (spent / limit) * 100;
    if (pct >= 100) out.push({ kind: 'budget', key: `${b.category_id}:${tag}:100`, text: `🚨 *${mdEscape(b.category_name)}* budget crossed: ${inr(spent)} spent of ${inr(limit)} (${Math.round(pct)}%).` });
    else if (pct >= 80) out.push({ kind: 'budget', key: `${b.category_id}:${tag}:80`, text: `⚠️ *${mdEscape(b.category_name)}* is at ${Math.round(pct)}%: ${inr(spent)} of ${inr(limit)}. ${inr(limit - spent)} left for the rest of the month.` });
  }
  return out;
}

/** Pure: is today's spending far above normal? `daily` = [{date, total}] for the previous 30 days, `today` = total today. */
export function unusualDayNudge(today, daily, date) {
  const total = daily.reduce((s, d) => s + num(d.total), 0), avg = total / 30;
  if (avg <= 0 || today < 1000 || today < avg * 3) return null;
  return { kind: 'unusual', key: date, text: `👀 You have spent ${inr(today)} today, about ${(today / avg).toFixed(1)}× your usual ${inr(avg)} a day.` };
}

export function weeklySummaryText({ thisWeek, lastWeek, topCategory, left, safePerDay, due }) {
  const diff = lastWeek > 0 ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100) : null;
  const cmp = diff === null ? '' : diff === 0 ? ' (same as last week)' : diff > 0 ? ` (${diff}% more than last week)` : ` (${Math.abs(diff)}% less than last week)`;
  return `📊 *Your week*\n• Spent: ${inr(thisWeek)}${cmp}\n` + (topCategory ? `• Biggest category: ${mdEscape(topCategory.name)} ${inr(topCategory.total)}\n` : '')
    + `• Left this month: ${inr(left)}${safePerDay > 0 ? ` (about ${inr(safePerDay)} a day)` : ''}`
    + (due.length ? `\n🔁 Coming up: ${due.map((d) => `${mdEscape(d.merchant)} ${inr(d.amount)} (${d.nextExpected})`).join(', ')}` : '');
}

export async function computeNudges(userId, now = new Date(), db = pool) {
  const cur = currentMonth(now);
  const f = await monthFigures(userId, cur, db);
  const nudges = budgetNudges(f);

  const { rows: daily } = await db.query(
    `SELECT e.date, SUM(e.amount) AS total FROM expenses e JOIN categories c ON c.id = e.category_id
     WHERE e.user_id=$1 AND LOWER(c.name) NOT IN ('savings','investments') AND e.date >= CURRENT_DATE - INTERVAL '31 days'
     GROUP BY e.date`, [userId]);
  const today = iso(now);
  const todayTotal = daily.filter((d) => iso(new Date(d.date)) === today).reduce((s, d) => s + num(d.total), 0);
  const un = unusualDayNudge(todayTotal, daily.filter((d) => iso(new Date(d.date)) !== today), today);
  if (un) nudges.push(un);

  if (now.getDay() === 0 && now.getHours() >= 18) {                // Sunday evening
    const { rows: w } = await db.query(
      `SELECT c.name, SUM(e.amount) AS total, (e.date >= CURRENT_DATE - 6) AS this_week
       FROM expenses e JOIN categories c ON c.id = e.category_id
       WHERE e.user_id=$1 AND LOWER(c.name) NOT IN ('savings','investments') AND e.date >= CURRENT_DATE - 13
       GROUP BY c.name, this_week`, [userId]);
    const thisRows = w.filter((r) => r.this_week), thisWeek = thisRows.reduce((s, r) => s + num(r.total), 0);
    const lastWeek = w.filter((r) => !r.this_week).reduce((s, r) => s + num(r.total), 0);
    const top = thisRows.sort((a, b) => num(b.total) - num(a.total))[0];
    const recurring = await detectRecurring(userId, db);
    const soon = new Date(now.getTime() + 7 * 864e5);
    const due = recurring.filter((r) => { const d = new Date(r.nextExpected); return d >= new Date(iso(now)) && d <= soon; }).slice(0, 3);
    const daysLeft = Math.max(1, new Date(cur.year, cur.month, 0).getDate() - now.getDate() + 1);
    if (thisWeek > 0 || lastWeek > 0) {
      let text = weeklySummaryText({ thisWeek, lastWeek, topCategory: top && { name: top.name, total: num(top.total) }, left: f.remaining, safePerDay: Math.max(0, f.remaining) / daysLeft, due });
      let suggestions = [];
      try { const b = briefingTelegram(await buildBriefing(userId, { now, db })); text = b.text; suggestions = b.suggestions; }
      catch (e) { console.warn('Weekly briefing failed, sending the short summary:', e.message); }
      nudges.push({ kind: 'weekly', key: weekKey(now), text, suggestions, userId });
    }
  }
  return nudges;
}

/** Send every due nudge to every linked user. `send(chatId, text)` is the Telegram call. Returns how many were sent. */
export async function runNudges(send, now = new Date(), db = pool) {
  if (isQuietHour(now)) return 0;
  const { rows: users } = await db.query(`SELECT id, telegram_id FROM users WHERE telegram_id IS NOT NULL AND telegram_alerts = TRUE`);
  let sent = 0;
  for (const u of users) {
    let nudges = [];
    try { nudges = await computeNudges(u.id, now, db); } catch (e) { console.error('Nudge compute failed:', e.message); continue; }
    for (const n of nudges) {
      const claim = await db.query(`INSERT INTO notification_log (user_id, kind, dedupe_key) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING 1`, [u.id, n.kind, n.key]);
      if (claim.rowCount === 0) continue;                                  // already sent
      try { await send(u.telegram_id, n.text, { suggestions: n.suggestions || [], userId: u.id }); sent++; }
      catch (e) { await db.query(`DELETE FROM notification_log WHERE user_id=$1 AND kind=$2 AND dedupe_key=$3`, [u.id, n.kind, n.key]); console.error('Nudge send failed:', e.message); }
    }
  }
  return sent;
}

export function startNudgeScheduler(send, { everyMs = 30 * 60 * 1000 } = {}) {
  const tick = () => runNudges(send).then((n) => n && console.log(`📬 Sent ${n} Telegram nudge(s)`)).catch((e) => console.error('Nudge run failed:', e.message));
  const timer = setInterval(tick, everyMs); timer.unref?.();
  setTimeout(tick, 60 * 1000).unref?.();
  return timer;
}
