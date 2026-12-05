// Financial integrity audit after a load test. Compares every write the server acknowledged with the database.
//   DB_NAME=finance_chaos JOURNALS=/path/run1,/path/run2 BASE=http://localhost:5051 JWT_SECRET=... node scripts/chaos/audit.mjs
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import jwt from 'jsonwebtoken';

const DB = process.env.DB_NAME;
if (!DB || DB === 'finance_manager') { console.error('Refusing: scratch DB only'); process.exit(2); }
const db = new pg.Client({ database: DB, host: process.env.DB_HOST || 'localhost', user: process.env.DB_USER || 'postgres', password: process.env.DB_PASS || 'postgres' });
await db.connect();

// Journals from different runs are kept apart: before the RUN_ID fix the same tag could be created in two runs.
const exp = {}, inc = {}, dep = []; const leaks = []; let probes = 0;
const expMulti = {}, incMulti = {};   // tag -> [entries from different runs]
for (const dir of process.env.JOURNALS.split(',')) for (const f of fs.readdirSync(dir).filter((x) => /^journal-\d+\.json$/.test(x))) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const [t, e] of Object.entries(j.exp)) (expMulti[t] ||= []).push(e);
  for (const [t, e] of Object.entries(j.inc)) (incMulti[t] ||= []).push(e);
  dep.push(...j.dep); leaks.push(...j.leaks); probes += j.probes;
}
let reusedTags = 0;
for (const [t, list] of Object.entries(expMulti)) { if (list.length === 1) exp[t] = list[0]; else reusedTags++; }
for (const [t, list] of Object.entries(incMulti)) if (list.length === 1) inc[t] = list[0];
const problems = []; const bad = (kind, detail) => problems.push({ kind, detail });
const count = (o, k) => (o[k] = (o[k] || 0) + 1);
const states = {}; const depStates = {};

// ---------- 1. expenses: every acknowledged write exactly once, correct owner and amount ----------
const rows = (await db.query(`SELECT description, user_id, amount::float8 AS amount FROM expenses WHERE description LIKE 'cx:%'`)).rows;
const inDb = new Map(); for (const r of rows) { if (!inDb.has(r.description)) inDb.set(r.description, []); inDb.get(r.description).push(r); }
for (const [t, list] of inDb) { if (list.length > 1 && !(expMulti[t]?.length > 1)) bad('duplicate expense', `${t} x${list.length}`); if (!expMulti[t]) bad('expense with no journal entry', t); }
// Tags reused across runs: the row count must lie between the runs that confirmed it and the runs that may have written it,
// and every row must belong to the right user with an amount one of those runs wrote.
const isLive = (e) => e.state === 'live' || e.state === 'live?edit', maybe = (e) => isLive(e) || ['unknown', 'unknown-delete', 'pending'].includes(e.state);
for (const [t, list] of Object.entries(expMulti)) {
  if (list.length < 2) continue;
  const found = inDb.get(t) || [], lo = list.filter(isLive).length, hi = list.filter(maybe).length;
  if (found.length < lo) bad('acknowledged expense lost (reused tag)', `${t} rows=${found.length} confirmed=${lo}`);
  if (found.length > hi) bad('duplicate expense (reused tag)', `${t} rows=${found.length} possible=${hi}`);
  const amounts = list.flatMap((e) => [e.amount, e.alt].filter((x) => x !== undefined));
  for (const r of found) if (r.user_id !== list[0].user || !amounts.some((a) => Math.abs(a - r.amount) < 0.005)) bad('reused-tag expense wrong owner or amount', t);
}
for (const [t, e] of Object.entries(exp)) {
  count(states, e.state); const found = inDb.get(t) || [];
  const right = (r) => r.user_id === e.user && (Math.abs(r.amount - e.amount) < 0.005 || (e.alt !== undefined && Math.abs(r.amount - e.alt) < 0.005));
  if (e.state === 'live' || e.state === 'live?edit') { if (found.length !== 1) bad('acknowledged expense lost', `${t} rows=${found.length}`); else if (!right(found[0])) bad('acknowledged expense wrong', `${t} db=${found[0].amount}/${found[0].user_id} expected=${e.amount}/${e.user}`); }
  else if (e.state === 'deleted' || e.state === 'rejected') { if (found.length) bad(`${e.state} expense still present`, t); }
  else if (found.length > 1 || (found.length === 1 && !right(found[0]))) bad(`unclear (${e.state}) expense corrupted`, t);
}
// ---------- 2. incomes ----------
const irows = (await db.query(`SELECT source, user_id, amount::float8 AS amount FROM incomes WHERE source LIKE 'ci%'`)).rows;
const iDb = new Map(); for (const r of irows) { if (!iDb.has(r.source)) iDb.set(r.source, []); iDb.get(r.source).push(r); }
for (const [t, list] of iDb) if (list.length > 1 && !(incMulti[t]?.length > 1)) bad('duplicate income', t);
for (const [t, list] of Object.entries(incMulti)) {
  if (list.length < 2) continue;
  const found = iDb.get(t) || [], lo = list.filter((e) => e.state === 'live').length, hi = list.filter((e) => e.state !== 'rejected').length;
  if (found.length < lo || found.length > hi) bad('income count wrong (reused tag)', `${t} rows=${found.length} range=${lo}-${hi}`);
}
for (const [t, e] of Object.entries(inc)) {
  const found = iDb.get(t) || [];
  if (e.state === 'live' && (found.length !== 1 || found[0].user_id !== e.user || Math.abs(found[0].amount - e.amount) > 0.005)) bad('acknowledged income lost or wrong', t);
  if (e.state === 'rejected' && found.length) bad('rejected income present', t);
}
// ---------- 3. goals: balance = sum of acknowledged deposits, and = its own savings ledger ----------
const byGoal = new Map();
for (const [g, a, s] of dep) { count(depStates, s); const x = byGoal.get(g) || { ack: 0, ackN: 0, unk: [] }; if (s === 'ok') { x.ack += a; x.ackN++; } else if (s === 'unknown') x.unk.push(a); byGoal.set(g, x); }
const gids = [...byGoal.keys()];
const grows = gids.length ? (await db.query(`SELECT g.id, g.current_amount::float8 AS cur, count(e.id)::int AS n, coalesce(sum(e.amount),0)::float8 AS ledger
  FROM goals g LEFT JOIN expenses e ON e.goal_id = g.id WHERE g.id = ANY($1) GROUP BY g.id`, [gids])).rows : [];
let goalsChecked = 0;
for (const g of grows) {
  const x = byGoal.get(g.id); goalsChecked++;
  if (Math.abs(g.cur - g.ledger) > 0.005) bad('goal balance != its deposit ledger', `goal ${g.id}: ${g.cur} vs ${g.ledger}`);
  const maxExtra = x.unk.reduce((s, a) => s + a, 0);
  if (g.cur < x.ack - 0.005 || g.cur > x.ack + maxExtra + 0.005) bad('goal balance != acknowledged deposits', `goal ${g.id}: ${g.cur}, acknowledged ${x.ack}, unclear ${maxExtra}`);
  if (g.n < x.ackN || g.n > x.ackN + x.unk.length) bad('goal deposit count wrong', `goal ${g.id}: ${g.n} rows, acknowledged ${x.ackN}`);
}
// ---------- 4. cross-tenant ----------
const leakRows = (await db.query(`SELECT count(*)::int AS n FROM expenses WHERE description = 'leak' OR merchant = 'leak'`)).rows[0].n;
if (leaks.length) bad('cross-user write accepted', JSON.stringify(leaks.slice(0, 5)));
if (leakRows) bad('rows changed by another user', `${leakRows} rows`);
// ---------- 5. what the API shows = what the database holds (sample + whales) ----------
let apiChecked = 0;
if (process.env.BASE) {
  const sample = (await db.query(`(SELECT id, token_version FROM users WHERE email LIKE 'chaos_%' ORDER BY random() LIMIT $1)
    UNION (SELECT id, token_version FROM users WHERE email LIKE 'chaos_%' ORDER BY id DESC LIMIT 5)`, [+process.env.API_SAMPLE || 2000])).rows;
  for (const u of sample) {
    const tok = jwt.sign({ id: u.id, tv: u.token_version ?? 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const s = await (await fetch(process.env.BASE + '/api/dashboard/summary', { headers: { authorization: `Bearer ${tok}` } })).json();
    const q = (await db.query(`SELECT
      (SELECT coalesce(sum(amount),0) FROM incomes WHERE user_id=$1 AND date_trunc('month', date) = date_trunc('month', current_date))::float8 AS income,
      (SELECT coalesce(sum(e.amount),0) FROM expenses e WHERE e.user_id=$1 AND date_trunc('month', e.date) = date_trunc('month', current_date))::float8 AS out`, [u.id])).rows[0];
    apiChecked++;
    if (Math.abs(Number(s.income) - q.income) > 0.005 || Math.abs(Number(s.remaining) - (q.income - q.out)) > 0.005) bad('dashboard balance != database', `user ${u.id}: api ${s.income}/${s.remaining} db ${q.income}/${q.income - q.out}`);
  }
}
const kinds = {}; for (const p of problems) count(kinds, p.kind);
const result = { expensesJournaled: Object.keys(expMulti).length, tagsReusedAcrossRuns: reusedTags, expenseStates: states, expenseRowsTagged: rows.length, incomesJournaled: Object.keys(inc).length,
  deposits: dep.length, depositStates: depStates, goalsChecked, crossUserProbes: probes, crossUserLeaks: leaks.length + leakRows, apiBalancesChecked: apiChecked,
  problems: problems.length, problemKinds: kinds, firstProblems: problems.slice(0, 10) };
console.log(JSON.stringify(result, null, 1));
if (process.env.OUT_FILE) fs.writeFileSync(process.env.OUT_FILE, JSON.stringify(result, null, 1));
await db.end();
process.exit(problems.length ? 1 : 0);
