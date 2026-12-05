import { pool } from '../config/db.js';

// This is the SINGLE SOURCE OF TRUTH for income calculation
export const getCurrentMonthTotalIncome = async (userId) => {
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(amount), 0) as total 
     FROM incomes 
     WHERE user_id=$1 
     AND date >= make_date($3::int, $2::int, 1) AND date < make_date($3::int, $2::int, 1) + interval '1 month'`,
    [userId, currentMonth, currentYear]
  );
  
  return parseFloat(rows[0].total);
};