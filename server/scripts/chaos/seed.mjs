// Fills a SCRATCH database for the load test. Refuses to run against finance_manager.
//   DB_NAME=finance_chaos USERS=120000 HISTORY=10 WHALES=5 WHALE_ROWS=250000 node scripts/chaos/seed.mjs
import pg from 'pg';
import bcrypt from 'bcrypt';

const DB = process.env.DB_NAME;
if (!DB || DB === 'finance_manager' || !/chaos|stress|test/.test(DB)) { console.error('Refusing: DB_NAME must be a scratch database'); process.exit(2); }
const USERS = +process.env.USERS || 120000, HISTORY = +process.env.HISTORY || 10, WHALES = +process.env.WHALES || 5, WHALE_ROWS = +process.env.WHALE_ROWS || 250000;
const db = new pg.Client({ database: DB, host: process.env.DB_HOST || 'localhost', user: process.env.DB_USER || 'postgres', password: process.env.DB_PASS || 'postgres' });
await db.connect();
const step = async (name, sql, params = []) => { const t = Date.now(); await db.query(sql, params); console.log(`${name}: ${((Date.now() - t) / 1000).toFixed(1)} s`); };

const hash = await bcrypt.hash('Chaos#Pass123', 10);   // one real hash, shared by every test account
await step(`users (${USERS} + ${WHALES} whales)`, `INSERT INTO users (name, email, password_hash, monthly_income)
  SELECT 'Chaos User ' || g, 'chaos_' || g || '@example.test', $1, 60000 FROM generate_series(1, $2) g`, [hash, USERS + WHALES]);
await step('salaries (this month and last month)', `INSERT INTO incomes (user_id, source, amount, date, is_salary)
  SELECT id, 'Salary', 60000, d, true FROM users CROSS JOIN (VALUES (date_trunc('month', current_date)::date), ((date_trunc('month', current_date) - interval '1 month')::date)) v(d)
  WHERE email LIKE 'chaos_%'`);
await step(`history (${HISTORY} expenses per user, last 6 months)`, `INSERT INTO expenses (user_id, category_id, amount, merchant, payment_method, mood, date, description)
  SELECT u.id, 1 + (random()*4)::int, round((50 + random()*1950)::numeric, 2), (ARRAY['Swiggy','Uber','Amazon','DMart','Zara'])[1 + (random()*4)::int],
         'UPI', 'neutral', current_date - (g * 17 % 180), 'seed'
  FROM users u CROSS JOIN generate_series(1, $1) g WHERE u.email LIKE 'chaos_%'`, [HISTORY]);
await step('one goal per user', `INSERT INTO goals (user_id, name, target_amount, current_amount, deadline)
  SELECT id, 'Emergency Fund', 100000, 0, current_date + 365 FROM users WHERE email LIKE 'chaos_%'`);
await step('7 budgets per user (this month)', `INSERT INTO budgets (user_id, category_id, month, year, amount, is_ai_generated)
  SELECT u.id, c.id, extract(month from current_date), extract(year from current_date), 8000, false
  FROM users u CROSS JOIN categories c WHERE u.email LIKE 'chaos_%'`);
await step(`whales: ${WHALES} x ${WHALE_ROWS} expenses over 3 years`, `INSERT INTO expenses (user_id, category_id, amount, merchant, payment_method, mood, date, description)
  SELECT u.id, 1 + (random()*6)::int, round((50 + random()*4950)::numeric, 2), 'Shop ' || (g % 500), 'Card', 'neutral', current_date - (g % 1095), 'whale'
  FROM (SELECT id FROM users WHERE email LIKE 'chaos_%' ORDER BY id DESC LIMIT $1) u CROSS JOIN generate_series(1, $2) g`, [WHALES, WHALE_ROWS]);
await step('ANALYZE', 'ANALYZE');
const { rows } = await db.query(`SELECT (SELECT count(*) FROM users)::int AS users, (SELECT count(*) FROM expenses)::int AS expenses,
  (SELECT count(*) FROM budgets)::int AS budgets, pg_size_pretty(pg_database_size(current_database())) AS size`);
console.log('database:', rows[0]);
await db.end();
