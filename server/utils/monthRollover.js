import { withTx } from '../config/db.js';

/**
 * Month rollover. Income and budgets are per calendar month, so on the 1st every
 * real user would otherwise see ₹0 income and no budgets until they re-enter everything.
 *
 * Once per user per month (guarded by users.rollover_month, so deleting the carried-over
 * row won't recreate it):
 *   - if there is no income this month, carry over the latest salary (flagged auto_carried)
 *   - if there are no budgets this month, copy the most recent month's budgets
 */
export async function ensureMonthSetup(userId, now = new Date()) {
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const tag = `${year}-${String(month).padStart(2, '0')}`;
  const firstOfMonth = `${tag}-01`;

  try {
    await withTx(async (c) => {
      // Atomic gate: only one request per month proceeds (the row lock serialises concurrent calls)
      const gate = await c.query(
        `UPDATE users SET rollover_month = $2 WHERE id = $1 AND rollover_month IS DISTINCT FROM $2 RETURNING id`,
        [userId, tag]
      );
      if (gate.rowCount === 0) return;

      const { rows: inc } = await c.query(
        `SELECT 1 FROM incomes WHERE user_id=$1 AND date >= make_date($3::int, $2::int, 1) AND date < make_date($3::int, $2::int, 1) + interval '1 month' LIMIT 1`,
        [userId, month, year]
      );
      if (inc.length === 0) {
        const { rows: last } = await c.query(
          `SELECT source, amount FROM incomes WHERE user_id=$1 AND is_salary = true AND date < $2
           ORDER BY date DESC, id DESC LIMIT 1`,
          [userId, firstOfMonth]
        );
        if (last[0]) {
          await c.query(
            `INSERT INTO incomes (user_id, source, amount, date, is_salary, auto_carried) VALUES ($1,$2,$3,$4,true,true)`,
            [userId, last[0].source, last[0].amount, firstOfMonth]
          );
          await c.query(`UPDATE users SET monthly_income=$1 WHERE id=$2`, [last[0].amount, userId]);
        }
      }

      const { rows: bud } = await c.query(
        `SELECT 1 FROM budgets WHERE user_id=$1 AND month=$2 AND year=$3 LIMIT 1`,
        [userId, month, year]
      );
      if (bud.length === 0) {
        await c.query(
          `INSERT INTO budgets (user_id, category_id, month, year, amount, is_ai_generated)
           SELECT user_id, category_id, $2, $3, amount, false FROM budgets
           WHERE user_id = $1 AND (year, month) = (
             SELECT year, month FROM budgets WHERE user_id = $1 AND (year, month) < ($3, $2)
             ORDER BY year DESC, month DESC LIMIT 1)
           ON CONFLICT DO NOTHING`,
          [userId, month, year]
        );
      }
    });
  } catch (err) {
    // Never break the page because rollover failed; it retries on the next request
    console.error('Month rollover failed:', err.message);
  }
}
