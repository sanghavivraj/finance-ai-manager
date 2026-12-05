import { pool } from '../config/db.js';
import { ensureMonthSetup } from '../utils/monthRollover.js';
import { getHealthScore } from './health.controller.js';
import { monthFigures, livingSeries, livingBudgets, currentMonth, previousMonth } from '../services/money.js';

export const summary = async (req, res, next) => {
  try {
    const userId = req.user.id;
    await ensureMonthSetup(userId);
    const f = await monthFigures(userId, currentMonth());
    const totalIncome = f.income, totalExpenses = f.living, totalSavings = f.saved;
    const budgetRows = f.budgetRows, spendingRows = f.spendingRows;

    const totalBudget = budgetRows.reduce((sum, b) => sum + parseFloat(b.amount), 0);
    const remaining = f.remaining;
    // Living expenses vs living budgets only (Savings/Investments are transfers, not spending)
    const livingBudget = livingBudgets(f).reduce((sum, b) => sum + parseFloat(b.amount), 0);
    const budgetUsage = livingBudget > 0 ? (totalExpenses / livingBudget) * 100 : 0;

    // 6-month trend of LIVING spend (money moved to Savings is not spending)
    const trend = await livingSeries(userId, 6);

    const suggestions = [];
    if (budgetUsage > 90) {
      suggestions.push({ type: 'warning', title: 'Budget Alert', body: 'You have used over 90% of your monthly budget.', solution: 'Consider reducing discretionary spending this week.' });
    }
    if (totalIncome > 0 && (totalExpenses / totalIncome) > 0.8) {
      suggestions.push({ type: 'critical', title: 'High Spending Ratio', body: 'You are spending more than 80% of your income.', solution: 'Try to increase your savings allocation.' });
    }

    res.json({
      income: totalIncome,
      totalSpent: totalExpenses,
      remaining,
      budgetUsage,
      budgets: budgetRows,
      spending: spendingRows,
      expenses: [{ total: totalExpenses }],
      trend,
      suggestions,
      totalBudget,
    });
  } catch (e) {
    console.error("DASHBOARD SUMMARY ERROR:", e);
    next(e);
  }
};

export const health = getHealthScore;


export const monthlyComparison = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const cur = currentMonth(), prev = previousMonth(cur);
    const [a, b] = await Promise.all([monthFigures(userId, cur), monthFigures(userId, prev)]);
    const current = a.living, previous = b.living;      // transfers to Savings are not spending
    const change = previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
    res.json({ current, previous, change, thisMonth: cur.month, lastMonth: prev.month, thisYear: cur.year, lastYear: prev.year });
  } catch (e) {
    next(e);
  }
};

// ... keep all existing functions (summary, health, etc.)

// NEW: Monthly Report Endpoint
export const report = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const now = new Date();
    const month = req.query.month === undefined ? now.getMonth() + 1 : Number(req.query.month);
    const year = req.query.year === undefined ? now.getFullYear() : Number(req.query.year);
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 1970 || year > 2200) {
      return res.status(400).json({ error: 'month must be 1-12 and year a valid year' });
    }
    
    // Get spending by category for the selected month
    const { rows } = await pool.query(
      `SELECT 
         c.name, 
         c.icon,
         COALESCE(SUM(e.amount), 0) as total,
         COALESCE(b.amount, 0) as budgeted
       FROM categories c
       LEFT JOIN expenses e ON e.category_id = c.id 
         AND e.user_id = $1 
         AND e.date >= make_date($3::int, $2::int, 1) AND e.date < make_date($3::int, $2::int, 1) + interval '1 month'
       LEFT JOIN budgets b ON b.category_id = c.id 
         AND b.user_id = $1 
         AND b.month = $2 
         AND b.year = $3
       WHERE NOT EXISTS (SELECT 1 FROM user_disabled_categories udc WHERE udc.user_id = $1 AND udc.category_id = c.id)
       GROUP BY c.name, c.icon, b.amount
       ORDER BY total DESC`,
      [userId, month, year]
    );
    
    res.json(rows);
  } catch (e) {
    console.error("REPORT ERROR:", e);
    next(e);
  }
};

// ... keep monthlyComparison and other exports