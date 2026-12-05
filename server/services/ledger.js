// Money-moving operations shared by the web controllers, the AI "confirm" flow and (later) the bot.
import { pool, withTx } from '../config/db.js';
import { autoRebalance } from '../ai/budgetEngine.js';
import { isTransfer } from './money.js';
import { rememberMerchant } from './merchantMemory.js';

export const isAssetName = isTransfer;

/** The goal a savings transaction feeds: the requested goal if it is the user's, else their oldest goal. */
export async function resolveGoalId(c, userId, requestedId) {
  if (requestedId != null && Number.isInteger(Number(requestedId))) {
    const { rows } = await c.query(`SELECT id FROM goals WHERE id=$1 AND user_id=$2`, [requestedId, userId]);
    if (rows[0]) return rows[0].id;
  }
  const { rows } = await c.query(`SELECT id FROM goals WHERE user_id=$1 ORDER BY created_at ASC, id ASC LIMIT 1`, [userId]);
  return rows[0]?.id ?? null;
}

export async function adjustGoal(c, goalId, delta) {
  await c.query(`UPDATE goals SET current_amount = GREATEST(0, current_amount + $1) WHERE id=$2`, [delta, goalId]);
}

export async function createVaultGoal(c, userId, amount) {
  const { rows } = await c.query(
    `INSERT INTO goals (user_id, name, target_amount, current_amount, icon)
     VALUES ($1, 'Emergency & Wealth Vault', 100000, $2, '🛡️') RETURNING id`,
    [userId, amount]
  );
  return rows[0].id;
}


export async function createExpense(userId, input) {
    const { category_id, amount, description, date, merchant, item_name, payment_method, mood, goal_id } = input;
    const numAmount = amount;                       // already validated + converted (validation/schemas.js)
    const now = new Date(date || Date.now());
    const month = now.getMonth() + 1, year = now.getFullYear();

    // One transaction: expense + goal sync + budget rebalance succeed or fail together
    const warning = await withTx(async (c) => {
      const { rows: catInfo } = await c.query(`SELECT name FROM categories WHERE id=$1`, [category_id]);
      if (!catInfo[0]) { const e = new Error('Unknown category'); e.status = 400; throw e; }
      const catName = catInfo[0].name;
      const isAssetTransfer = isAssetName(catName);

      let linkedGoal = null;
      if (isAssetTransfer) {
        linkedGoal = await resolveGoalId(c, userId, goal_id);
        if (linkedGoal === null) linkedGoal = await createVaultGoal(c, userId, 0);
        await adjustGoal(c, linkedGoal, numAmount);
      }

      await c.query(
        `INSERT INTO expenses (user_id, category_id, amount, description, date, merchant, item_name, payment_method, mood, goal_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [userId, category_id, numAmount, description, date || now, merchant || null, item_name || null, payment_method || null, mood || null, linkedGoal]
      );

      await rememberMerchant(c, userId, merchant, category_id);

      if (isAssetTransfer) return null;

      const { rows: b } = await c.query(
        `SELECT * FROM budgets WHERE user_id=$1 AND category_id=$2 AND month=$3 AND year=$4`,
        [userId, category_id, month, year]
      );
      const { rows: spent } = await c.query(
        `SELECT COALESCE(SUM(amount),0) as total FROM expenses
         WHERE user_id=$1 AND category_id=$2 AND date >= make_date($4::int, $3::int, 1) AND date < make_date($4::int, $3::int, 1) + interval '1 month'`,
        [userId, category_id, month, year]
      );
      const budget = b[0] ? parseFloat(b[0].amount) : 0;
      const totalSpent = parseFloat(spent[0].total);
      if (!(budget > 0 && totalSpent > budget)) return null;

      const { rows: u } = await c.query(`SELECT auto_rebalance, monthly_income FROM users WHERE id=$1`, [userId]);
      if (u[0]?.auto_rebalance) {
        const { rows: all } = await c.query(
          `SELECT b.id, b.amount, c.name FROM budgets b JOIN categories c ON c.id=b.category_id
           WHERE b.user_id=$1 AND b.month=$2 AND b.year=$3`,
          [userId, month, year]
        );
        const map = Object.fromEntries(all.map(x => [x.name, parseFloat(x.amount)]));
        map[catName] = totalSpent;
        const rebalanced = autoRebalance(map, catName, parseFloat(u[0].monthly_income));
        for (const x of all) {
          const v = Number(rebalanced[x.name]);
          if (Number.isFinite(v) && v >= 0) await c.query(`UPDATE budgets SET amount=$1 WHERE id=$2`, [v, x.id]);
        }
      }
      return { over: true, budget, spent: totalSpent, category_id };
    });

    await runAutopilot('onExpense', userId, { category_id, date });
    return { warning };
}


/** Put money into a goal and write the matching Savings entry, atomically. Returns false when the goal is not theirs. */
export async function depositToGoal(userId, goalId, amount) {
  return withTx(async (c) => {
    const { rows } = await c.query(`SELECT * FROM goals WHERE id=$1 AND user_id=$2 FOR UPDATE`, [goalId, userId]);
    if (!rows[0]) return false;
    const goal = rows[0];
    const { rows: catRows } = await c.query(`SELECT id FROM categories WHERE LOWER(name) = 'savings' LIMIT 1`);
    if (!catRows[0]) { const e = new Error('Savings category is missing'); e.status = 500; throw e; }
    await c.query(`UPDATE goals SET current_amount = current_amount + $1 WHERE id=$2 AND user_id=$3`, [amount, goalId, userId]);
    await c.query(
      `INSERT INTO expenses (user_id, category_id, amount, description, merchant, date, payment_method, goal_id)
       VALUES ($1, $2, $3, $4, $5, CURRENT_DATE, 'transfer', $6)`,
      [userId, catRows[0].id, amount, `Deposit to ${goal.name}`, goal.name, goal.id]
    );
    return true;
  });
}

/** Set this month's budget for one category (creates the row if the user has none yet). */
export async function setBudgetForCategory(userId, categoryId, amount, now = new Date()) {
  const month = now.getMonth() + 1, year = now.getFullYear();
  return withTx(async (c) => {
    const upd = await c.query(
      `UPDATE budgets SET amount=$1, is_ai_generated=false WHERE user_id=$2 AND category_id=$3 AND month=$4 AND year=$5`,
      [amount, userId, categoryId, month, year]);
    if (upd.rowCount === 0) {
      await c.query(`INSERT INTO budgets (user_id, category_id, amount, month, year, is_ai_generated) VALUES ($1,$2,$3,$4,$5,false)`, [userId, categoryId, amount, month, year]);
    }
    return true;
  });
}

/** Save an income (used by the bank import). Same rules as the web form: positive amount, a date, a short source. */
export async function createIncome(userId, { source, amount, date, is_salary = false }, db = pool) {
  const { rows } = await db.query(`INSERT INTO incomes (user_id, source, amount, date, is_salary) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [userId, String(source || 'Income').slice(0, 50), amount, date || new Date(), !!is_salary]);
  await runAutopilot('onIncome', userId, { id: rows[0].id, amount, source, is_salary });
  return rows[0].id;
}

/** Autopilot rules run AFTER the money is saved; a rule that fails is logged and never undoes the save. */
export async function runAutopilot(hook, userId, payload) {
  try { const m = await import('./autopilot.js'); await m[hook](userId, payload); }
  catch (e) { console.error(`Autopilot ${hook} failed:`, e.message); }
}

/** Delete one expense of this user; a Savings/Investments entry also takes the money back out of its goal. */
export async function deleteExpense(userId, id) {
  return withTx(async (c) => {
    const { rows } = await c.query(
      `SELECT e.*, c.name AS category_name FROM expenses e JOIN categories c ON c.id = e.category_id
       WHERE e.id=$1 AND e.user_id=$2 FOR UPDATE OF e`, [id, userId]);
    const exp = rows[0];
    if (!exp) return false;
    if (isAssetName(exp.category_name)) {
      const goalId = exp.goal_id ?? await resolveGoalId(c, userId, null);
      if (goalId) await adjustGoal(c, goalId, -parseFloat(exp.amount));
    }
    await c.query(`DELETE FROM expenses WHERE id=$1 AND user_id=$2`, [id, userId]);
    return true;
  });
}

/** Correct the amount of a normal (non-savings) expense to what the bank shows. Savings entries are changed on the goal page. */
export async function setExpenseAmount(userId, id, amount) {
  return withTx(async (c) => {
    const { rows } = await c.query(
      `SELECT e.id, c.name AS category_name FROM expenses e JOIN categories c ON c.id = e.category_id
       WHERE e.id=$1 AND e.user_id=$2 FOR UPDATE OF e`, [id, userId]);
    if (!rows[0]) return false;
    if (isAssetName(rows[0].category_name)) { const e = new Error('Savings entries are changed from the goal page'); e.status = 400; throw e; }
    await c.query(`UPDATE expenses SET amount=$1 WHERE id=$2 AND user_id=$3`, [amount, id, userId]);
    return true;
  });
}
