// Creates one realistic account (6 months of Indian money life) through the API, in a COPY of the database.
//   BASE=http://localhost:5051 node scripts/real-eval/seed-real-life.mjs  -> prints the login token to stdout (JSON)
const BASE = process.env.BASE || 'http://localhost:5051';
const call = async (method, path, token, body) => {
  const r = await fetch(BASE + '/api' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
  if (r.status >= 400) throw new Error(`${method} ${path} -> ${r.status} ${t}`);
  return d;
};
const email = `realistic_${Date.now()}@example.test`;
const { token: T } = await call('POST', '/auth/register', null, { name: 'Riya Sharma', email, password: 'Realistic#Pass123' });
const cats = await call('GET', '/categories', T); const cat = (n) => cats.find((c) => c.name === n).id;
const E = (c, amount, merchant, date) => call('POST', '/expenses', T, { category_id: cat(c), amount, merchant, date, payment_method: 'UPI' });
const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
for (const [k, m] of months.entries()) {
  await call('POST', '/incomes', T, { source: 'Salary - Infosys', amount: 85000, date: `${m}-01`, is_salary: true });
  await E('Bills', 22000, 'Landlord Rent', `${m}-03`);
  await E('Investments', 5000, 'PPF deposit', `${m}-05`);
  await E('Entertainment', m === '2026-11' ? 649 : 499, 'Netflix', `${m}-07`);
  await E('Investments', 2500, 'Axis ELSS SIP', `${m}-10`);
  await E('Entertainment', 119, 'Spotify', `${m}-12`);
  await E('Bills', 1500 + k * 50, 'BESCOM Electricity', `${m}-15`);
  await E('Bills', 599, 'Airtel Postpaid', `${m}-18`);
  for (const [d, a] of [[6, 420], [13, 385], [20, 510], [27, 290]]) await E('Food', a + k * 5, 'Swiggy', `${m}-${String(d).padStart(2, '0')}`);
  for (const [d, a] of [[9, 1850], [23, 2100]]) await E('Food', a, 'BigBasket', `${m}-${String(d).padStart(2, '0')}`);
  for (const [d, a] of [[4, 230], [11, 315], [19, 280], [26, 347]]) await E('Transport', a, 'Uber', `${m}-${String(d).padStart(2, '0')}`);
}
await E('Shopping', 3499, 'Zara', '2026-07-16');
await E('Entertainment', 640, 'PVR Cinemas', '2026-08-22');
await E('Shopping', 1599, 'Amazon', '2026-09-17');
await E('Shopping', 2299, 'Myntra', '2026-11-08');
await call('POST', '/incomes', T, { source: 'Freelance project', amount: 12000, date: '2026-10-14' });
await E('Bills', 24000, 'LIC premium', '2026-08-20');
await E('Bills', 18500, 'Star Health Insurance', '2026-09-12');
await E('Transport', 347, 'Uber', '2026-11-27');                       // the same Uber charge again, the next day
await E('Shopping', 2999, 'Amazon', '2026-11-23');                     // a refund is expected for this order
// this month so far
await call('POST', '/incomes', T, { source: 'Salary - Infosys', amount: 85000, date: '2026-12-01', is_salary: true });
await E('Bills', 22000, 'Landlord Rent', '2026-12-03');
await E('Food', 450, 'Swiggy', '2026-12-02');
await E('Transport', 260, 'Uber', '2026-12-04');
await E('Food', 1900, 'BigBasket', '2026-12-05');
const goal = await call('POST', '/goals', T, { name: 'Goa trip', target: 60000, deadline: '2027-06-30' });
const gid = goal.id ?? goal.goal?.id ?? (await call('GET', '/goals', T)).find((g) => g.name === 'Goa trip').id;
for (let i = 0; i < 3; i++) await call('POST', `/goals/${gid}/deposit`, T, { amount: 5000 });
await call('POST', '/budgets/generate-ai', T, { monthly_limit: 50000 });
const food = (await call('GET', '/budgets', T)).budgets.find((b) => b.category_name === 'Food');
await call('PUT', `/budgets/${food.id}`, T, { amount: 12000 });
const amazon = (await call('GET', '/expenses?limit=2000', T)).find((e) => e.merchant === 'Amazon' && Number(e.amount) === 2999);
await call('POST', `/expenses/${amazon.id}/refund-expected`, T, { expected: true });
console.log(JSON.stringify({ token: T, email, goalId: gid, amazonId: amazon.id }));
