// Password hashing (bcrypt) runs on libuv's thread pool, which has only 4 threads by default.
// Use one per CPU core so sign-ups and logins are not capped at ~75/s (found by the load test). Set before any async work.
import os from 'node:os';
process.env.UV_THREADPOOL_SIZE ||= String(Math.max(4, os.availableParallelism()));
import dotenv from 'dotenv';
// MUST be first — before any route/controller imports that read process.env
dotenv.config();
// Month boundaries (budgets, reports) must not depend on the host's time zone
process.env.TZ = process.env.TZ || 'Asia/Kolkata';

// A stray rejected promise must never take the whole server (and the Telegram bot) down
process.on('unhandledRejection', (reason) => console.error('Unhandled rejection:', reason));

const { runMigrations } = await import('./config/migrate.js');
const applied = await runMigrations();
if (applied.length) console.log('🗄️  Applied migrations:', applied.join(', '));

const { default: app, allowedOrigins } = await import('./app.js');
await import('./telegramBot.js');

// METRICS_FILE=path writes one JSON line per second: event-loop delay, database pool use and memory (for load tests)
if (process.env.METRICS_FILE) {
  const { monitorEventLoopDelay } = await import('node:perf_hooks');
  const { appendFileSync } = await import('node:fs');
  const { pool } = await import('./config/db.js');
  const h = monitorEventLoopDelay({ resolution: 10 }); h.enable();
  setInterval(() => {
    const m = process.memoryUsage();
    appendFileSync(process.env.METRICS_FILE, JSON.stringify({ t: Date.now(), pid: process.pid,
      loopP50: h.percentile(50) / 1e6, loopP99: h.percentile(99) / 1e6, loopMax: h.max / 1e6,
      poolTotal: pool.totalCount, poolIdle: pool.idleCount, poolWaiting: pool.waitingCount,
      rssMB: Math.round(m.rss / 1048576), heapMB: Math.round(m.heapUsed / 1048576) }) + '\n');
    h.reset();
  }, 1000).unref();
}

const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, () => console.log(`🚀 Server on http://localhost:${PORT}`));
// Live voice call (WebSocket at /api/ai/voice). The test stand-in is used only in tests that ask for it.
const { attachVoiceRelay } = await import('./services/voiceRelay.js');
const connect = process.env.NODE_ENV === 'test' && process.env.VOICE_FAKE_LIVE === '1' ? (await import('./services/voiceFakeLive.js')).fakeConnect : null;
attachVoiceRelay(server, { allowedOrigins, connect });
