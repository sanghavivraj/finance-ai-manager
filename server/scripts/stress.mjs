// Stress test: N fake users use every feature at the same time, against a running API + SCRATCH database.
//   BASE=http://localhost:5051 USERS=1000 CONC=200 node scripts/stress.mjs
// Never point this at the real database. Start the API with REGISTER_RATE_MAX high (e.g. 100000).
const BASE = process.env.BASE || 'http://localhost:5051';
const USERS = +process.env.USERS || 1000;
const CONC = +process.env.CONC || 200;
const RUN = Date.now().toString(36);
const REG_CONC = +process.env.REG_CONC || CONC;   // sign-ups are CPU heavy (password hashing)

const stats = new Map();   // endpoint -> { n, ms[], codes{} }
const fails = [];
const rec = (key, ms, status) => {
  let s = stats.get(key); if (!s) stats.set(key, (s = { ms: [], codes: {} }));
  s.ms.push(ms); s.codes[status] = (s.codes[status] || 0) + 1;
};
async function call(method, path, token, body, key) {
  const t = performance.now();
  let status = 0, data = null;
  try {
    const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    status = r.status; const txt = await r.text(); try { data = JSON.parse(txt); } catch { data = txt; }
  } catch (e) { status = 'NETERR'; data = String(e.cause?.code || e.message); }
  rec(key || `${method} ${path.replace(/\/\d+/g, '/:id').split('?')[0]}`, performance.now() - t, status);
  return { status, data };
}
const check = (cond, msg) => { if (!cond) fails.push(msg); return cond; };
async function pool(items, conc, fn) {
  let i = 0; const out = new Array(items.length);
  await Promise.all(Array.from({ length: Math.min(conc, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))] : 0; };
const day = (d) => { const x = new Date(); x.setDate(Math.max(1, x.getDate() - d)); return x.toISOString().slice(0, 10); };
const MERCH = ['Swiggy', 'Zomato', 'Uber', 'Ola', 'Amazon', 'Zara', 'BigBasket', 'Netflix', 'Airtel', 'DMart'];

const phase = async (name, fn) => { const t = performance.now(); console.log(`\n▶ ${name}`); const r = await fn(); console.log(`  done in ${((performance.now() - t) / 1000).toFixed(1)} s`); return r; };

// ---------- 1. sign-up storm ----------
const users = await phase(`Register ${USERS} users (${REG_CONC} at a time)`, () => pool([...Array(USERS).keys()], REG_CONC, async (k) => {
  const email = `stress_${RUN}_${k}@example.test`;
  const r = await call('POST', '/api/auth/register', null, { name: `Stress User ${k}`, email, password: 'Stress#Pass123' });
  if (!check(r.status === 201 || r.status === 200, `register ${k} -> ${r.status} ${JSON.stringify(r.data).slice(0, 80)}`)) return null;
  return { k, email, token: r.data.token, id: r.data.user?.id };
}));
const live = users.filter(Boolean);
console.log(`  ${live.length}/${USERS} registered`);

// ---------- 1b. massive history, written straight into the SCRATCH database ----------
// HISTORY = expenses per user before this month; POWER_USERS heavy accounts get POWER_ROWS more each.
const HISTORY = +process.env.HISTORY || 0, POWER_USERS = +process.env.POWER_USERS || 0, POWER_ROWS = +process.env.POWER_ROWS || 0;
if (HISTORY || POWER_USERS) {
  const dbName = process.env.DB_NAME;
  if (!dbName || dbName === 'finance_manager') { console.error('Refusing to seed: set DB_NAME to a scratch database'); process.exit(2); }
  const { default: pg } = await import('pg');
  const db = new pg.Client({ host: process.env.DB_HOST || 'localhost', port: process.env.DB_PORT || 5432, user: process.env.DB_USER || 'postgres', password: process.env.DB_PASS || 'postgres', database: dbName });
  await db.connect();
  const like = `stress_${RUN}_%`;
  await phase(`Seed ${HISTORY} past expenses + 10 salaries for each of ${live.length} users`, async () => {
    await db.query(`INSERT INTO expenses (user_id, category_id, amount, merchant, payment_method, mood, date, description)
      SELECT u.id, 1 + (random()*6)::int, round((50 + random()*4950)::numeric, 2),
             (ARRAY['Swiggy','Zomato','Uber','Ola','Amazon','Zara','BigBasket','Netflix','Airtel','DMart'])[1 + (random()*9)::int],
             'UPI', 'neutral', date_trunc('month', current_date)::date - (1 + (g % 300)), 'history'
      FROM users u CROSS JOIN generate_series(1, $2) g WHERE u.email LIKE $1`, [like, HISTORY]);
    await db.query(`INSERT INTO incomes (user_id, source, amount, date, is_salary)
      SELECT u.id, 'Old salary', 60000, (date_trunc('month', current_date) - (m || ' month')::interval)::date, true
      FROM users u CROSS JOIN generate_series(1, 10) m WHERE u.email LIKE $1`, [like]);
  });
  if (POWER_USERS) await phase(`Seed ${POWER_ROWS} extra expenses for ${POWER_USERS} power users (3 years)`, async () => {
    const ids = live.slice(0, POWER_USERS).map((u) => u.id);
    await db.query(`INSERT INTO expenses (user_id, category_id, amount, merchant, payment_method, mood, date, description)
      SELECT uid, 1 + (random()*6)::int, round((50 + random()*4950)::numeric, 2), 'Bulk Shop ' || (g % 400), 'Card', 'neutral',
             date_trunc('month', current_date)::date - (1 + (g % 1095)), 'power'
      FROM unnest($1::int[]) uid CROSS JOIN generate_series(1, $2) g`, [ids, POWER_ROWS]);
  });
  await db.query('ANALYZE');
  const { rows } = await db.query(`SELECT (SELECT count(*) FROM expenses)::bigint AS expenses, (SELECT count(*) FROM incomes)::bigint AS incomes,
    (SELECT count(*) FROM users)::bigint AS users, pg_size_pretty(pg_database_size(current_database())) AS size`);
  console.log(`  database now: ${rows[0].users} users, ${rows[0].expenses} expenses, ${rows[0].incomes} incomes, ${rows[0].size}`);
  await db.end();
}

// ---------- 2. every feature, every user, at the same time ----------
await phase(`${live.length} users use every feature (${CONC} at a time)`, () => pool(live, CONC, async (u) => {
  const T = u.token, G = (p, key) => call('GET', p, T, undefined, key), P = (p, b, key) => call('POST', p, T, b, key);
  await G('/api/auth/me');
  const cats = (await G('/api/categories')).data;
  if (!check(Array.isArray(cats) && cats.length >= 7, `user ${u.k} categories`)) return;
  const cat = (n) => cats.find((c) => c.name === n)?.id;
  u.income = 50000 + (u.k % 50) * 1000;
  await P('/api/incomes', { source: 'Salary', amount: u.income, date: day(3), is_salary: true });
  await P('/api/incomes', { source: 'Freelance', amount: 5000, date: day(2) });
  const spends = [['Food', 450], ['Food', 320], ['Transport', 1200], ['Shopping', 2500], ['Bills', 3000], ['Entertainment', 600]];
  const ids = [];
  for (const [i, [c, a]] of spends.entries()) {
    const r = await P('/api/expenses', { category_id: cat(c), amount: a, merchant: MERCH[(u.k + i) % MERCH.length], date: day(i % 3), payment_method: 'UPI' });
    check(r.status === 201 || r.status === 200, `user ${u.k} add expense -> ${r.status}`);
  }
  const mine = (await G('/api/expenses', 'GET /api/expenses (after add)')).data;
  const fresh = (Array.isArray(mine) ? mine : mine?.expenses || []).filter((e) => e.description !== 'history' && e.description !== 'power');
  for (const e of fresh) ids.push(e.id);
  check(ids.length === 6, `user ${u.k}: expected 6 expenses, got ${ids.length}`);
  u.living = spends.reduce((s, x) => s + x[1], 0);
  // edit one, delete one
  const ed = fresh.find((e) => Number(e.amount) === 450);
  if (ed) { await call('PUT', `/api/expenses/${ed.id}`, T, { category_id: cat('Food'), amount: 500, merchant: 'Swiggy', date: day(0) }); u.living += 50; }
  const del = fresh.find((e) => Number(e.amount) === 600);
  if (del) { await call('DELETE', `/api/expenses/${del.id}`, T); u.living -= 600; }
  await G('/api/expenses');
  await G(`/api/expenses/suggest?merchant=Swiggy`, 'GET /api/expenses/suggest');
  await G(`/api/expenses/by-category/${cat('Food')}`);
  // budgets
  await P('/api/budgets/generate-ai', { monthly_limit: 40000 });
  const b = await G('/api/budgets');
  const bid = b.data?.budgets?.[0]?.id;
  check(!!bid, `user ${u.k}: no budgets after generate`);
  if (bid) await call('PUT', `/api/budgets/${bid}`, T, { amount: 9000 });
  await P('/api/budgets/friction-check', { item: 'Headphones', amount: 3000 });
  // goals
  const g = await P('/api/goals', { name: 'Emergency Fund', target: 100000, deadline: '2027-12-31', icon: '🛟' });
  const gid = g.data?.id ?? g.data?.goal?.id;
  if (gid) { await P(`/api/goals/${gid}/deposit`, { amount: 1500 }); await P(`/api/goals/${gid}/deposit`, { amount: 500 }); u.saved = 2000; u.gid = gid; }
  await G('/api/goals');
  // the read-heavy pages
  await G('/api/dashboard/summary'); await G('/api/dashboard/health'); await G('/api/dashboard/report');
  await G('/api/dashboard/monthly-comparison'); await G('/api/dna'); await G('/api/peer'); await G('/api/expenses/dna');
  await G('/api/ai/recurring');
  await call('PUT', '/api/auth/preferences', T, { telegram_alerts: u.k % 2 === 0 });
}));

// ---------- 3. AI endpoints (a sample: they are rate limited per IP, and no AI key is used here) ----------
await phase('AI endpoints, 100 users at once', () => pool(live.slice(0, 100), 100, async (u) => {
  await call('POST', '/api/ai/ask-your-money', u.token, { question: 'Where did I spend the most?' });
  await call('GET', '/api/ai/proactive-insights', u.token);
}));

// ---------- 4. peak: everyone opens the dashboard in the same second ----------
const PEAK = Math.min(+process.env.PEAK_CONC || live.length, live.length);
await phase(`Peak: ${live.length} users open the dashboard, ${PEAK} at the same moment`, () => pool(live, PEAK, (u) =>
  call('GET', '/api/dashboard/summary', u.token, undefined, 'PEAK GET /api/dashboard/summary')));

// ---------- 5. correctness after the storm ----------
await phase('Data checks: every user sees exactly their own numbers', () => pool(live, CONC, async (u) => {
  const s = (await call('GET', '/api/dashboard/summary', u.token, undefined, 'CHECK summary')).data || {};
  const inc = Number(s.totalIncome ?? s.income ?? s.total_income ?? NaN);
  if (!Number.isNaN(inc)) check(Math.abs(inc - (u.income + 5000)) < 0.01, `user ${u.k}: income ${inc} != ${u.income + 5000}`);
  const ex = (await call('GET', '/api/expenses', u.token, undefined, 'CHECK expenses')).data;
  const list = Array.isArray(ex) ? ex : ex?.expenses || [];
  const ym = new Date().toISOString().slice(0, 7);
  const living = list.filter((e) => String(e.date).slice(0, 7) === ym && e.description !== 'history' && e.description !== 'power' && !['Savings', 'Investments'].includes(e.category_name || e.category)).reduce((a, e) => a + Number(e.amount), 0);
  check(Math.abs(living - u.living) < 0.01, `user ${u.k}: living spend ${living} != ${u.living}`);
  check(list.every((e) => e.user_id === undefined || e.user_id === u.id), `user ${u.k} sees someone else's expense`);
}));

await phase('Privacy: 200 users try to read, edit and delete another user\'s data', () => pool(live.slice(0, 200), CONC, async (u, i) => {
  const other = live[(i + 1) % live.length];
  const theirs = (await call('GET', '/api/expenses', other.token, undefined, 'PRIV list')).data;
  const id = (Array.isArray(theirs) ? theirs : theirs?.expenses || [])[0]?.id;
  if (!id) return;
  const e = await call('PUT', `/api/expenses/${id}`, u.token, { category_id: 1, amount: 1, merchant: 'hack', date: day(0) }, 'PRIV PUT other expense');
  check(e.status === 404 || e.status === 403, `user ${u.k} edited another user's expense -> ${e.status}`);
  const d = await call('DELETE', `/api/expenses/${id}`, u.token, undefined, 'PRIV DELETE other expense');
  check(d.status === 404 || d.status === 403, `user ${u.k} deleted another user's expense -> ${d.status}`);
  if (other.gid) {
    const g = await call('POST', `/api/goals/${other.gid}/deposit`, u.token, { amount: 1 }, 'PRIV deposit other goal');
    check(g.status === 404 || g.status === 403, `user ${u.k} deposited into another user's goal -> ${g.status}`);
  }
}));

await phase('Race: 100 deposits of ₹10 into one goal at the same time', async () => {
  const u = live.find((x) => x.gid);
  await pool([...Array(100)], 100, () => call('POST', `/api/goals/${u.gid}/deposit`, u.token, { amount: 10 }, 'RACE deposit'));
  const goals = (await call('GET', '/api/goals', u.token, undefined, 'RACE read')).data;
  const gl = (Array.isArray(goals) ? goals : goals?.goals || []).find((x) => x.id === u.gid);
  const cur = Number(gl?.current_amount ?? gl?.current ?? NaN);
  check(Math.abs(cur - (u.saved + 1000)) < 0.01, `race: goal shows ${cur}, expected ${u.saved + 1000}`);
  console.log(`  goal after race: ₹${cur} (expected ₹${u.saved + 1000})`);
});

if (+process.env.POWER_USERS) await phase('Heavy accounts: every page for the power users', () => pool(live.slice(0, +process.env.POWER_USERS), 20, async (u) => {
  for (const p of ['/api/dashboard/summary', '/api/dashboard/health', '/api/dashboard/report', '/api/dashboard/monthly-comparison', '/api/dna', '/api/peer',
    '/api/expenses', '/api/expenses?limit=2000', '/api/expenses/dna', '/api/ai/recurring', '/api/budgets', '/api/goals']) {
    const r = await call('GET', p, u.token, undefined, 'HEAVY GET ' + p);
    check(r.status === 200, `heavy user ${u.k}: ${p} -> ${r.status}`);
  }
}));

// ---------- report ----------
console.log('\nENDPOINT                                   calls   p50 ms   p95 ms   p99 ms   max ms   status codes');
let total = 0, bad = 0;
for (const [k, s] of [...stats].sort()) {
  total += s.ms.length;
  // ask-your-money answers 503 on purpose here: no AI key is used in the stress test
  for (const [c, n] of Object.entries(s.codes)) if (c === 'NETERR' || (+c >= 500 && !(k.includes('ask-your-money') && c === '503'))) bad += n;
  console.log(k.padEnd(42).slice(0, 42), String(s.ms.length).padStart(6), ...[50, 95, 99, 100].map((p) => pct(s.ms, p).toFixed(0).padStart(8)), '  ', JSON.stringify(s.codes));
}
console.log(`\nTotal requests: ${total}   server errors (5xx) or network errors: ${bad}`);
console.log(`Check failures: ${fails.length}`);
fails.slice(0, 25).forEach((f) => console.log('  ✗', f));
process.exit(fails.length || bad ? 1 : 0);
