// Autopilot: rules the user approves once and can pause any time.
//   salary_save  - "On every salary, put 10% into my Goa goal"        (acts once per salary entry)
//   budget_alert - "Warn me when Food reaches 80% of its budget"       (warns once per month, with a daily limit to stay inside)
// A rule only ever moves money between the user's own pots (into a goal) and never spends. Every run is recorded.
import { pool } from '../config/db.js';
import { depositToGoal } from './ledger.js';
import { monthFigures, currentMonth } from './money.js';

export const RULE_TYPES = ['salary_save', 'budget_alert'];
const inr = (v) => '₹' + Math.round(v).toLocaleString('en-IN');
let notifier = null;                                   // (userId, text) => Promise; set by the Telegram bot when it runs
export const setAutopilotNotifier = (fn) => { notifier = fn; };

/** Check and clean a rule before saving it. Throws 400 with a plain message. */
export async function validateRule(userId, type, params = {}, db = pool) {
  const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
  if (!RULE_TYPES.includes(type)) bad('Unknown rule type');
  const percent = Math.round(Number(params.percent));
  if (type === 'salary_save') {
    if (!(percent >= 1 && percent <= 50)) bad('Pick a percentage between 1 and 50');
    const { rows } = await db.query(`SELECT id, name FROM goals WHERE id=$1 AND user_id=$2`, [Number(params.goalId), userId]);
    if (!rows[0]) bad('Pick one of your goals');
    return { percent, goalId: rows[0].id, goalName: rows[0].name };
  }
  if (!(percent >= 50 && percent <= 100)) bad('Pick a percentage between 50 and 100');
  const { rows } = await db.query(`SELECT id, name FROM categories WHERE id=$1`, [Number(params.categoryId)]);
  if (!rows[0] || /^(savings|investments)$/i.test(rows[0].name)) bad('Pick a spending category');
  return { percent, categoryId: rows[0].id, categoryName: rows[0].name };
}

export const describeRule = (r) => (r.type === 'salary_save'
  ? `On every salary, put ${r.params.percent}% into "${r.params.goalName}"`
  : `Warn me when ${r.params.categoryName} reaches ${r.params.percent}% of its budget`);

export async function listRules(userId, db = pool) {
  const { rows } = await db.query(`SELECT r.*, (SELECT MAX(created_at) FROM autopilot_runs WHERE rule_id = r.id) AS last_run FROM autopilot_rules r WHERE user_id=$1 ORDER BY id`, [userId]);
  return rows.map((r) => ({ id: r.id, type: r.type, params: r.params, enabled: r.enabled, summary: describeRule(r), lastRun: r.last_run, createdAt: r.created_at }));
}
export async function createRule(userId, type, params, db = pool) {
  const clean = await validateRule(userId, type, params, db);
  const { rows: count } = await db.query(`SELECT COUNT(*)::int AS n FROM autopilot_rules WHERE user_id=$1`, [userId]);
  if (count[0].n >= 20) { const e = new Error('You can have up to 20 rules'); e.status = 400; throw e; }
  const { rows } = await db.query(`INSERT INTO autopilot_rules (user_id, type, params) VALUES ($1,$2,$3) RETURNING *`, [userId, type, JSON.stringify(clean)]);
  return { ...rows[0], summary: describeRule(rows[0]) };
}
export async function setRuleEnabled(userId, id, enabled, db = pool) {
  const { rowCount } = await db.query(`UPDATE autopilot_rules SET enabled=$1, updated_at=NOW() WHERE id=$2 AND user_id=$3`, [!!enabled, id, userId]);
  return rowCount > 0;
}
export async function deleteRule(userId, id, db = pool) {
  const { rowCount } = await db.query(`DELETE FROM autopilot_rules WHERE id=$1 AND user_id=$2`, [id, userId]);
  return rowCount > 0;
}
export async function listActivity(userId, db = pool) {
  const { rows } = await db.query(`SELECT a.created_at, a.result, r.type, r.params FROM autopilot_runs a JOIN autopilot_rules r ON r.id = a.rule_id
    WHERE a.user_id=$1 ORDER BY a.created_at DESC LIMIT 30`, [userId]);
  return rows.map((r) => ({ at: r.created_at, rule: describeRule(r), ...r.result }));
}

async function claim(db, rule, key) {
  const { rows } = await db.query(`INSERT INTO autopilot_runs (rule_id, user_id, run_key, result) VALUES ($1,$2,$3,'{}') ON CONFLICT DO NOTHING RETURNING id`, [rule.id, rule.user_id, key]);
  return rows[0]?.id ?? null;
}
const record = (db, runId, result) => db.query(`UPDATE autopilot_runs SET result=$1 WHERE id=$2`, [JSON.stringify(result), runId]);
const tell = async (userId, text) => { if (notifier) { try { await notifier(userId, text); } catch (e) { console.error('Autopilot notify failed:', e.message); } } };

/** Call after an income is saved. */
export async function onIncome(userId, income, { db = pool } = {}) {
  if (!(income?.is_salary || /salary|payroll|sal cr|wages/i.test(income?.source || ''))) return [];
  const { rows } = await db.query(`SELECT * FROM autopilot_rules WHERE user_id=$1 AND enabled AND type='salary_save'`, [userId]);
  const done = [];
  for (const rule of rows) {
    const runId = await claim(db, rule, `income:${income.id}`); if (!runId) continue;      // this salary was already handled
    const amount = Math.floor((Number(income.amount) * rule.params.percent) / 100);
    if (amount < 1) { await record(db, runId, { ok: false, message: 'Salary too small to move anything' }); continue; }
    try {
      const ok = await depositToGoal(userId, rule.params.goalId, amount);
      const message = ok ? `Autopilot moved ${inr(amount)} (${rule.params.percent}% of your salary) into "${rule.params.goalName}".` : `Autopilot could not find the goal "${rule.params.goalName}". The rule did nothing.`;
      await record(db, runId, { ok: !!ok, amount: ok ? amount : 0, message }); done.push({ ruleId: rule.id, ok: !!ok, amount }); await tell(userId, `🤖 ${message}`);
    } catch (e) { await record(db, runId, { ok: false, message: `Failed: ${e.message}` }); }
  }
  return done;
}

/** Call after an expense is saved. */
export async function onExpense(userId, expense, { db = pool, now = new Date() } = {}) {
  const { rows } = await db.query(`SELECT * FROM autopilot_rules WHERE user_id=$1 AND enabled AND type='budget_alert' AND (params->>'categoryId')::int = $2`, [userId, Number(expense?.category_id)]);
  if (!rows.length) return [];
  const cur = currentMonth(expense?.date ? new Date(expense.date) : now);
  const f = await monthFigures(userId, cur, db);
  const done = [];
  for (const rule of rows) {
    const budget = Number(f.budgetRows.find((b) => b.category_id === rule.params.categoryId)?.amount || 0);
    const spent = Number(f.spendingRows.find((s) => s.category_id === rule.params.categoryId)?.spent || 0);
    if (!(budget > 0) || spent < (budget * rule.params.percent) / 100) continue;
    const runId = await claim(db, rule, `month:${cur.year}-${cur.month}`); if (!runId) continue;  // one warning per month
    const daysLeft = Math.max(1, new Date(cur.year, cur.month, 0).getDate() - now.getDate() + 1);
    const left = Math.max(0, budget - spent);
    const message = spent > budget
      ? `${rule.params.categoryName} is over budget: ${inr(spent)} of ${inr(budget)}. Try to pause ${rule.params.categoryName} spending for the rest of the month.`
      : `${rule.params.categoryName} has reached ${Math.round((spent / budget) * 100)}% of its budget (${inr(spent)} of ${inr(budget)}). To stay inside, keep it under about ${inr(left / daysLeft)} a day for ${daysLeft} day(s).`;
    await record(db, runId, { ok: true, message, spent, budget }); done.push({ ruleId: rule.id, message }); await tell(userId, `🤖 ${message}`);
  }
  return done;
}
