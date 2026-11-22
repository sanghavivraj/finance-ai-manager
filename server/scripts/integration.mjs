// Real-database integration checks (rollover, goal sync, transactions).
// Needs a scratch DB:  createdb finance_test && psql -d finance_test -f ../database/schema.sql
// Run:  npm run test:integration      (never point DB_NAME at your real database)
process.env.DB_NAME = process.env.DB_NAME || 'finance_test';
if (process.env.DB_NAME === 'finance_manager') { console.error('Refusing to run against the real database'); process.exit(2); }
process.env.NODE_ENV = 'test';
const S = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const { pool, withTx } = await import(`${S}/config/db.js`);
const { ensureMonthSetup } = await import(`${S}/utils/monthRollover.js`);
const goals = await import(`${S}/controllers/goal.controller.js`);
const expenses = await import(`${S}/controllers/expense.controller.js`);
const { runMigrations } = await import(`${S}/config/migrate.js`);
await runMigrations();            // base tables + versioned migrations

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };
const call = async (fn, user, { body = {}, params = {}, query = {} } = {}) => {
  let out = { status: 200, body: null };
  const res = { status(c) { out.status = c; return this; }, json(b) { out.body = b; return this; } };
  let err = null;
  await fn({ user: { id: user }, body, params, query }, res, (e) => { err = e; });
  if (err) out = { status: err.status || 500, body: { error: err.message } };
  return out;
};
const q = async (sql, p = []) => (await pool.query(sql, p)).rows;

// fresh user
const email = `t${Date.now()}@x.dev`;
const uid = (await q(`INSERT INTO users (name,email,password_hash) VALUES ('T',$1,'x') RETURNING id`, [email]))[0].id;
const cat = async (n) => (await q(`SELECT id FROM categories WHERE name=$1`, [n]))[0].id;
const food = await cat('Food'), savings = await cat('Savings');

// ---------- A. MONTH ROLLOVER ----------
const now = new Date();
const prev = new Date(now.getFullYear(), now.getMonth() - 1, 15);
const prevDate = prev.toISOString().slice(0, 10);
await q(`INSERT INTO incomes (user_id,source,amount,date,is_salary) VALUES ($1,'Salary',60000,$2,true)`, [uid, prevDate]);
await q(`INSERT INTO budgets (user_id,category_id,month,year,amount,is_ai_generated) VALUES ($1,$2,$3,$4,9000,true)`, [uid, food, prev.getMonth() + 1, prev.getFullYear()]);

await ensureMonthSetup(uid);
let inc = await q(`SELECT * FROM incomes WHERE user_id=$1 AND EXTRACT(MONTH FROM date)=$2 AND EXTRACT(YEAR FROM date)=$3`, [uid, now.getMonth() + 1, now.getFullYear()]);
check('rollover carries last salary into the new month', inc.length === 1 && Number(inc[0].amount) === 60000 && inc[0].auto_carried === true);
let bud = await q(`SELECT * FROM budgets WHERE user_id=$1 AND month=$2 AND year=$3`, [uid, now.getMonth() + 1, now.getFullYear()]);
check("rollover copies last month's budgets", bud.length === 1 && Number(bud[0].amount) === 9000);

await ensureMonthSetup(uid);
inc = await q(`SELECT 1 FROM incomes WHERE user_id=$1 AND auto_carried`, [uid]);
check('rollover is idempotent (no duplicate on 2nd call)', inc.length === 1);

await q(`DELETE FROM incomes WHERE user_id=$1 AND auto_carried`, [uid]);
await ensureMonthSetup(uid);
inc = await q(`SELECT 1 FROM incomes WHERE user_id=$1 AND auto_carried`, [uid]);
check('deleting the carried salary is respected (not re-created)', inc.length === 0);

// concurrent calls in a new "month" must not double-insert
await q(`UPDATE users SET rollover_month=NULL WHERE id=$1`, [uid]);
await q(`DELETE FROM budgets WHERE user_id=$1 AND month=$2 AND year=$3`, [uid, now.getMonth() + 1, now.getFullYear()]);
await Promise.all([1, 2, 3, 4, 5].map(() => ensureMonthSetup(uid)));
inc = await q(`SELECT 1 FROM incomes WHERE user_id=$1 AND auto_carried`, [uid]);
bud = await q(`SELECT 1 FROM budgets WHERE user_id=$1 AND month=$2 AND year=$3`, [uid, now.getMonth() + 1, now.getFullYear()]);
check('5 concurrent rollovers insert exactly one salary + one budget set', inc.length === 1 && bud.length === 1, `(income rows ${inc.length}, budget rows ${bud.length})`);

// new user with no history: nothing invented
const uid2 = (await q(`INSERT INTO users (name,email,password_hash) VALUES ('N',$1,'x') RETURNING id`, [`n${Date.now()}@x.dev`]))[0].id;
await ensureMonthSetup(uid2);
check('brand-new user gets no invented income/budgets', (await q(`SELECT 1 FROM incomes WHERE user_id=$1`, [uid2])).length === 0 && (await q(`SELECT 1 FROM budgets WHERE user_id=$1`, [uid2])).length === 0);

// ---------- B. GOAL SYNC WITH MULTIPLE GOALS ----------
const gA = (await call(goals.create, uid, { body: { name: 'Goal A', target: 10000 } })).body;
await new Promise((r) => setTimeout(r, 20));
const gB = (await call(goals.create, uid, { body: { name: 'Goal B', target: 20000 } })).body;
const dep = await call(goals.deposit, uid, { params: { id: gB.id }, body: { amount: 500 } });
check('deposit to goal B succeeds', dep.status === 200);
const bal = async (id) => Number((await q(`SELECT current_amount FROM goals WHERE id=$1`, [id]))[0].current_amount);
check('deposit credited goal B, not goal A', (await bal(gB.id)) === 500 && (await bal(gA.id)) === 0);
const depExp = (await q(`SELECT id, goal_id FROM expenses WHERE user_id=$1 AND description LIKE 'Deposit to%'`, [uid]))[0];
check('deposit expense is linked to goal B', depExp.goal_id === gB.id);
const del = await call(expenses.remove, uid, { params: { id: depExp.id } });
check('deleting that expense debits goal B (not the first goal)', del.status === 200 && (await bal(gB.id)) === 0 && (await bal(gA.id)) === 0);

// savings expense via expense API with explicit goal
const add = await call(expenses.add, uid, { body: { category_id: savings, amount: 300, description: 's', goal_id: gB.id } });
check('savings expense with goal_id credits that goal', add.status === 200 && (await bal(gB.id)) === 300 && (await bal(gA.id)) === 0);
const e2 = (await q(`SELECT id FROM expenses WHERE user_id=$1 AND amount=300`, [uid]))[0];
const upd = await call(expenses.update, uid, { params: { id: e2.id }, body: { category_id: savings, amount: 450, description: 's', date: new Date().toISOString().slice(0, 10) } });
check('editing amount adjusts the same goal by the difference', upd.status === 200 && (await bal(gB.id)) === 450);
const upd2 = await call(expenses.update, uid, { params: { id: e2.id }, body: { category_id: food, amount: 450, description: 's', date: new Date().toISOString().slice(0, 10) } });
check('moving savings → food removes it from the goal', upd2.status === 200 && (await bal(gB.id)) === 0);

// ---------- C. ATOMICITY ----------
const before = (await q(`SELECT COUNT(*)::int AS n FROM expenses WHERE user_id=$1`, [uid]))[0].n;
const bad = await call(expenses.add, uid, { body: { category_id: 999999, amount: 10, description: 'x' } });
const after = (await q(`SELECT COUNT(*)::int AS n FROM expenses WHERE user_id=$1`, [uid]))[0].n;
check('unknown category → 400 and nothing written', bad.status === 400 && before === after);

let threw = false;
try {
  await withTx(async (c) => {
    await c.query(`INSERT INTO expenses (user_id,category_id,amount,description,date) VALUES ($1,$2,77,'rollback-me',CURRENT_DATE)`, [uid, food]);
    await c.query(`UPDATE goals SET current_amount = current_amount + 1000 WHERE id=$1`, [gA.id]);
    throw new Error('boom');
  });
} catch { threw = true; }
check('failed transaction rolls back BOTH the expense and the goal change', threw && (await q(`SELECT 1 FROM expenses WHERE description='rollback-me'`)).length === 0 && (await bal(gA.id)) === 0);

// goal deletion keeps ledger rows (goal_id → NULL), no crash
await call(goals.deposit, uid, { params: { id: gA.id }, body: { amount: 100 } });
await call(goals.remove, uid, { params: { id: gA.id } });
check('deleting a goal keeps its ledger entries (goal_id set NULL)', (await q(`SELECT 1 FROM expenses WHERE user_id=$1 AND description='Deposit to Goal A' AND goal_id IS NULL`, [uid])).length === 1);

await q(`DELETE FROM users WHERE id = ANY($1)`, [[uid, uid2]]);
console.log(`\n${pass} passed, ${fail} failed`);
await pool.end();
process.exit(fail ? 1 : 0);
