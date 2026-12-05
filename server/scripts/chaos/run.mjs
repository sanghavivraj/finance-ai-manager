// Load-test conductor. Starts VU workers, runs a plan, samples telemetry every second, stops on safety limits.
//   MODE=ramp  START=10000 STEP=5000 FINE_STEP=2500 STEP_SECS=60 MAX=120000 node scripts/chaos/run.mjs
//   MODE=stages STAGES="6000:60,24000:60,6000:60" node scripts/chaos/run.mjs     (flash crowd, soak, ...)
// Needs: the API on BASE with METRICS_FILE set, DB_NAME (scratch), JWT_SECRET (same as the API), OUT folder.
import { fork, exec } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import jwt from 'jsonwebtoken';

const env = process.env;
const BASE = env.BASE || 'http://localhost:5051', DB = env.DB_NAME, OUT = env.OUT, WORKERS = +env.WORKERS || 4;
const WHALE_VUS = +env.WHALE_VUS || 50, MODE = env.MODE || 'ramp';
const SLO_P95 = +env.SLO_P95 || 500, SLO_ERR = +env.SLO_ERR || 0.01, AI_SLO_P95 = +env.AI_SLO_P95 || 5000;
if (!DB || DB === 'finance_manager' || !/chaos|stress|test/.test(DB)) { console.error('Refusing: scratch DB only'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const sh = (cmd) => new Promise((res) => exec(cmd, { timeout: 8000 }, (e, so) => res(e ? '' : so)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- accounts and tokens ----------
const db = new pg.Client({ database: DB, host: env.DB_HOST || 'localhost', user: env.DB_USER || 'postgres', password: env.DB_PASS || 'postgres' });
await db.connect();
const { rows: acc } = await db.query(`SELECT u.id, u.token_version, g.id AS goal FROM users u JOIN goals g ON g.user_id = u.id
  WHERE u.email LIKE 'chaos_%' ORDER BY u.id`);
const sign = (u) => ({ id: u.id, goalId: u.goal, token: jwt.sign({ id: u.id, tv: u.token_version ?? 0 }, env.JWT_SECRET, { expiresIn: '7d' }) });
const whaleAcc = acc.slice(-5).map(sign), normalAcc = acc.slice(0, -5);
console.log(`accounts: ${normalAcc.length} normal, ${whaleAcc.length} whales`);
fs.writeFileSync(path.join(OUT, 'whales.json'), JSON.stringify(whaleAcc));

// ---------- workers ----------
let sec = {}, step = null;   // filled by worker messages
const workers = [];
for (let i = 0; i < WORKERS; i++) {
  const mine = normalAcc.filter((_, k) => k % WORKERS === i).map(sign);
  const f = path.join(OUT, `users-${i}.json`); fs.writeFileSync(f, JSON.stringify(mine));
  const w = fork(new URL('./vu-worker.mjs', import.meta.url).pathname, [], { env: { ...env, RUN_ID: Date.now().toString(36), BASE, USERS_FILE: f, WHALES_FILE: path.join(OUT, 'whales.json'), WORKER_INDEX: String(i), JOURNAL: path.join(OUT, `journal-${i}.json`) } });
  w.on('message', (m) => { if (m.type === 'stats') merge(m); if (m.type === 'stopped') w.stopped = true; });
  workers.push(w);
}
await sleep(1500);
const setTarget = (vus, whaleVus = WHALE_VUS) => workers.forEach((w, i) => w.send({ type: 'target', vus: Math.floor(vus / WORKERS) + (i < vus % WORKERS ? 1 : 0), whaleVus: Math.floor(whaleVus / WORKERS) + (i < whaleVus % WORKERS ? 1 : 0) }));

// ---------- stats ----------
const NB = 220, ub = (b) => Math.pow(10, (b + 1) / 40) - 1;
const fresh = () => ({ n: 0, ok: 0, c4: 0, c5: 0, to: 0, ne: 0, h: new Array(NB).fill(0) });
const add = (a, b) => { for (const k of ['n', 'ok', 'c4', 'c5', 'to', 'ne']) a[k] += b[k]; for (let i = 0; i < NB; i++) a.h[i] += b.h[i]; return a; };
const pct = (h, p) => { const n = h.reduce((a, b) => a + b, 0); if (!n) return 0; let c = 0; for (let i = 0; i < NB; i++) { c += h[i]; if (c >= p / 100 * n) return ub(i); } return ub(NB - 1); };
function merge(m) {
  for (const [k, v] of Object.entries(m.stats)) add(sec[k] ||= fresh(), v);
  if (step) for (const [k, v] of Object.entries(m.routes)) add(step.routes[k] ||= fresh(), v);
}

// ---------- telemetry ----------
let metricsPos = 0, lastServer = {}, lastDb = null, host = {}, procs = {};
const serverPid = (await sh(`lsof -nP -iTCP:${new URL(BASE).port} -sTCP:LISTEN -t`)).trim().split('\n')[0];
function readServerMetrics() {
  try {
    const fd = fs.openSync(env.METRICS_FILE, 'r'); const size = fs.fstatSync(fd).size;
    if (size > metricsPos) { const buf = Buffer.alloc(size - metricsPos); fs.readSync(fd, buf, 0, buf.length, metricsPos); metricsPos = size;
      const lines = buf.toString().trim().split('\n'); if (lines.length) lastServer = JSON.parse(lines[lines.length - 1]); }
    fs.closeSync(fd);
  } catch { /* not yet */ }
}
async function dbSample() {
  const act = await db.query(`SELECT state, coalesce(wait_event_type,'') AS w, count(*)::int AS n FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid() GROUP BY 1,2`, [DB]);
  const st = (await db.query(`SELECT xact_commit, xact_rollback, blks_hit, blks_read, deadlocks, tup_inserted, tup_updated, tup_deleted FROM pg_stat_database WHERE datname=$1`, [DB])).rows[0];
  const q = await db.query(`SELECT extract(epoch FROM now()-query_start)*1000 AS ms, left(regexp_replace(query, '\\s+', ' ', 'g'), 110) AS q FROM pg_stat_activity
    WHERE datname=$1 AND state='active' AND pid<>pg_backend_pid()`, [DB]);
  const o = { active: 0, idle: 0, idleTx: 0, lockWait: 0 };
  for (const r of act.rows) { if (r.state === 'active') o.active += r.n; else if (r.state === 'idle') o.idle += r.n; else if (r.state?.startsWith('idle in')) o.idleTx += r.n; if (r.w === 'Lock') o.lockWait += r.n; }
  if (lastDb) { const d = (k) => Number(st[k]) - Number(lastDb[k]);
    o.tps = d('xact_commit'); o.rollbacks = d('xact_rollback'); o.deadlocks = d('deadlocks'); o.ins = d('tup_inserted'); o.upd = d('tup_updated'); o.del = d('tup_deleted');
    const hit = d('blks_hit'), rd = d('blks_read'); o.cacheHit = hit + rd ? hit / (hit + rd) : 1; }
  lastDb = st; o.queries = q.rows; return o;
}
async function procSample() {
  const ps = await sh(`ps -A -o pid=,%cpu=,rss=,comm=`);
  const p = { server: { cpu: 0, rss: 0 }, postgres: { cpu: 0, rss: 0 }, loadgen: { cpu: 0, rss: 0 } };
  const wp = new Set(workers.map((w) => String(w.pid)));
  for (const line of ps.trim().split('\n')) { const [pid, cpu, rss, ...c] = line.trim().split(/\s+/); const comm = c.join(' ');
    const k = pid === serverPid ? 'server' : wp.has(pid) ? 'loadgen' : /postgres/.test(comm) ? 'postgres' : null;
    if (k) { p[k].cpu += +cpu; p[k].rss += +rss / 1024; } }
  procs = p;
}
async function hostSample() {
  const top = await sh(`top -l 1 -n 0 -s 0`); const m = top.match(/CPU usage: ([\d.]+)% user, ([\d.]+)% sys, ([\d.]+)% idle/);
  const swap = (await sh('sysctl -n vm.swapusage')).match(/used = ([\d.]+)M/); const df = (await sh('df -k /')).trim().split('\n')[1]?.split(/\s+/);
  const load = (await sh('sysctl -n vm.loadavg')).trim();
  host = { cpuUsed: m ? +(100 - m[3]).toFixed(1) : null, swapMB: swap ? +swap[1] : null, diskFreeGB: df ? Math.round(+df[3] / 1048576) : null, load };
  if (serverPid) host.fds = +(await sh(`lsof -p ${serverPid} | wc -l`)).trim();
  const size = (await db.query('SELECT pg_database_size(current_database())::bigint AS b')).rows[0].b; host.dbGB = +(Number(size) / 1073741824).toFixed(2);
}
async function healthProbe() { const t = performance.now(); try { const r = await fetch(BASE + '/api/health', { signal: AbortSignal.timeout(5000) }); return r.ok ? performance.now() - t : -1; } catch { return -1; } }

// ---------- one second ----------
const timeline = fs.createWriteStream(path.join(OUT, 'timeline.jsonl'), { flags: 'a' });
let tick = 0, abort = null, healthFails = 0, vusNow = 0;
async function second() {
  tick++;
  readServerMetrics();
  const [dbs, health] = await Promise.all([dbSample().catch(() => null), healthProbe()]);
  if (tick % 2 === 0) procSample(); if (tick % 5 === 0) hostSample();
  const s = sec; sec = {};
  const all = Object.values(s).reduce(add, fresh()), rw = add(add(fresh(), s.read || fresh()), s.write || fresh());
  const row = { t: Date.now(), stage: step?.label, vus: vusNow, rps: all.n, readRps: s.read?.n || 0, writeRps: s.write?.n || 0, writeOk: s.write?.ok || 0, aiRps: s.ai?.n || 0,
    err5xx: all.c5, timeouts: all.to, netErr: all.ne, c4: all.c4, p50: pct(rw.h, 50), p95: pct(rw.h, 95), p99: pct(rw.h, 99), max: pct(rw.h, 100), health,
    server: lastServer, db: dbs && { ...dbs, queries: undefined, activeQueries: dbs.queries.length }, procs, host };
  timeline.write(JSON.stringify(row) + '\n');
  if (step) {
    step.secs.push(row);
    for (const [k, v] of Object.entries(s)) add(step.cls[k] ||= fresh(), v);
    for (const q of dbs?.queries || []) { const e = step.dbq[q.q] ||= { samples: 0, maxMs: 0 }; e.samples++; e.maxMs = Math.max(e.maxMs, q.ms); }
  }
  if (tick % 5 === 0) console.log(`[${step?.label || '-'}] vus ${vusNow} | rps ${all.n} (r ${row.readRps} w ${row.writeRps} ai ${row.aiRps}) | p50 ${row.p50.toFixed(0)} p95 ${row.p95.toFixed(0)} p99 ${row.p99.toFixed(0)} ms | 5xx ${all.c5} to ${all.to} net ${all.ne} | loop p99 ${lastServer.loopP99?.toFixed(0)} ms pool ${lastServer.poolTotal}/${lastServer.poolWaiting}w | db act ${dbs?.active} tps ${dbs?.tps} lock ${dbs?.lockWait} | srv cpu ${procs.server?.cpu?.toFixed(0)}% rss ${procs.server?.rss?.toFixed(0)}MB | host ${host.cpuUsed}%`);
  // safety switches: protect the laptop, not the app
  healthFails = health < 0 ? healthFails + 1 : 0;
  if (host.diskFreeGB !== null && host.diskFreeGB < 10) abort = `disk free ${host.diskFreeGB} GB`;
  if (host.swapMB > 6000) abort = `swap ${host.swapMB} MB`;
  if (procs.server?.rss > 6000) abort = `server memory ${procs.server.rss} MB`;
  if (host.dbGB > 20) abort = `database ${host.dbGB} GB`;
}
const loop = setInterval(() => { second().catch((e) => console.error('sample error', e.message)); }, 1000);

// ---------- steps ----------
const summaries = [];
async function runStep(label, vus, secs, warm = 15) {
  vusNow = vus; setTarget(vus); step = { label, vus, secs: [], cls: {}, routes: {}, dbq: {}, warm, started: Date.now() };
  console.log(`\n=== ${label}: ${vus} VUs (+${WHALE_VUS} whale VUs) for ${secs} s ===`);
  for (let i = 0; i < secs && !abort; i++) await sleep(1000);
  const s = summarize(step); summaries.push(s);
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summaries, null, 1));
  console.log(`--> ${label}: rps ${s.rps} (read ${s.readRps}, write ${s.writeRps}, ok writes ${s.writeOkRps}/s) p50 ${s.p50} p95 ${s.p95} p99 ${s.p99} max ${s.max} ms | errors ${(s.errRate * 100).toFixed(2)}% | AI p95 ${s.aiP95} | SLO ${s.slo ? 'MET' : 'BROKEN'}${s.broken ? ' | SYSTEM BROKEN' : ''}`);
  return s;
}
function summarize(st) {
  const rows = st.secs.slice(st.warm), n = rows.length || 1, avg = (f) => +(rows.reduce((a, r) => a + (f(r) || 0), 0) / n).toFixed(1), mx = (f) => Math.max(0, ...rows.map((r) => f(r) || 0));
  const rw = add(add(fresh(), st.cls.read || fresh()), st.cls.write || fresh()), all = Object.values(st.cls).reduce(add, fresh());
  const bad = all.c5 + all.to + all.ne, errRate = all.n ? bad / all.n : 1;
  const r = (x) => +x.toFixed(0);
  const s = { label: st.label, vus: st.vus, secs: st.secs.length, rps: avg((x) => x.rps), readRps: avg((x) => x.readRps), writeRps: avg((x) => x.writeRps), writeOkRps: avg((x) => x.writeOk), aiRps: avg((x) => x.aiRps),
    p50: r(pct(rw.h, 50)), p95: r(pct(rw.h, 95)), p99: r(pct(rw.h, 99)), max: r(pct(rw.h, 100)), aiP95: r(pct((st.cls.ai || fresh()).h, 95)),
    requests: all.n, ok: all.ok, c4: all.c4, c5: all.c5, timeouts: all.to, netErr: all.ne, errRate: +errRate.toFixed(4), probes: st.cls.probe ? { n: st.cls.probe.n, ok: st.cls.probe.ok } : null,
    loopP99Max: r(mx((x) => x.server?.loopP99)), loopP99Avg: avg((x) => x.server?.loopP99), poolWaitingMax: mx((x) => x.server?.poolWaiting), poolWaitingAvg: avg((x) => x.server?.poolWaiting),
    srvCpuAvg: avg((x) => x.procs?.server?.cpu), srvRssMax: r(mx((x) => x.procs?.server?.rss)), pgCpuAvg: avg((x) => x.procs?.postgres?.cpu), loadgenCpuAvg: avg((x) => x.procs?.loadgen?.cpu), hostCpuAvg: avg((x) => x.host?.cpuUsed),
    dbTps: avg((x) => x.db?.tps), dbActiveMax: mx((x) => x.db?.active), dbLockWaitMax: mx((x) => x.db?.lockWait), deadlocks: rows.reduce((a, x) => a + (x.db?.deadlocks || 0), 0), cacheHitMin: Math.min(1, ...rows.map((x) => x.db?.cacheHit ?? 1)),
    healthP99: r(Math.max(0, ...rows.map((x) => x.health))), healthFails: rows.filter((x) => x.health < 0).length,
    topDbQueries: Object.entries(st.dbq).sort((a, b) => b[1].samples - a[1].samples).slice(0, 6).map(([q, v]) => ({ q, samples: v.samples, maxMs: r(v.maxMs) })),
    slowestRoutes: Object.entries(st.routes).map(([k, v]) => ({ route: k, n: v.n, p95: r(pct(v.h, 95)), err: v.c5 + v.to + v.ne })).sort((a, b) => b.p95 - a.p95).slice(0, 8) };
  s.slo = s.p95 <= SLO_P95 && errRate < SLO_ERR && s.aiP95 <= AI_SLO_P95;
  s.broken = errRate >= 0.5 || s.healthFails >= 5 || (summaries.length && s.rps < 0.3 * Math.max(...summaries.map((x) => x.rps)));
  return s;
}

// ---------- plans ----------
try {
  if (MODE === 'ramp') {
    let vus = +env.START || 10000; const stepUp = +env.STEP || 5000, fine = +env.FINE_STEP || 2500, secs = +env.STEP_SECS || 60, max = Math.min(+env.MAX || 1e9, normalAcc.length);
    let breached = false;
    while (vus <= max && !abort) {
      const s = await runStep(`ramp ${vus}`, vus, secs);
      if (!s.slo) breached = true;
      if (s.broken) { console.log(`\n*** BREAKING POINT at ${vus} VUs ***`); break; }
      vus += breached ? fine : stepUp;
    }
    if (vus > max && !abort) console.log(`\nReached the account limit (${max}) without breaking.`);
  } else {
    for (const [i, part] of (env.STAGES || '').split(',').entries()) { const [v, s] = part.split(':').map(Number); if (abort) break; await runStep(`${env.LABEL || 'stage'} ${i + 1} (${v})`, v, s, Math.min(15, Math.floor(s / 4))); }
  }
  if (abort) console.log(`\n!!! SAFETY STOP: ${abort}`);
  if (env.RECOVERY !== '0') {   // drop to zero without restarting anything, watch the system settle
    console.log('\n=== RECOVERY: load to zero, no restart ===');
    vusNow = 0; setTarget(0, 0); step = { label: 'recovery', vus: 0, secs: [], cls: {}, routes: {}, dbq: {}, warm: 0 };
    const t0 = Date.now(); let calm = 0, settledAt = null;
    for (let i = 0; i < (+env.RECOVERY_SECS || 90); i++) {
      await sleep(1000); const r = step.secs[step.secs.length - 1];
      const ok = r && r.health >= 0 && r.health < 50 && (r.server.poolWaiting || 0) === 0 && (r.db?.active || 0) <= 2 && (r.server.loopP99 || 0) < 50;
      calm = ok ? calm + 1 : 0; if (calm === 5 && !settledAt) settledAt = (Date.now() - t0 - 5000) / 1000;
    }
    const rec = { settledSecs: settledAt, last: step.secs[step.secs.length - 1] };
    summaries.push({ label: 'recovery', ...rec }); console.log(`recovery: back to baseline after ${settledAt ?? 'NOT within window'} s`);
    if (env.PROBE_VUS) await runStep('post-recovery probe', +env.PROBE_VUS, 40);
    fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summaries, null, 1));
  }
} finally {
  clearInterval(loop);
  setTarget(0, 0); workers.forEach((w) => w.send({ type: 'stop' }));
  for (let i = 0; i < 40 && !workers.every((w) => w.stopped); i++) await sleep(1000);
  workers.forEach((w) => w.kill()); await db.end(); timeline.end();
  console.log(`\nfiles in ${OUT}`);
}
