import { pool } from '../config/db.js';
import { isTransfer as isTransferName, PLANNED_CATEGORIES } from '../services/money.js';

// Helpers for safe numerical guarding against NaN / Infinity
const safeNum = (val, fallback = 0) => (typeof val === 'number' && Number.isFinite(val)) ? val : fallback;
const safeBound = (val, min = 0, max = 100, fallback = 0) => Math.min(max, Math.max(min, Math.round(safeNum(val, fallback))));

const ESSENTIAL = ['bills', 'food', 'groceries', 'health', 'utilities', 'rent', 'transport'];
const DISCRETIONARY = ['shopping', 'entertainment', 'dining', 'movies', 'games', 'fun', 'travel'];

export const getFinancialDNA = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const { rows: userRows } = await pool.query(`SELECT monthly_income FROM users WHERE id = $1`, [userId]);
    const setMonthlyIncome = parseFloat(userRows[0]?.monthly_income || 0);

    const { rows: incomeRows } = await pool.query(
      `SELECT COALESCE(SUM(amount), 0) as total_income FROM incomes
       WHERE user_id = $1 AND date >= CURRENT_DATE - INTERVAL '90 days'`,
      [userId]
    );
    const loggedIncome90 = parseFloat(incomeRows[0]?.total_income || 0);

    // We never invent an income. Without one, savings-based insights are switched off instead of guessed.
    const incomeKnown = setMonthlyIncome > 0 || loggedIncome90 > 0;
    const monthlyIncome = setMonthlyIncome > 0 ? setMonthlyIncome : (loggedIncome90 > 0 ? loggedIncome90 / 3 : 0);
    const totalIncome90 = incomeKnown ? Math.max(loggedIncome90, monthlyIncome * 3) : 0;

    const { rows: all } = await pool.query(
      `SELECT e.id, e.amount, e.date, c.name as category_name, EXTRACT(ISODOW FROM e.date) as day_of_week
       FROM expenses e JOIN categories c ON c.id = e.category_id
       WHERE e.user_id = $1 AND e.date >= CURRENT_DATE - INTERVAL '90 days'
       ORDER BY e.date DESC`,
      [userId]
    );

    if (all.length === 0) {
      return res.json({
        hasData: false,
        message: 'No transaction history found in the last 90 days. Log your expenses via web or Telegram to reveal your Money DNA!',
      });
    }

    const isTransfer = (e) => isTransferName(e.category_name);
    const expenses = all.filter((e) => !isTransfer(e));          // living spending only
    const transferred90 = all.filter(isTransfer).reduce((a, e) => a + safeNum(parseFloat(e.amount)), 0);

    const totalSpent90 = expenses.reduce((a, e) => a + safeNum(parseFloat(e.amount)), 0);
    const monthlySpentAvg = totalSpent90 / 3;

    // Savings rate = the part of income that was NOT spent on living costs (so money put into Savings counts as saved).
    const savingsRate = incomeKnown ? Math.max(-100, Math.min(100, Math.round(((totalIncome90 - totalSpent90) / totalIncome90) * 100))) : null;

    let discretionarySpent = 0, experientialSpent = 0, weekendSpent = 0;
    expenses.forEach((e) => {
      const amt = safeNum(parseFloat(e.amount)), cat = (e.category_name || '').toLowerCase();
      if (DISCRETIONARY.includes(cat)) discretionarySpent += amt;
      else if (!ESSENTIAL.includes(cat)) discretionarySpent += amt * 0.5;     // unknown category: half and half
      if (['food', 'entertainment', 'dining'].includes(cat)) experientialSpent += amt;
      const dow = parseInt(e.day_of_week, 10);
      if (dow === 6 || dow === 7) weekendSpent += amt;                          // Saturday + Sunday
    });
    const ratio = (x) => (totalSpent90 > 0 ? x / totalSpent90 : 0);
    const discretionaryRatio = ratio(discretionarySpent);
    const experientialRatio = ratio(experientialSpent);
    const weekendRatio = ratio(weekendSpent);                                    // an even spender sits near 29%

    // Impulse = one big purchase (>= 25% of monthly income) that is not a planned bill. Needs a known income.
    const impulseThreshold = monthlyIncome > 0 ? monthlyIncome * 0.25 : null;
    const impulseCount = impulseThreshold === null ? 0
      : expenses.filter((e) => !PLANNED_CATEGORIES.includes((e.category_name || '').toLowerCase()) && safeNum(parseFloat(e.amount)) >= impulseThreshold).length;

    // ---- archetype
    let archetype = {
      title: 'The Balanced Strategist', badgeColor: 'from-emerald-500 to-teal-600', badgeText: 'Balanced & Mindful', icon: 'Scale',
      description: 'You maintain harmony between living expenses, future investments, and discretionary enjoyment.',
      keyTrait: 'Follows consistent budget allocations with low financial anxiety.',
    };
    if (incomeKnown && totalSpent90 >= totalIncome90 * 0.95) {
      archetype = {
        title: 'The Over-Leveraged', badgeColor: 'from-red-500 to-rose-700', badgeText: 'Cash Flow Warning', icon: 'AlertTriangle',
        description: 'Your cash burn rate is approaching or exceeding your monthly income stream.',
        keyTrait: 'Outflows consume nearly all incoming liquidity.',
      };
    } else if (incomeKnown && savingsRate >= 40) {
      archetype = {
        title: 'The Fortress Saver', badgeColor: 'from-blue-600 to-indigo-700', badgeText: 'High Capital Retention', icon: 'ShieldCheck',
        description: 'You prioritize wealth accumulation and keep cash burn exceptionally low.',
        keyTrait: 'Keeps over 40% of income out of everyday spending.',
      };
    } else if (weekendRatio >= 0.45) {
      archetype = {
        title: 'The Weekend Splurger', badgeColor: 'from-amber-500 to-orange-600', badgeText: 'Weekend Peak Burn', icon: 'Zap',
        description: 'Your weekday discipline gives way to high-volume spending on Saturday and Sunday.',
        keyTrait: 'Over 45% of everyday spending happens on weekends (an even spender is near 29%).',
      };
    } else if (experientialRatio >= 0.40) {
      archetype = {
        title: 'The Experiential Seeker', badgeColor: 'from-purple-500 to-pink-600', badgeText: 'Experience First', icon: 'Sparkles',
        description: 'You value memorable meals, dining, and social events above tangible goods.',
        keyTrait: 'Dining & Entertainment make up > 40% of your expenses.',
      };
    }

    // ---- radar scores (0-100)
    const savingsScore = savingsRate === null ? 0 : safeBound((savingsRate / 40) * 100, 0, 100, 0);

    // Budget discipline: for each budget in the last 3 months, was THAT month's spending inside it?
    const { rows: budgets } = await pool.query(
      `SELECT b.amount AS limit_amt, COALESCE(SUM(e.amount), 0) AS spent_amt
       FROM budgets b
       JOIN categories bc ON bc.id = b.category_id
       LEFT JOIN expenses e ON e.category_id = b.category_id AND e.user_id = b.user_id
         AND e.date >= make_date(b.year, b.month, 1) AND e.date < make_date(b.year, b.month, 1) + interval '1 month'
       WHERE b.user_id = $1 AND (b.year * 12 + b.month) >= (EXTRACT(YEAR FROM CURRENT_DATE) * 12 + EXTRACT(MONTH FROM CURRENT_DATE) - 2)
         AND LOWER(bc.name) NOT IN ('savings', 'investments')
       GROUP BY b.id`,
      [userId]
    );
    const rawDiscipline = budgets.length > 0
      ? 100 - (budgets.filter((b) => parseFloat(b.spent_amt) > parseFloat(b.limit_amt)).length / budgets.length) * 100
      : 80;
    const disciplineScore = safeBound(rawDiscipline, 0, 100, 80);

    // Consistency: how even is weekly spending over the weeks we actually have (up to 12)?
    const now = new Date();
    const dayMs = 86400000;
    const oldest = Math.max(...expenses.map((e) => Math.floor((now - new Date(e.date)) / dayMs)), 0);
    const weeks = Math.min(12, Math.floor((oldest + 1) / 7));
    let consistencyScore = 85;                                                   // not enough history yet: neutral
    if (weeks >= 2) {
      const totals = new Array(weeks).fill(0);
      expenses.forEach((e) => { const w = Math.floor(Math.floor((now - new Date(e.date)) / dayMs) / 7); if (w < weeks) totals[w] += safeNum(parseFloat(e.amount)); });
      const avg = totals.reduce((a, b) => a + b, 0) / weeks;
      const sd = Math.sqrt(totals.reduce((a, v) => a + (v - avg) ** 2, 0) / weeks);
      consistencyScore = avg > 0 ? safeBound(100 - (sd / avg) * 50, 10, 100, 85) : 85;
    }

    const discretionaryControlScore = safeBound((1 - discretionaryRatio) * 100, 0, 100, 50);
    const impulseScore = safeBound(100 - impulseCount * 25, 0, 100, 100);

    const radarScores = [
      { subject: 'Savings Rate', score: savingsScore, fullMark: 100 },
      { subject: 'Budget Discipline', score: disciplineScore, fullMark: 100 },
      { subject: 'Consistency', score: consistencyScore, fullMark: 100 },
      { subject: 'Discretionary Control', score: discretionaryControlScore, fullMark: 100 },
      { subject: 'Impulse Resistance', score: impulseScore, fullMark: 100 },
    ];

    // ---- advice
    const recommendations = [];
    if (weekendRatio >= 0.40) {
      recommendations.push({ title: 'Cap Weekend Outflows', icon: 'Calendar', color: 'text-amber-500',
        text: `${Math.round(weekendRatio * 100)}% of your everyday spending happens on Saturday and Sunday (an even spender is near 29%). A weekend cash limit could save you about ₹${Math.round((weekendSpent * 0.2) / 3).toLocaleString('en-IN')} a month.` });
    }
    if (impulseCount > 0) {
      recommendations.push({ title: '24-Hour Cooling Off Rule', icon: 'Clock', color: 'text-red-500',
        text: `You made ${impulseCount} big purchase${impulseCount > 1 ? 's' : ''} of ₹${Math.round(impulseThreshold).toLocaleString('en-IN')} or more (not bills). Waiting 24 hours before big purchases helps avoid regret buys.` });
    }
    if (discretionaryRatio > 0.45) {
      recommendations.push({ title: 'Optimize Discretionary Categories', icon: 'TrendingUp', color: 'text-purple-500',
        text: `${Math.round(discretionaryRatio * 100)}% of your spending is on wants (shopping, fun, travel). Moving 10% of that into your Savings Vault adds up quickly.` });
    }
    if (savingsRate !== null && savingsRate < 20) {
      recommendations.push({ title: 'Automate 20% Wealth Deposit', icon: 'PiggyBank', color: 'text-emerald-500',
        text: `You kept ${Math.max(0, savingsRate)}% of your income last quarter. Move 20% into your Savings Vault on payday, before you spend it.` });
    }
    if (!incomeKnown) {
      recommendations.push({ title: 'Add Your Income', icon: 'PiggyBank', color: 'text-emerald-500',
        text: 'Log your income so FinanceAI can work out your savings rate and spot big purchases. Until then these insights are limited.' });
    }
    if (recommendations.length < 2) {
      recommendations.push({ title: 'Maintain Financial Momentum', icon: 'ShieldCheck', color: 'text-emerald-500',
        text: 'Your spending patterns look healthy. Keep logging expenses daily via Telegram for precision tracking!' });
    }

    res.json({
      hasData: true,
      incomeKnown,
      hasIncomeData: incomeKnown,
      archetype,
      metrics: {
        savingsRate: savingsRate === null ? 0 : savingsRate,
        discretionaryRatio: Math.round(discretionaryRatio * 100),
        weekendRatio: Math.round(weekendRatio * 100),
        monthlySpentAvg: Math.round(monthlySpentAvg),
        movedToSavingsAvg: Math.round(transferred90 / 3),
        totalTransactions: all.length,
        impulseCount,
      },
      radarScores,
      recommendations,
      coolingOffAlert: impulseScore < 60 ? {
        title: 'Cooling-Off Trigger Warning Active',
        threshold: Math.round(impulseThreshold),
        text: `Impulse Resistance score is ${impulseScore}/100. Try a compulsory 24-hour wait on purchases over ₹${Math.round(impulseThreshold).toLocaleString('en-IN')}.`,
      } : null,
    });
  } catch (error) {
    next(error);
  }
};

export const getMoneyDNA = getFinancialDNA;
