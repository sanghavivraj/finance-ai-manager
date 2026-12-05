// "Let the AI do things" safely: the AI may only PROPOSE. Nothing changes until the user taps Confirm, and what
// runs is exactly what was shown: a signed, 10-minute, single-use proposal that only the same user can confirm.
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { parseAmount, parseDate } from '../utils/validate.js';
import { createExpense, depositToGoal, setBudgetForCategory } from '../services/ledger.js';

const secret = () => { if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set'); return process.env.JWT_SECRET; };
const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');
export const ACTION_TYPES = ['set_budget', 'add_expense', 'deposit_goal', 'create_rule'];

async function findCategory(userId, name, db = pool) {
  if (typeof name !== 'string' || !name.trim()) return null;
  const { rows } = await db.query(
    `SELECT c.id, c.name FROM categories c WHERE LOWER(c.name) = LOWER($1)
       AND NOT EXISTS (SELECT 1 FROM user_disabled_categories d WHERE d.user_id = $2 AND d.category_id = c.id)`, [name.trim(), userId]);
  return rows[0] || null;
}
async function findGoal(userId, name, db = pool) {
  if (typeof name !== 'string' || !name.trim()) return null;
  const { rows } = await db.query(`SELECT id, name FROM goals WHERE user_id=$1`, [userId]);
  const q = name.trim().toLowerCase();
  const exact = rows.filter((g) => g.name.toLowerCase() === q);
  if (exact.length === 1) return exact[0];
  const partial = rows.filter((g) => g.name.toLowerCase().includes(q) || q.includes(g.name.toLowerCase()));
  return partial.length === 1 ? partial[0] : null;                    // ambiguous or unknown: do not guess
}

/** Turn the AI's suggested action into a verified, signed proposal. Returns null when it is not valid. */
export async function proposeAction(userId, action, now = new Date(), db = pool, { ttl = '10m' } = {}) {
  if (!action || typeof action !== 'object' || !ACTION_TYPES.includes(action.type)) return null;
  let params, summary;
  if (action.type === 'create_rule') {
    const { validateRule, describeRule } = await import('../services/autopilot.js');
    let p;
    if (action.rule === 'salary_save') { const goal = await findGoal(userId, action.goal, db); if (!goal) return null; p = { percent: action.percent, goalId: goal.id }; }
    else if (action.rule === 'budget_alert') { const cat = await findCategory(userId, action.category, db); if (!cat) return null; p = { percent: action.percent, categoryId: cat.id }; }
    else return null;
    let clean; try { clean = await validateRule(userId, action.rule, p, db); } catch { return null; }
    params = { type: 'create_rule', rule: action.rule, ruleParams: clean };
    summary = `Turn on Autopilot: ${describeRule({ type: action.rule, params: clean })}`;
    const token = jwt.sign({ purpose: 'ai-action', uid: userId, p: params, jti: crypto.randomUUID() }, secret(), { expiresIn: ttl });
    return { token, type: action.type, summary };
  }
  const amount = parseAmount(action.amount);
  if (amount === null) return null;
  if (action.type === 'set_budget') {
    const cat = await findCategory(userId, action.category, db); if (!cat) return null;
    params = { type: action.type, categoryId: cat.id, amount };
    summary = `Set the ${cat.name} budget for ${now.toLocaleString('en-IN', { month: 'long' })} to ${inr(amount)}`;
  } else if (action.type === 'add_expense') {
    const cat = await findCategory(userId, action.category, db); if (!cat) return null;
    const d = action.date ? parseDate(action.date) : null;
    const date = (d || now).toISOString().split('T')[0];
    const merchant = typeof action.merchant === 'string' && action.merchant.trim() ? action.merchant.trim().slice(0, 120) : null;
    params = { type: action.type, categoryId: cat.id, amount, merchant, date };
    summary = `Add an expense of ${inr(amount)} to ${cat.name}${merchant ? ` at ${merchant}` : ''} (${date === now.toISOString().split('T')[0] ? 'today' : date})`;
  } else {
    const goal = await findGoal(userId, action.goal, db); if (!goal) return null;
    params = { type: action.type, goalId: goal.id, amount };
    summary = `Put ${inr(amount)} into your "${goal.name}" goal`;
  }
  const token = jwt.sign({ purpose: 'ai-action', uid: userId, p: params, jti: crypto.randomUUID() }, secret(), { expiresIn: ttl });
  return { token, type: action.type, summary };
}

/** Run a confirmed proposal. Throws an Error with .status for the controller to report. */
export async function confirmAction(userId, token, db = pool) {
  let decoded;
  try { decoded = jwt.verify(token, secret()); } catch { const e = new Error('This confirmation expired. Ask again.'); e.status = 400; throw e; }
  if (decoded.purpose !== 'ai-action' || decoded.uid !== userId) { const e = new Error('This confirmation is not valid.'); e.status = 403; throw e; }
  const p = decoded.p;
  const claim = await db.query(
    `INSERT INTO ai_actions (user_id, type, params, summary, proposal_id) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`,
    [userId, p.type, JSON.stringify(p), p.type, decoded.jti]);
  if (claim.rowCount === 0) { const e = new Error('That change was already applied.'); e.status = 409; throw e; }
  try {
    if (p.type === 'set_budget') await setBudgetForCategory(userId, p.categoryId, p.amount);
    else if (p.type === 'add_expense') await createExpense(userId, { category_id: p.categoryId, amount: p.amount, merchant: p.merchant, date: p.date, description: p.merchant || 'Added by FinanceAI assistant', payment_method: 'upi' });
    else if (p.type === 'create_rule') { const { createRule } = await import('../services/autopilot.js'); await createRule(userId, p.rule, p.ruleParams, db); }
    else if (p.type === 'deposit_goal') { if (!(await depositToGoal(userId, p.goalId, p.amount))) { const e = new Error('Goal not found'); e.status = 404; throw e; } }
    else { const e = new Error('Unknown action'); e.status = 400; throw e; }
  } catch (err) {
    await db.query(`DELETE FROM ai_actions WHERE id=$1`, [claim.rows[0].id]);            // failed: let them retry
    throw err;
  }
  return { type: p.type, applied: true };
}
