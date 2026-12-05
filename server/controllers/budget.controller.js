// Monthly budgets: list, change, rebalance and generate. The "can I buy this?" checker is in purchase.controller.js.
import { pool, withTx } from '../config/db.js';
import { ensureMonthSetup } from '../utils/monthRollover.js';
import { parseAmount, AMOUNT_ERROR } from '../utils/validate.js';
import { autoRebalance } from '../ai/budgetEngine.js';


// ✅ FIXED LIST FUNCTION - Returns monthlyIncome and stored budgets correctly
export const list = async (req, res, next) => {
  try {
    const userId = req.user.id;
    await ensureMonthSetup(userId);
    const today = new Date();
    const month = parseInt(req.query.month, 10) || today.getMonth() + 1;
    const year = parseInt(req.query.year, 10) || today.getFullYear();

    // Get budgets
    const { rows: budgetRows } = await pool.query(
      `SELECT b.*, c.name as category_name, c.icon, c.type 
       FROM budgets b
       JOIN categories c ON c.id = b.category_id
       WHERE b.user_id = $1 AND b.month = $2 AND b.year = $3 AND NOT EXISTS (SELECT 1 FROM user_disabled_categories udc WHERE udc.user_id = $1 AND udc.category_id = c.id)
       ORDER BY c.name`,
      [userId, month, year]
    );

    // Get total income for current month
    const { rows: incomeRows } = await pool.query(
      `SELECT COALESCE(SUM(amount), 0) as total 
       FROM incomes 
       WHERE user_id=$1 
       AND date >= make_date($3::int, $2::int, 1) AND date < make_date($3::int, $2::int, 1) + interval '1 month'`,
      [userId, month, year]
    );

    const monthlyIncome = parseFloat(incomeRows[0]?.total || 0);

    // ✅ Calculate spending for EACH budget category
    const budgetsWithSpending = await Promise.all(
      budgetRows.map(async (budget) => {
        const { rows: spentRows } = await pool.query(
          `SELECT COALESCE(SUM(amount), 0) as total 
           FROM expenses 
           WHERE user_id=$1 
           AND category_id=$2 
           AND date >= make_date($4::int, $3::int, 1) AND date < make_date($4::int, $3::int, 1) + interval '1 month'`,
          [userId, budget.category_id, month, year]
        );

        return {
          ...budget,
          spent: parseFloat(spentRows[0]?.total || 0)
        };
      })
    );

    res.json({
      budgets: budgetsWithSpending,
      monthlyIncome: monthlyIncome
    });
  } catch (e) {
    console.error("BUDGET LIST ERROR:", e);
    next(e);
  }
};

export const update = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { amount } = req.body;
    
    // Validate amount
    const numAmount = parseAmount(amount);
    if (numAmount === null) return res.status(400).json({ error: AMOUNT_ERROR });
    
    const upd = await pool.query(
      `UPDATE budgets SET amount=$1, is_ai_generated=false WHERE id=$2 AND user_id=$3`,
      [numAmount, id, req.user.id]
    );
    if (upd.rowCount === 0) return res.status(404).json({ error: 'Budget not found' });
    res.json({ success: true });
  } catch (e) { next(e); }
};

export const rebalance = async (req, res, next) => {
  try {
    const { categoryId, newSpent } = req.body;
    const now = new Date();
    const month = now.getMonth() + 1, year = now.getFullYear();
    const { rows: budgets } = await pool.query(
      `SELECT b.*, c.name FROM budgets b JOIN categories c ON c.id=b.category_id
       WHERE b.user_id=$1 AND b.month=$2 AND b.year=$3`,
      [req.user.id, month, year]
    );
    const { rows: u } = await pool.query(`SELECT monthly_income FROM users WHERE id=$1`, [req.user.id]);
    const income = parseFloat(u[0].monthly_income);

    const map = Object.fromEntries(budgets.map(b => [b.name, parseFloat(b.amount)]));
    const overCat = budgets.find(b => b.category_id == categoryId)?.name;
    map[overCat] = newSpent;
    const rebalanced = autoRebalance(map, overCat, income);

    for (const b of budgets) {
      await pool.query(`UPDATE budgets SET amount=$1 WHERE id=$2`,
        [rebalanced[b.name], b.id]);
    }
    res.json({ success: true, budgets: rebalanced });
  } catch (e) { next(e); }
};

export const generateWithAI = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const now = new Date();
    const month = now.getMonth() + 1;
    const year = now.getFullYear();
    const { monthly_limit, total_budget } = req.body || {};

    // 1. Determine total monthly limit
    // If a limit is sent it must be a real positive amount; if none is sent we derive one from income below.
    const sent = monthly_limit ?? total_budget;
    let totalMonthlyLimit = 0;
    if (sent !== undefined && sent !== null && sent !== '') {
      const parsed = parseAmount(sent);
      if (parsed === null) return res.status(400).json({ error: 'Monthly limit must be a positive number (max 1,000,000,000)' });
      totalMonthlyLimit = parsed;
    }

    if (totalMonthlyLimit <= 0) {
      // Get TOTAL income from incomes table
      const { rows: incomeRows } = await pool.query(
        `SELECT COALESCE(SUM(amount), 0) as total 
         FROM incomes 
         WHERE user_id=$1 
         AND date >= make_date($3::int, $2::int, 1) AND date < make_date($3::int, $2::int, 1) + interval '1 month'`,
        [userId, month, year]
      );
      totalMonthlyLimit = parseFloat(incomeRows[0]?.total || 0);

      if (totalMonthlyLimit === 0) {
        const { rows: u } = await pool.query(`SELECT monthly_income FROM users WHERE id=$1`, [userId]);
        totalMonthlyLimit = parseFloat(u[0]?.monthly_income || 0);
      }

      if (totalMonthlyLimit === 0) {
        totalMonthlyLimit = 25000; // Sensible default benchmark
      }
    }

    // Get ONLY ACTIVE categories
    const { rows: activeCats } = await pool.query(
      `SELECT c.name FROM categories c
       WHERE NOT EXISTS (SELECT 1 FROM user_disabled_categories udc WHERE udc.user_id = $1 AND udc.category_id = c.id)
       ORDER BY c.id`,
      [userId]
    );

    const activeCategoryNames = activeCats.map(c => c.name);

    if (activeCategoryNames.length === 0) {
      return res.status(400).json({
        error: 'No active categories. Enable at least one category!'
      });
    }

    // Generate budget
    const { generateAIBudget } = await import('../ai/budgetEngine.js');
    const newBudgets = generateAIBudget(totalMonthlyLimit, activeCategoryNames);

    // Replace this month's budgets in ONE transaction so a failure can never leave the user with none
    const { rows: allCats } = await pool.query(`SELECT id, name FROM categories`);
    const catMap = Object.fromEntries(allCats.map(c => [c.name, c.id]));
    await withTx(async (c) => {
      await c.query(`DELETE FROM budgets WHERE user_id=$1 AND month=$2 AND year=$3`, [userId, month, year]);
      for (const [categoryName, amount] of Object.entries(newBudgets)) {
        if (catMap[categoryName]) {
          await c.query(
            `INSERT INTO budgets (user_id, category_id, amount, month, year, is_ai_generated) VALUES ($1, $2, $3, $4, $5, true)`,
            [userId, catMap[categoryName], amount, month, year]
          );
        }
      }
    });

    res.json({
      success: true,
      message: 'AI Guardrails generated successfully!',
      totalLimit: totalMonthlyLimit,
      budgets: newBudgets
    });
  } catch (e) {
    console.error("GENERATE AI ERROR:", e);
    next(e);
  }
};
