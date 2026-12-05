// End-to-end: tool-using AI assistant, weekly briefing with Approve, and a bank SMS pasted into the chat.
// Needs the API started with GEMINI_API_KEY=mock GEMINI_BASE_URL=http://localhost:5099 and scripts/chaos/mock-gemini.mjs running.
//   BASE=http://localhost:5051 node scripts/e2e-ai-agent.mjs
const BASE = process.env.BASE || 'http://localhost:5051';
let pass = 0; const fails = [];
const ok = (c, name, extra = '') => { if (c) pass++; else { fails.push(name); console.log('  ✗', name, extra); } };
const call = async (method, path, token, body) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let data; try { data = JSON.parse(t); } catch { data = t; } return { status: r.status, data };
};
const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (k) => { const d = new Date(); d.setDate(d.getDate() - k); return d; };
const reg = await call('POST', '/api/auth/register', null, { name: 'Agent User', email: `agent_${Date.now()}@example.test`, password: 'Agent#Pass123' });
const T = reg.data.token; const cats = (await call('GET', '/api/categories', T)).data; const cat = (n) => cats.find((c) => c.name === n).id;

await call('POST', '/api/incomes', T, { source: 'Salary', amount: 60000, date: iso(daysAgo(0)) });
let weekendTotal = 0, allTotal = 0;
for (let k = 0; k < 14; k++) {
  const d = daysAgo(k), amt = 200 + k * 10, weekend = [0, 6].includes(new Date(`${iso(d)}T12:00:00Z`).getUTCDay());   // the weekday of the date that is actually saved
  await call('POST', '/api/expenses', T, { category_id: cat('Food'), amount: amt, merchant: 'Swiggy', date: iso(d) });
  allTotal += amt; if (weekend) weekendTotal += amt;
}
await call('POST', '/api/goals', T, { name: 'Goa trip', target: 30000, deadline: iso(new Date(Date.now() + 200 * 864e5)) });

console.log('\nTOOL-USING ASSISTANT');
const q1 = await call('POST', '/api/ai/ask-your-money', T, { question: 'How much did I spend on Swiggy on weekends?' });
ok(q1.status === 200, 'answers', JSON.stringify(q1.data).slice(0, 200));
ok(q1.data.toolsUsed?.[0]?.name === 'search_transactions' && /weekend/.test(q1.data.toolsUsed[0].label), 'looked up Swiggy on weekends with a tool', JSON.stringify(q1.data.toolsUsed));
ok(q1.data.answer?.includes('₹' + weekendTotal.toLocaleString('en-IN')), `answer has the real weekend total ₹${weekendTotal}`, q1.data.answer);
ok(q1.data.verified === true && q1.data.sources?.[0]?.value === weekendTotal, 'figure verified against the tool result');
const q2 = await call('POST', '/api/ai/ask-your-money', T, { question: 'Can I afford a 40000 phone?' });
ok(q2.data.toolsUsed?.[0]?.name === 'can_afford' && q2.data.verified === true, 'affordability uses the can_afford tool', JSON.stringify(q2.data).slice(0, 200));
const q3 = await call('POST', '/api/ai/ask-your-money', T, { question: 'hello' });
ok(q3.status === 200 && (q3.data.toolsUsed || []).length === 0, 'simple question: no tool needed');

console.log('\nBANK SMS IN THE CHAT');
const sms = `Rs.${200}.00 debited from A/c XX1234 on ${iso(daysAgo(0)).split('-').reverse().join('-')} to VPA swiggy@ybl (UPI Ref No 412345678901).`;
const q4 = await call('POST', '/api/ai/ask-your-money', T, { question: sms });
ok(q4.status === 200 && q4.data.importReview?.counts?.rows === 1, 'a pasted bank SMS becomes an import review', JSON.stringify(q4.data).slice(0, 200));
ok(q4.data.importReview?.counts?.matched === 1 && /already in FinanceAI/.test(q4.data.answer), 'it is already saved (₹200 Swiggy today), so nothing is missing');

console.log('\nWEEKLY BRIEFING');
const b = await call('GET', '/api/ai/briefing', T);
ok(b.status === 200 && Array.isArray(b.data.highlights) && b.data.highlights.length >= 2, 'briefing has highlights', JSON.stringify(b.data).slice(0, 200));
ok(b.data.highlights.some((h) => h.text.includes('this week')), 'mentions this week');
ok(typeof b.data.summary === 'string' && b.data.summary.length > 10, 'has a summary');
const s = b.data.suggestions?.find((x) => x.type === 'deposit_goal');
ok(s && /Goa trip/.test(s.summary) && s.token, 'suggests saving into the Goa goal', JSON.stringify(b.data.suggestions));
if (s) {
  const before = (await call('GET', '/api/goals', T)).data.find((g) => g.name === 'Goa trip');
  const ap = await call('POST', '/api/ai/actions/confirm', T, { proposal: s.token });
  ok(ap.status === 200, 'approve applies it', JSON.stringify(ap.data));
  const after = (await call('GET', '/api/goals', T)).data.find((g) => g.name === 'Goa trip');
  const amount = Number(s.summary.match(/₹([\d,]+)/)[1].replace(/,/g, ''));
  ok(Number(after.current_amount) - Number(before.current_amount) === amount, `goal went up by exactly the suggested ₹${amount}`);
  ok((await call('POST', '/api/ai/actions/confirm', T, { proposal: s.token })).status === 409, 'approving twice is refused');
}
ok((await call('GET', '/api/ai/briefing', null)).status === 401, 'briefing needs login');

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
