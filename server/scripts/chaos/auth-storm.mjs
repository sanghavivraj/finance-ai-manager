// Auth storm: real logins (password check) and sign-ups (password hashing) at rising concurrency. No retries.
//   BASE=http://localhost:5051 METRICS_FILE=... node scripts/chaos/auth-storm.mjs
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:5051', SECS = +process.env.SECS || 15;
const LEVELS = (process.env.LEVELS || '25,50,100,200,400,800').split(',').map(Number);
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]) : 0; };
const loopNow = () => { try { const l = fs.readFileSync(process.env.METRICS_FILE, 'utf8').trim().split('\n').slice(-SECS); return Math.max(...l.map((x) => JSON.parse(x).loopP99)); } catch { return null; } };
let n = 0;
async function level(kind, conc) {
  const ms = [], out = { ok: 0, c4: 0, c429: 0, c5: 0, to: 0, ne: 0 }; const end = Date.now() + SECS * 1000;
  await Promise.all(Array.from({ length: conc }, async () => {
    while (Date.now() < end) {
      const body = kind === 'login' ? { email: `chaos_${1 + Math.floor(Math.random() * 100000)}@example.test`, password: 'Chaos#Pass123' }
        : { name: 'Storm User', email: `storm_${process.pid}_${n++}@example.test`, password: 'Storm#Pass123' };
      const t = performance.now();
      try {
        const r = await fetch(`${BASE}/api/auth/${kind}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
        await r.text();
        if (r.ok) out.ok++; else if (r.status === 429) out.c429++; else if (r.status < 500) out.c4++; else out.c5++;
      } catch (e) { if (e.name === 'TimeoutError') out.to++; else out.ne++; }
      ms.push(performance.now() - t);
    }
  }));
  const r = { kind, conc, perSec: +(out.ok / SECS).toFixed(1), p50: pct(ms, 50), p95: pct(ms, 95), p99: pct(ms, 99), ...out, loopP99: Math.round(loopNow()) };
  console.log(JSON.stringify(r)); return r;
}
const res = [];
for (const c of LEVELS) res.push(await level('login', c));
for (const c of LEVELS.filter((x) => x <= 400)) res.push(await level('register', c));
// health latency while 200 logins run: does the auth work block everyone else?
const probe = async () => { const t = performance.now(); await fetch(`${BASE}/api/health`); return performance.now() - t; };
const p = level('login', 200); const hl = []; for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 500)); hl.push(await probe()); } await p;
console.log(JSON.stringify({ healthDuringLoginStormP50: pct(hl, 50), healthDuringLoginStormMax: pct(hl, 100) }));
if (process.env.OUT_FILE) fs.writeFileSync(process.env.OUT_FILE, JSON.stringify(res, null, 1));
