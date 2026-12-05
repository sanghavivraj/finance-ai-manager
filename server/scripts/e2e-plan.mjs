// End-to-end: money leaks, tax helper, what-if forecast and Autopilot rules (incl. creating a rule from the chat).
// API on a SCRATCH database with the AI stand-in; DB_NAME is used only to back-date one refund for the "late" check.
//   BASE=http://localhost:5051 DB_NAME=finance_test_ai node scripts/e2e-plan.mjs
import pg from 'pg';
const BASE = process.env.BASE || 'http://localhost:5051';
let pass = 0; const fails = [];
const ok = (c, name, extra = '') => { if (c) pass++; else { fails.push(name); console.log('  ✗', name, extra); } };
const call = async (method, path, token, body) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let data; try { data = JSON.parse(t); } catch { data = t; } return { status: r.status, data };
};
const iso = (d) => d.toISOString().slice(0, 10);
const now = new Date();
const monthsAgo = (k, day = 10) => iso(new Date(now.getFullYear(), now.getMonth() - k, day, 12));
const daysAgo = (k) => iso(new Date(Date.now() - k * 864e5));
async function user(tag) {
  const r = await call('POST', '/api/auth/register', null, { name: 'Plan ' + tag, email: `plan_${tag}_${Date.now()}@example.test`, password: 'Plan#Pass1234' });
  const T = r.data.token, cats = (await call('GET', '/api/categories', T)).data;
  return { T, cat: (n) => cats.find((c) => c.name === n).id };
}
const u = await user('a'), v = await user('b');
const E = (body) => call('POST', '/api/expenses', u.T, body);

console.log('\nMONEY LEAKS');
for (const [k, amt] of [[3, 499], [2, 499], [1, 499], [0, 649]]) await E({ category_id: u.cat('Entertainment'), amount: amt, merchant: 'Netflix', date: monthsAgo(k, 3) });
await E({ category_id: u.cat('Transport'), amount: 350, merchant: 'Uber', date: daysAgo(1) });
await E({ category_id: u.cat('Transport'), amount: 350, merchant: 'Uber', date: daysAgo(0) });
await E({ category_id: u.cat('Shopping'), amount: 1299, merchant: 'Amazon', date: daysAgo(12) });
const amazon = (await call('GET', '/api/expenses', u.T)).data.find((e) => e.merchant === 'Amazon');
ok((await call('POST', `/api/expenses/${amazon.id}/refund-expected`, u.T, { expected: true })).status === 200, 'mark "refund expected"');
ok((await call('POST', `/api/expenses/${amazon.id}/refund-expected`, v.T, { expected: true })).status === 404, "cannot mark another user's expense");
let L = (await call('GET', '/api/ai/leaks', u.T)).data;
const netflix = L.priceIncreases?.find((p) => p.merchant === 'Netflix');
ok(netflix && netflix.from === 499 && netflix.to === 649 && netflix.extraPerYear === 1800, 'Netflix went up ₹499 → ₹649 (₹1,800 a year)', JSON.stringify(L.priceIncreases));
ok(L.doubleCharges?.length === 1 && L.doubleCharges[0].merchant === 'Uber' && L.doubleCharges[0].amount === 350, 'Uber ₹350 charged twice', JSON.stringify(L.doubleCharges));
ok(L.missingRefunds?.length === 1 && L.missingRefunds[0].late === false, 'refund is waiting, not late yet');
const db = new pg.Client({ database: process.env.DB_NAME, host: 'localhost', user: process.env.DB_USER || 'postgres', password: process.env.DB_PASS || 'postgres' });
await db.connect(); await db.query(`UPDATE expenses SET refund_expected_at = NOW() - INTERVAL '10 days' WHERE id=$1`, [amazon.id]); await db.end();
L = (await call('GET', '/api/ai/leaks', u.T)).data;
ok(L.missingRefunds[0].late === true && L.missingRefunds[0].waitingDays === 10 && L.totals.lateRefunds === 1299, 'after 10 days the refund is late (₹1,299)');
await call('POST', '/api/incomes', u.T, { source: 'Amazon refund', amount: 1299, date: daysAgo(0) });
L = (await call('GET', '/api/ai/leaks', u.T)).data;
ok(L.missingRefunds.length === 0 && L.arrivedRefunds[0]?.merchant === 'Amazon', 'when the refund arrives it leaves the list');
ok((await call('POST', '/api/ai/leaks/dismiss', u.T, { key: L.doubleCharges[0].key })).status === 200 && (await call('GET', '/api/ai/leaks', u.T)).data.doubleCharges.length === 0, 'dismissed alert stays hidden');
ok((await call('POST', '/api/ai/leaks/dismiss', u.T, { key: "x'; DROP TABLE users;--" })).status === 400, 'bad dismiss key refused');
ok((await call('GET', '/api/ai/leaks', v.T)).data.count === 0, "another user does not see these leaks");

console.log('\nTAX HELPER');
await E({ category_id: u.cat('Investments'), amount: 50000, merchant: 'PPF deposit', date: daysAgo(20) });
await E({ category_id: u.cat('Bills'), amount: 25000, merchant: 'LIC premium', date: daysAgo(30) });
await E({ category_id: u.cat('Bills'), amount: 18000, merchant: 'Star Health', date: daysAgo(40) });
await E({ category_id: u.cat('Bills'), amount: 15000, merchant: 'House rent', date: daysAgo(5) });
ok((await call('POST', '/api/tax/items', u.T, { section: '80C', label: 'EPF from salary', amount: 30000 })).status === 201, 'add a manual item (EPF)');
ok((await call('POST', '/api/tax/items', u.T, { section: '80Z', label: 'x', amount: 1 })).status === 400, 'unknown section refused');
let tax = (await call('GET', '/api/tax', u.T)).data;
const sec = (k) => tax.sections.find((s) => s.section === k);
ok(sec('80C').used === 105000 && sec('80C').remaining === 45000 && sec('80C').newSection === '123', '80C: ₹1,05,000 used, ₹45,000 left (new Section 123)', JSON.stringify(sec('80C')));
ok(sec('80D').used === 18000 && sec('80D').remaining === 7000, '80D: ₹18,000 of ₹25,000');
ok(sec('RENT').used === 15000, 'rent tracked');
ok(tax.deductibleUnderOldRegime === 123000 && /OLD tax regime/.test(tax.note), 'deductible ₹1,23,000, and says old regime only');
ok((await call('GET', '/api/tax?parents=senior', u.T)).data.sections.find((s) => s.section === '80D').limit === 75000, 'with senior-citizen parents the 80D limit is ₹75,000');
const lic = sec('80C').items.find((i) => /LIC/.test(i.label));
ok((await call('POST', `/api/tax/exclude/${lic.expenseId}`, u.T)).status === 200 && (await call('GET', '/api/tax', u.T)).data.sections.find((s) => s.section === '80C').used === 80000, 'excluding LIC drops 80C to ₹80,000');
ok((await call('POST', `/api/tax/exclude/${lic.expenseId}`, v.T)).status === 404, "cannot exclude another user's expense");

console.log('\nWHAT-IF FORECAST');
for (const k of [3, 2, 1]) { await call('POST', '/api/incomes', u.T, { source: 'Salary', amount: 60000, date: monthsAgo(k) }); await E({ category_id: u.cat('Food'), amount: 45000, merchant: 'Monthly spend', date: monthsAgo(k, 15) }); }
await call('POST', '/api/goals', u.T, { name: 'Goa trip', target: 30000, deadline: iso(new Date(now.getFullYear() + 1, 11, 31)) });
const pm = new Date(now.getFullYear(), now.getMonth() + 3, 1), pmKey = `${pm.getFullYear()}-${String(pm.getMonth() + 1).padStart(2, '0')}`;
const fc = await call('GET', `/api/ai/forecast?monthly=5000&goal=goa&purchase=40000&purchaseMonth=${pmKey}`, u.T);
ok(fc.status === 200 && fc.data.series.length === 12, '12-month forecast', JSON.stringify(fc.data).slice(0, 200));
ok(fc.data.goal?.name === 'Goa trip' && fc.data.reachWithPlan, `reaches Goa trip with ₹5,000 a month: ${fc.data.reachWithPlan}`);
ok(fc.data.purchase?.inRange && typeof fc.data.purchase.affordable === 'boolean', `₹40,000 purchase in ${pmKey}: affordable=${fc.data.purchase?.affordable}`);
ok(/a month/.test(fc.data.explanation), 'plain explanation');
ok((await call('GET', '/api/ai/forecast?purchase=40000&purchaseMonth=2027-13', u.T)).status === 400, 'bad month refused');
ok((await call('GET', '/api/ai/forecast?monthly=-5', u.T)).status === 400, 'negative amount refused');
const chat = await call('POST', '/api/ai/ask-your-money', u.T, { question: 'What if I save 5000 a month for Goa?' });
ok(chat.data.toolsUsed?.[0]?.name === 'forecast_plan' && chat.data.chart?.series?.length === 12, 'chat uses the forecast and returns a chart', JSON.stringify(chat.data).slice(0, 200));

console.log('\nAUTOPILOT');
const goal = (await call('GET', '/api/goals', u.T)).data.find((g) => g.name === 'Goa trip');
ok((await call('POST', '/api/autopilot/rules', u.T, { type: 'salary_save', params: { percent: 80, goalId: goal.id } })).status === 400, 'more than 50% refused');
ok((await call('POST', '/api/autopilot/rules', v.T, { type: 'salary_save', params: { percent: 10, goalId: goal.id } })).status === 400, "cannot point a rule at another user's goal");
const rule = await call('POST', '/api/autopilot/rules', u.T, { type: 'salary_save', params: { percent: 10, goalId: goal.id } });
ok(rule.status === 201 && /10% into "Goa trip"/.test(rule.data.summary), 'rule created: 10% of every salary into Goa trip');
const saved = async () => Number((await call('GET', '/api/goals', u.T)).data.find((g) => g.name === 'Goa trip').current_amount);
const g0 = await saved();
await call('POST', '/api/incomes', u.T, { source: 'Salary', amount: 60000, date: daysAgo(0), is_salary: true });
ok(await saved() === g0 + 6000, 'salary arrives → ₹6,000 moved to Goa trip');
await call('POST', '/api/incomes', u.T, { source: 'Freelance', amount: 9000, date: daysAgo(0) });
ok(await saved() === g0 + 6000, 'non-salary income: no transfer');
ok((await call('PATCH', `/api/autopilot/rules/${rule.data.id}`, v.T, { enabled: false })).status === 404, "another user cannot pause my rule");
ok((await call('PATCH', `/api/autopilot/rules/${rule.data.id}`, u.T, { enabled: false })).status === 200, 'pause the rule');
await call('POST', '/api/incomes', u.T, { source: 'Salary', amount: 60000, date: daysAgo(0), is_salary: true });
ok(await saved() === g0 + 6000, 'paused rule does nothing');
const act = (await call('GET', '/api/autopilot/activity', u.T)).data;
ok(act.length === 1 && /moved ₹6,000/.test(act[0].message), 'activity shows exactly one transfer');
await call('POST', '/api/budgets/generate-ai', u.T, { monthly_limit: 40000 });
const food = (await call('GET', '/api/budgets', u.T)).data.budgets.find((b) => b.category_name === 'Food');
await call('PUT', `/api/budgets/${food.id}`, u.T, { amount: 10000 });
const br = await call('POST', '/api/autopilot/rules', u.T, { type: 'budget_alert', params: { percent: 80, categoryId: u.cat('Food') } });
ok(br.status === 201, 'budget alert rule created');
const foodSpent = Number((await call('GET', '/api/dashboard/summary', u.T)).data.spending?.find((s) => s.category_name === 'Food')?.spent || 0);
await E({ category_id: u.cat('Food'), amount: Math.max(1, 8100 - foodSpent), merchant: 'Groceries', date: daysAgo(0) });
await E({ category_id: u.cat('Food'), amount: 100, merchant: 'Snacks', date: daysAgo(0) });
const warn = (await call('GET', '/api/autopilot/activity', u.T)).data.filter((a) => /Food/.test(a.rule));
ok(warn.length === 1 && /a day/.test(warn[0].message), 'Food passed 80%: warned once with a daily limit (not twice)', JSON.stringify(warn));
const mine = (await call('GET', '/api/autopilot/rules', u.T)).data;
ok(mine.length === 2 && mine[0].enabled === false, 'rules list shows both, the first paused');
ok((await call('DELETE', `/api/autopilot/rules/${br.data.id}`, u.T)).status === 200 && (await call('GET', '/api/autopilot/rules', u.T)).data.length === 1, 'delete a rule');
const ask = await call('POST', '/api/ai/ask-your-money', u.T, { question: 'Set up autopilot: put 10% of my salary into Goa trip' });
ok(ask.data.proposal?.type === 'create_rule' && /Autopilot/.test(ask.data.proposal.summary), 'the assistant proposes an Autopilot rule', JSON.stringify(ask.data.proposal));
ok((await call('GET', '/api/autopilot/rules', u.T)).data.length === 1, 'nothing created before Confirm');
ok((await call('POST', '/api/ai/actions/confirm', u.T, { proposal: ask.data.proposal.token })).status === 200 && (await call('GET', '/api/autopilot/rules', u.T)).data.length === 2, 'after Confirm the rule exists');

console.log('\nBRIEFING');
const b = (await call('GET', '/api/ai/briefing', u.T)).data;
ok(b.highlights?.some((h) => /Netflix went up/.test(h.text)), 'the weekly briefing mentions the Netflix price rise', JSON.stringify(b.highlights));

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
