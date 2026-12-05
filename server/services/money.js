// THE single place that decides what counts as "spending", "saving" and "money left".
//
//   living spend  = everything except Savings / Investments (money that is gone)
//   saved         = Savings + Investments (money moved to your future, NOT spent)
//   remaining     = income - living - saved
//
// Dashboard, health score, DNA, Peer Check, month comparison, the AI facts and the Telegram bot all use this
// file, so they can never disagree again.
import { pool } from '../config/db.js';

export const TRANSFER_CATEGORIES = ['savings', 'investments'];
export const isTransfer = (name) => TRANSFER_CATEGORIES.includes(String(name || '').toLowerCase());
/** Planned, one-off big bills that are never "impulse" purchases. */
export const PLANNED_CATEGORIES = ['bills', 'rent', 'utilities', 'health', 'emi', 'insurance'];
const TRANSFER_SQL = `('savings', 'investments')`;

export const currentMonth = (d = new Date()) => ({ month: d.getMonth() + 1, year: d.getFullYear() });
export const previousMonth = ({ month, year }) => (month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year });
export const daysInMonth = ({ month, year }) => new Date(year, month, 0).getDate();

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

/** Totals and per-category numbers for one calendar month. */
export async function monthFigures(userId, { month, year } = currentMonth(), db = pool) {
  const [inc, split, cats, buds] = await Promise.all([
    db.query(`SELECT COALESCE(SUM(amount), 0) AS total FROM incomes
              WHERE user_id=$1 AND date >= make_date($3::int, $2::int, 1) AND date < make_date($3::int, $2::int, 1) + interval '1 month'`, [userId, month, year]),
    db.query(`SELECT COALESCE(SUM(e.amount) FILTER (WHERE LOWER(c.name) NOT IN ${TRANSFER_SQL}), 0) AS living,
                     COALESCE(SUM(e.amount) FILTER (WHERE LOWER(c.name) IN ${TRANSFER_SQL}), 0) AS saved
              FROM expenses e JOIN categories c ON c.id = e.category_id
              WHERE e.user_id=$1 AND e.date >= make_date($3::int, $2::int, 1) AND e.date < make_date($3::int, $2::int, 1) + interval '1 month'`, [userId, month, year]),
    db.query(`SELECT c.id AS category_id, c.name AS category_name, COALESCE(SUM(e.amount), 0) AS spent
              FROM categories c
              LEFT JOIN expenses e ON e.category_id = c.id AND e.user_id = $1
                AND e.date >= make_date($3::int, $2::int, 1) AND e.date < make_date($3::int, $2::int, 1) + interval '1 month'
              WHERE NOT EXISTS (SELECT 1 FROM user_disabled_categories udc WHERE udc.user_id = $1 AND udc.category_id = c.id)
              GROUP BY c.id, c.name ORDER BY spent DESC`, [userId, month, year]),
    db.query(`SELECT b.*, c.name AS category_name FROM budgets b JOIN categories c ON c.id = b.category_id
              WHERE b.user_id=$1 AND b.month=$2 AND b.year=$3
                AND NOT EXISTS (SELECT 1 FROM user_disabled_categories udc WHERE udc.user_id = $1 AND udc.category_id = c.id)`, [userId, month, year]),
  ]);
  const income = num(inc.rows[0]?.total), living = num(split.rows[0]?.living), saved = num(split.rows[0]?.saved);
  return {
    month, year, income, living, saved,
    remaining: income - living - saved,
    spendingRows: cats.rows,                       // per active category (raw rows, as the dashboard expects)
    budgetRows: buds.rows,                         // budgets with category_name
  };
}

/** Living spend for each of the last `months` months (oldest first). Savings/Investments are NOT included. */
export async function livingSeries(userId, months = 6, db = pool) {
  const { rows } = await db.query(
    `SELECT EXTRACT(MONTH FROM e.date) AS month, EXTRACT(YEAR FROM e.date) AS year, SUM(e.amount) AS total
     FROM expenses e JOIN categories c ON c.id = e.category_id
     WHERE e.user_id=$1 AND LOWER(c.name) NOT IN ${TRANSFER_SQL}
     GROUP BY 1, 2 ORDER BY year DESC, month DESC LIMIT $2`, [userId, months]);
  return rows.map((r) => ({ month: parseInt(r.month, 10), year: parseInt(r.year, 10), total: r.total })).reverse();
}

export async function livingSpend(userId, period, db = pool) {
  return (await monthFigures(userId, period, db)).living;
}

/** Budget lines that count toward "over budget" (Savings/Investments can never be over budget). */
export const livingBudgets = (figures) => figures.budgetRows.filter((b) => !isTransfer(b.category_name));

/** Pure: health score 0-100 from one month's figures. No data means 0, never free points. */
export function healthScoreFrom({ income, living, saved, budgetRows, spendingRows }) {
  if (!(income > 0 || living > 0 || saved > 0)) {
    return { score: 0, hasData: false, breakdown: { savings: 0, adherence: 0, discipline: 0 }, metrics: { income, spent: living, savings: saved, savingsRate: '0.0' } };
  }
  const spentBy = new Map((spendingRows || []).map((r) => [r.category_id, num(r.spent)]));
  const lines = (budgetRows || []).filter((b) => !isTransfer(b.category_name));
  const savingsRate = income > 0 ? saved / income : 0;
  const savingsScore = Math.min(40, savingsRate * 100 * 2);                       // 20% saved = 40 points
  const within = lines.filter((b) => (spentBy.get(b.category_id) || 0) <= num(b.amount)).length;
  const adherenceScore = lines.length > 0 && living > 0 ? (within / lines.length) * 40 : 0;
  const spendingRate = income > 0 ? living / income : 0;
  const disciplineScore = income <= 0 ? 0 : spendingRate <= 0.8 ? 20 : spendingRate <= 1 ? 10 : 0;
  return {
    score: Math.round(savingsScore + adherenceScore + disciplineScore),
    hasData: true,
    breakdown: { savings: Math.round(savingsScore), adherence: Math.round(adherenceScore), discipline: Math.round(disciplineScore) },
    metrics: { income, spent: living, savings: saved, savingsRate: (savingsRate * 100).toFixed(1) },
  };
}
