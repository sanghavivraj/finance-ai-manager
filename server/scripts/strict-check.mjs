// Strict behaviour check for Dashboard, Financial DNA and Peer Check against a RUNNING server.
// It registers throw-away users, feeds them realistic and nasty data, and checks the answers make sense.
//   BASE=http://localhost:5051 node scripts/strict-check.mjs
// Use a scratch/demo database only (never finance_manager): it creates users, incomes and expenses.
const BASE = process.env.BASE || 'http://localhost:5051';
let pass = 0; const fails = [];
const ok = (cond, name, extra = '') => { if (cond) pass++; else { fails.push(`${name} ${extra}`); console.log('  ✗', name, extra); } };

const call = async (method, path, token, body) => {
  const r = await fetch(BASE + '/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await r.json(); } catch { /* empty */ }
  return { status: r.status, data };
};
const bad = (v, path = '') => {
  if (v === undefined) return `${path}=undefined`;
  if (typeof v === 'number' && !Number.isFinite(v)) return `${path}=${v}`;
  if (typeof v === 'string' && /\b(NaN|undefined|Infinity|null)\b/.test(v)) return `${path}="${v.slice(0, 60)}"`;
  if (v && typeof v === 'object') for (const k of Object.keys(v)) { const b = bad(v[k], `${path}.${k}`); if (b) return b; }
  return null;
};
const iso = (daysAgo) => { const d = new Date(Date.now() - daysAgo * 864e5); return d.toISOString().split('T')[0]; };
let n = 0;
async function newUser(tag) {
  const email = `strict_${tag}_${Date.now()}_${n++}@example.test`;
  const r = await call('POST', '/auth/register', null, { name: `Strict ${tag}`, email, password: 'Strict#Pass123' });
  if (!r.data?.token) throw new Error('register failed ' + JSON.stringify(r.data));
  const token = r.data.token;
  const cats = (await call('GET', '/categories', token)).data;
  const cat = (name) => cats.find((c) => c.name === name)?.id;
  return {
    token, cat,
    income: (amount, daysAgo, extra = {}) => call('POST', '/incomes', token, { source: 'Salary', amount, date: iso(daysAgo), is_salary: false, ...extra }),
    spend: (name, amount, daysAgo, extra = {}) => call('POST', '/expenses', token, { category_id: cat(name), amount, date: iso(daysAgo), merchant: 'Test', payment_method: 'upi', ...extra }),
    get: (p) => call('GET', p, token),
  };
}
async function views(u, label) {
  const out = {};
  for (const [k, p] of [['dna', '/dna'], ['peer', '/peer'], ['summary', '/dashboard/summary'], ['health', '/dashboard/health']]) {
    const r = await u.get(p); out[k] = r.data;
    ok(r.status === 200, `${label}: GET ${p} is 200`, `got ${r.status}`);
    const b = bad(r.data); ok(!b, `${label}: ${p} has no NaN/undefined/null text`, b || '');
  }
  return out;
}

// ---------- A: brand-new user ----------
{
  const u = await newUser('empty'); const v = await views(u, 'A new user');
  ok(v.dna.hasData === false, 'A: DNA says there is no data yet');
  ok(v.peer.hasData === false, 'A: Peer Check says there is no data yet', JSON.stringify(Object.keys(v.peer)));
  ok(v.health.score === 0, 'A: health score is 0 with no data', `got ${v.health.score}`);
}
// ---------- B: income only ----------
{
  const u = await newUser('incomeonly'); await u.income(80000, 5); const v = await views(u, 'B income only');
  ok(v.dna.hasData === false, 'B: DNA needs expenses');
  ok(v.peer.hasData === false, 'B: Peer Check needs expenses');
}
// ---------- C: expenses but no income ----------
{
  const u = await newUser('noincome'); for (let i = 0; i < 5; i++) await u.spend('Food', 500, i + 1);
  const v = await views(u, 'C expenses, no income');
  ok(v.health.breakdown.discipline === 0, 'C: no income means no "spending discipline" points', `got ${v.health.breakdown.discipline}`);
  ok(v.dna.archetype.title !== 'The Fortress Saver', 'C: not called a Fortress Saver with no income', v.dna.archetype?.title);
  ok(v.dna.incomeKnown === false, 'C: DNA flags that income is unknown', String(v.dna.incomeKnown));
  ok(v.peer.incomeKnown === false || v.peer.hasData === false, 'C: Peer Check flags that income is unknown');
  ok(!(v.peer.insights || []).some((i) => i.type === 'success' && /Savings/i.test(i.title)), 'C: no "healthy savings" praise without income');
}
// ---------- D: a real saver (saves 40k of 100k every month) ----------
{
  const u = await newUser('saver');
  for (const d of [80, 50, 20]) { await u.income(100000, d); await u.spend('Savings', 40000, d - 1); await u.spend('Bills', 12000, d - 2); await u.spend('Food', 8000, d - 3); await u.spend('Transport', 3000, d - 4); }
  const v = await views(u, 'D saver');
  ok(v.dna.archetype.title !== 'The Over-Leveraged', 'D: saving money is not "over-leveraged"', v.dna.archetype?.title);
  ok(v.dna.metrics.savingsRate >= 60, 'D: DNA savings rate counts money put into Savings (expect ~77)', `got ${v.dna.metrics.savingsRate}`);
  const sv = v.peer.comparisons?.find((c) => /Savings/.test(c.category));
  ok(sv && sv.userPct >= 60 && sv.userPct <= 85, 'D: Peer savings % is not double counted (expect ~77)', `got ${sv?.userPct}`);
  ok(v.dna.metrics.impulseCount === 0, 'D: rent/bills/savings are not "impulse purchases"', `got ${v.dna.metrics.impulseCount}`);
}
// ---------- E: overspender ----------
{
  const u = await newUser('over');
  for (const d of [80, 50, 20]) { await u.income(50000, d); await u.spend('Shopping', 30000, d - 1); await u.spend('Food', 14000, d - 2); await u.spend('Entertainment', 11000, d - 3); }
  const v = await views(u, 'E overspender');
  ok(v.dna.archetype.title === 'The Over-Leveraged', 'E: spending more than income is flagged', v.dna.archetype?.title);
  const sv = v.peer.comparisons?.find((c) => /Savings/.test(c.category));
  ok(sv && sv.userPct === 0, 'E: savings % is 0 when spending exceeds income', `got ${sv?.userPct}`);
  ok(v.health.score <= 50, 'E: health score is low for an overspender', `got ${v.health.score}`);
}
// ---------- F: even daily spending (not a weekend splurger, steady) ----------
{
  const u = await newUser('even');
  for (const d of [80, 50, 20]) await u.income(60000, d);
  for (let d = 1; d <= 84; d++) await u.spend(d % 2 ? 'Food' : 'Transport', 300, d);
  const v = await views(u, 'F even spender');
  ok(v.dna.archetype.title !== 'The Weekend Splurger', 'F: even daily spending is not a weekend splurger', v.dna.archetype?.title);
  const cons = v.dna.radarScores.find((r) => r.subject === 'Consistency').score;
  ok(cons >= 85, 'F: perfectly even spending scores high on consistency', `got ${cons}`);
}
// ---------- G: weekend-heavy ----------
{
  const u = await newUser('weekend');
  for (const d of [80, 50, 20]) await u.income(20000, d);
  for (let d = 1; d <= 84; d++) { const day = new Date(Date.now() - d * 864e5).getUTCDay(); await u.spend('Entertainment', day === 0 || day === 6 ? 1200 : 150, d); }
  const v = await views(u, 'G weekend');
  ok(v.dna.archetype.title === 'The Weekend Splurger', 'G: heavy Saturday/Sunday spending is detected', v.dna.archetype?.title);
}
// ---------- H: nasty input ----------
{
  const u = await newUser('nasty');
  await u.income(1, 3); await u.income(99999999.99, 4);
  await u.spend('Food', 0.01, 1); await u.spend('Shopping', 99999999.99, 2, { merchant: '<script>alert(1)</script> ' + 'x'.repeat(300) });
  const v = await views(u, 'H nasty');
  ok(v.peer.alignmentScore === undefined || (v.peer.alignmentScore >= 0 && v.peer.alignmentScore <= 100), 'H: score stays within 0-100');
  for (const t of ['abc', '9999', '-1', '0', '1.5', '']) { const r = await u.get('/peer?tierId=' + t); ok(r.status === 200, `H: /peer?tierId=${t} does not crash`, `got ${r.status}`); }
}
// ---------- I: security ----------
{
  for (const p of ['/dna', '/peer', '/dashboard/summary', '/dashboard/health']) { const r = await call('GET', p); ok(r.status === 401, `I: ${p} needs login`, `got ${r.status}`); }
  const a = await newUser('iso_a'); const b = await newUser('iso_b'); await a.income(70000, 3); await a.spend('Food', 700, 2);
  const sb = (await b.get('/dashboard/summary')).data; ok(parseFloat(sb.income) === 0 && parseFloat(sb.totalSpent) === 0, "I: user B can't see user A's numbers");
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log(fails.map((f) => ' - ' + f).join('\n')); process.exit(1); }
