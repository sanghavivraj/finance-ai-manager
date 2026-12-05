// One load-generator process. The parent (run.mjs) sends {type:'target', vus, whaleVus} and {type:'stop'}.
// Every virtual user (VU) is one real account with its own token, doing a realistic, stateful mix of actions.
// No retries: every failure is counted. Every write the server acknowledged is written to a journal for the audit.
import fs from 'node:fs';

const { BASE, THINK_MS = '5000', WHALE_THINK_MS = '500', TIMEOUT_MS = '15000', JOURNAL } = process.env;
const users = JSON.parse(fs.readFileSync(process.env.USERS_FILE, 'utf8'));   // [{id, token, goalId}]
const whales = JSON.parse(fs.readFileSync(process.env.WHALES_FILE, 'utf8'));
const W = +process.env.WORKER_INDEX;

// ---------- stats (log buckets, sent to the parent every second) ----------
const NB = 220, bucket = (ms) => Math.min(NB - 1, Math.floor(Math.log10(ms + 1) * 40));
const fresh = () => ({ n: 0, ok: 0, c4: 0, c5: 0, to: 0, ne: 0, h: new Array(NB).fill(0) });
let stats = {}; let routes = {};
const statOf = (k) => (stats[k] ||= fresh());
function rec(cls, route, ms, outcome) {
  for (const s of [statOf(cls), (routes[route] ||= fresh())]) {
    s.n++; s.h[bucket(ms)]++;
    if (outcome === 'ok') s.ok++; else if (outcome === '4xx') s.c4++; else if (outcome === '5xx') s.c5++; else if (outcome === 'timeout') s.to++; else s.ne++;
  }
}
setInterval(() => { process.send({ type: 'stats', stats, routes }); stats = {}; routes = {}; }, 1000).unref();

// ---------- journal of acknowledged writes ----------
const journal = { exp: {}, inc: {}, dep: [], leaks: [], probes: 0 };   // exp[tag] = {user, amount, state, alt}
let seq = 0;
const RUN = process.env.RUN_ID || Date.now().toString(36);
const tag = (u) => `cx:${u.id}:${RUN}:${W}:${++seq}`;

async function call(cls, route, method, path, token, body) {
  const t = performance.now(); let status = 0, data = null, outcome;
  try {
    const r = await fetch(BASE + path, { method, signal: AbortSignal.timeout(+TIMEOUT_MS),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    status = r.status; const txt = await r.text();
    try { data = JSON.parse(txt); } catch { data = null; }
    outcome = status < 400 ? 'ok' : status < 500 ? '4xx' : '5xx';
  } catch (e) { outcome = e.name === 'TimeoutError' ? 'timeout' : 'neterr'; }
  rec(cls, route, performance.now() - t, outcome);
  return { status, data, outcome };
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const today = () => new Date().toISOString().slice(0, 10);
const seen = [];   // [id, ownerUserId] of expenses seen in list responses, for cross-tenant probes

// ---------- actions ----------
const R = (route, path) => (u) => call('read', route, 'GET', typeof path === 'function' ? path(u) : path, u.token);
const listMine = async (u) => {
  const r = await call('read', 'GET expenses?limit=100', 'GET', '/api/expenses?limit=100', u.token);
  const list = Array.isArray(r.data) ? r.data : r.data?.expenses || [];
  for (const e of list) {
    if (typeof e.description === 'string' && e.description.startsWith('cx:')) u.ids.set(e.description, e.id);
    if (seen.length < 5000) seen.push([e.id, u.id]); else seen[Math.floor(Math.random() * 5000)] = [e.id, u.id];
  }
};
async function addExpense(u) {
  const t = tag(u), amount = Math.round((50 + Math.random() * 2000) * 100) / 100;
  journal.exp[t] = { user: u.id, amount, state: 'pending' };
  const r = await call('write', 'POST expenses', 'POST', '/api/expenses', u.token, { category_id: 1 + Math.floor(Math.random() * 5), amount, merchant: pick(['Swiggy', 'Uber', 'Amazon', 'DMart', 'Zara']), description: t, date: today(), payment_method: 'UPI' });
  journal.exp[t].state = r.outcome === 'ok' ? 'live' : r.outcome === '4xx' ? 'rejected' : 'unknown';
}
async function editExpense(u) {
  const mine = [...u.ids].filter(([t]) => journal.exp[t]?.state === 'live'); if (!mine.length) return listMine(u);
  const [t, id] = pick(mine), amount = Math.round((50 + Math.random() * 2000) * 100) / 100;
  const r = await call('write', 'PUT expenses/:id', 'PUT', `/api/expenses/${id}`, u.token, { category_id: 2, amount, merchant: 'Edited', description: t, date: today() });
  if (r.outcome === 'ok') journal.exp[t].amount = amount;
  else if (r.outcome !== '4xx') { journal.exp[t].alt = amount; journal.exp[t].state = 'live?edit'; }
}
async function deleteExpense(u) {
  const mine = [...u.ids].filter(([t]) => journal.exp[t]?.state === 'live'); if (!mine.length) return listMine(u);
  const [t, id] = pick(mine);
  const r = await call('write', 'DELETE expenses/:id', 'DELETE', `/api/expenses/${id}`, u.token);
  if (r.outcome === 'ok') { journal.exp[t].state = 'deleted'; u.ids.delete(t); } else if (r.outcome !== '4xx') journal.exp[t].state = 'unknown-delete';
}
async function addIncome(u) {
  const t = `ci${u.id}-${RUN}-${W}-${++seq}`.slice(0, 50), amount = 1000 + Math.floor(Math.random() * 9000);
  const r = await call('write', 'POST incomes', 'POST', '/api/incomes', u.token, { source: t, amount, date: today() });
  journal.inc[t] = { user: u.id, amount, state: r.outcome === 'ok' ? 'live' : r.outcome === '4xx' ? 'rejected' : 'unknown' };
}
async function deposit(u) {
  const amount = 10 + Math.floor(Math.random() * 500);
  const r = await call('write', 'POST goals/:id/deposit', 'POST', `/api/goals/${u.goalId}/deposit`, u.token, { amount });
  journal.dep.push([u.goalId, amount, r.outcome === 'ok' ? 'ok' : r.outcome === '4xx' ? 'rejected' : 'unknown']);
}
async function budgetUpdate(u) {
  if (!u.budgetId) { const b = await call('read', 'GET budgets', 'GET', '/api/budgets', u.token); u.budgetId = b.data?.budgets?.[0]?.id; if (!u.budgetId) return; }
  await call('write', 'PUT budgets/:id', 'PUT', `/api/budgets/${u.budgetId}`, u.token, { amount: 5000 + Math.floor(Math.random() * 5000) });
}
async function probe(u) {   // try to change someone else's expense: must be refused
  const other = seen.filter(([, owner]) => owner !== u.id); if (!other.length) return;
  const [id] = pick(other); journal.probes++;
  const a = await call('probe', 'PUT other user expense', 'PUT', `/api/expenses/${id}`, u.token, { category_id: 1, amount: 1, merchant: 'leak', description: 'leak', date: today() });
  const d = await call('probe', 'DELETE other user expense', 'DELETE', `/api/expenses/${id}`, u.token);
  if (a.outcome === 'ok' || d.outcome === 'ok') journal.leaks.push({ attacker: u.id, id, put: a.status, del: d.status });
}
const ai = (route, method, path, body) => (u) => call('ai', route, method, path, u.token, body);

const NORMAL = [
  [16, R('GET dashboard/summary', '/api/dashboard/summary')], [4, R('GET dashboard/health', '/api/dashboard/health')],
  [4, R('GET dashboard/report', '/api/dashboard/report')], [3, R('GET dashboard/monthly-comparison', '/api/dashboard/monthly-comparison')],
  [3, R('GET dna', '/api/dna')], [2, R('GET peer', '/api/peer')], [4, R('GET budgets', '/api/budgets')], [4, R('GET goals', '/api/goals')],
  [8, listMine], [2, R('GET expenses page 2', '/api/expenses?limit=50&offset=50')], [3, R('GET expenses/by-category', () => `/api/expenses/by-category/${1 + Math.floor(Math.random() * 5)}`)],
  [2, R('GET expenses/suggest', '/api/expenses/suggest?merchant=Swiggy')], [2, R('GET expenses/dna', '/api/expenses/dna')], [2, R('GET ai/recurring', '/api/ai/recurring')],
  [3, R('GET auth/me', '/api/auth/me')], [2, R('GET categories', '/api/categories')],
  [14, addExpense], [4, editExpense], [3, deleteExpense], [2, addIncome], [4, deposit], [2, budgetUpdate],
  [1, ai('AI proactive-insights', 'GET', '/api/ai/proactive-insights')], [1, ai('AI ask-your-money', 'POST', '/api/ai/ask-your-money', { question: 'Where did I spend the most this month?' })],
  [0.5, ai('AI what-changed', 'GET', '/api/ai/what-changed')], [0.5, ai('AI goal-intelligence', 'GET', '/api/ai/goal-intelligence')],
  [1, probe],
];
const WHALE = [
  [15, R('WHALE dashboard/summary', '/api/dashboard/summary')], [10, R('WHALE dashboard/report', () => `/api/dashboard/report?month=${1 + Math.floor(Math.random() * 12)}&year=${2024 + Math.floor(Math.random() * 3)}`)],
  [5, R('WHALE monthly-comparison', '/api/dashboard/monthly-comparison')], [10, R('WHALE dna', '/api/dna')], [10, R('WHALE expenses/dna', '/api/expenses/dna')],
  [10, R('WHALE expenses deep page', () => `/api/expenses?limit=200&offset=${Math.floor(Math.random() * 2000)}`)], [10, R('WHALE by-category', () => `/api/expenses/by-category/${1 + Math.floor(Math.random() * 7)}`)],
  [2, R('WHALE peer', '/api/peer')], [10, addExpense], [10, deposit], [5, editExpense], [3, deleteExpense], [3, listMine],
];
const total = (mix) => mix.reduce((s, [w]) => s + w, 0);
const choose = (mix) => { let r = Math.random() * total(mix); for (const [w, f] of mix) { if ((r -= w) <= 0) return f; } return mix[0][1]; };
const think = (mean) => new Promise((res) => setTimeout(res, -Math.log(1 - Math.random()) * mean));

// ---------- VU pool ----------
const active = { normal: [], whale: [] };
let running = true;
function startVU(kind, u) {
  const vu = { ...u, ids: new Map(), alive: true };
  (async () => {
    await think(kind === 'whale' ? +WHALE_THINK_MS : +THINK_MS);   // spread the start
    while (vu.alive && running) {
      await choose(kind === 'whale' ? WHALE : NORMAL)(vu);
      await think(kind === 'whale' ? +WHALE_THINK_MS : +THINK_MS);
    }
  })();
  return vu;
}
function setTarget(kind, n, pool) {
  const list = active[kind];
  while (list.length < n) list.push(startVU(kind, pool[list.length % pool.length]));
  while (list.length > n) list.pop().alive = false;
}
process.on('message', (m) => {
  if (m.type === 'target') { setTarget('normal', Math.min(m.vus, users.length), users); setTarget('whale', m.whaleVus || 0, whales); }
  if (m.type === 'stop') {
    running = false; setTarget('normal', 0, users); setTarget('whale', 0, whales);
    setTimeout(() => { fs.writeFileSync(JOURNAL, JSON.stringify(journal)); process.send({ type: 'stopped' }); }, +TIMEOUT_MS + 2000);
  }
});
process.send({ type: 'ready', users: users.length });
