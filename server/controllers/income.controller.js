import { createIncome } from '../services/ledger.js';
import { pool } from '../config/db.js';
import { ensureMonthSetup } from '../utils/monthRollover.js';
import { parseAmount, parseDate, AMOUNT_ERROR } from '../utils/validate.js';

// 1. ADD INCOME
export const add = async (req, res, next) => {
  try {
    const { source, amount, date, is_salary } = req.body;
    
    const numAmount = amount;   // validated and converted by validation/schemas.js
    await createIncome(req.user.id, { source, amount: numAmount, date: date || new Date(), is_salary: !!is_salary });   // also runs Autopilot salary rules
    if (is_salary) {
      await pool.query(`UPDATE users SET monthly_income=$1 WHERE id=$2`, [numAmount, req.user.id]);
    }
    res.json({ success: true });
  } catch (e) { next(e); }
};

// 2. LIST INCOME (Filtered by CURRENT MONTH ONLY)
export const list = async (req, res, next) => {
  try {
    await ensureMonthSetup(req.user.id);
    // ?all=1 returns every income (the Transactions page needs older ones so they can be edited or deleted)
    if (req.query.all === '1') {
      const { rows: everything } = await pool.query(`SELECT * FROM incomes WHERE user_id=$1 ORDER BY date DESC, id DESC`, [req.user.id]);
      return res.json(everything);
    }
    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();
    
    const { rows } = await pool.query(
      `SELECT * FROM incomes 
       WHERE user_id=$1 
       AND date >= make_date($3::int, $2::int, 1) AND date < make_date($3::int, $2::int, 1) + interval '1 month'
       ORDER BY date DESC`,
      [req.user.id, currentMonth, currentYear]
    );
    res.json(rows);
  } catch (e) { next(e); }
};

// 3. UPDATE INCOME
export const update = async (req, res, next) => {
  try {
    const { source, amount, date, is_salary } = req.body;
    
    const numAmount = amount;   // validated and converted by validation/schemas.js
    const upd = await pool.query(
      `UPDATE incomes SET source=$1, amount=$2, date=COALESCE($3, date), is_salary=$4 
       WHERE id=$5 AND user_id=$6`,
      [source, numAmount, date || null, !!is_salary, req.params.id, req.user.id]
    );
    if (upd.rowCount === 0) return res.status(404).json({ error: 'Income not found' });
    if (is_salary) {
      await pool.query(`UPDATE users SET monthly_income=$1 WHERE id=$2`, [numAmount, req.user.id]);
    }
    res.json({ success: true });
  } catch (e) { next(e); }
};

// 4. DELETE INCOME
export const remove = async (req, res, next) => {
  try {
    const del = await pool.query(`DELETE FROM incomes WHERE id=$1 AND user_id=$2`,
      [req.params.id, req.user.id]);
    if (del.rowCount === 0) return res.status(404).json({ error: 'Income not found' });
    res.json({ success: true });
  } catch (e) { next(e); }
};