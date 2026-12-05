import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import authRoutes from './routes/auth.routes.js';
import incomeRoutes from './routes/income.routes.js';
import expenseRoutes from './routes/expense.routes.js';
import budgetRoutes from './routes/budget.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import categoryRoutes from './routes/category.routes.js';
import goalRoutes from './routes/goal.routes.js';
import dnaRoutes from './routes/dna.routes.js';
import peerRoutes from './routes/peer.routes.js';
import aiRoutes from './routes/ai.routes.js';
import importRoutes from './routes/import.routes.js';
import autopilotRoutes from './routes/autopilot.routes.js';
import taxRoutes from './routes/tax.routes.js';
import { pool } from './config/db.js';
import { invalidateUser } from './ai/cache.js';

const app = express();

// Security headers
app.use(helmet());

// CORS: only allow configured origins (comma-separated). Defaults to the Vite dev server.
export const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:3000')
  .split(',')
  .map(o => o.trim());
app.use(cors({ origin: allowedOrigins }));

app.use(express.json({ limit: '10mb' })); // receipt photos are sent as base64

// Rate limits: strict on credential endpoints, looser on AI (costly) endpoints
const makeAuthLimiter = (max, extra = {}) => rateLimit({
  windowMs: 15 * 60 * 1000,
  max,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again later.' },
  ...extra,
});
// Login: only failed attempts count, so normal use never gets locked out
// Login: only failed attempts count, per network address AND email. Keyed by IP alone, 20 people logging in at the
// same moment behind one office/college network locked everyone out (found by the load test).
const loginLimiter = makeAuthLimiter(Number(process.env.LOGIN_RATE_MAX) || 20, {   // LOGIN_RATE_MAX is for automated test runs only
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email || '').trim().toLowerCase().slice(0, 254)}`,
});
const registerLimiter = makeAuthLimiter(Number(process.env.REGISTER_RATE_MAX) || 20);   // REGISTER_RATE_MAX lets automated test runs create many users
const resetLimiter = makeAuthLimiter(Number(process.env.RESET_RATE_MAX) || 10);   // RESET_RATE_MAX is for automated test runs only

// Every request gets an id (returned in X-Request-Id) so a problem report can be traced in the logs.
// Set LOG_REQUESTS=1 (or run in production) to print one JSON line per API request.
app.use((req, res, next) => {
  req.id = String(req.headers['x-request-id'] || crypto.randomUUID()).slice(0, 64);
  res.setHeader('X-Request-Id', req.id);
  const started = Date.now();
  res.on('finish', () => {
    if ((process.env.LOG_REQUESTS === '1' || process.env.NODE_ENV === 'production') && req.path.startsWith('/api') && req.path !== '/api/health') {
      console.log(JSON.stringify({ id: req.id, method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - started }));
    }
  });
  next();
});

app.get('/api/health', (_, res) => res.json({ ok: true }));
// Deep check for uptime monitors: also proves the database answers and migrations ran.
app.get('/api/health/deep', async (_, res) => {
  try {
    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM schema_migrations');
    res.json({ ok: true, db: true, migrations: rows[0].n, uptimeSeconds: Math.round(process.uptime()) });
  } catch (e) {
    res.status(503).json({ ok: false, db: false });
  }
});

app.use('/api/auth/login', loginLimiter);
app.use('/api/auth/register', registerLimiter);
app.use('/api/auth/forgot-password', resetLimiter);
app.use('/api/auth/reset-password', resetLimiter);

// Any successful change to money data makes this user's cached AI insights stale: drop them
app.use(['/api/expenses', '/api/incomes', '/api/goals', '/api/budgets', '/api/ai/actions', '/api/import', '/api/tax', '/api/ai/leaks'], (req, res, next) => {
  if (req.method !== 'GET') res.on('finish', () => { if (res.statusCode < 400 && req.user?.id) invalidateUser(req.user.id); });
  next();
});

// Load shedding: when too many requests are already waiting for a database connection, answer at once with
// 503 + Retry-After instead of queueing forever (found by the load test: an unbounded queue made EVERY request
// time out under overload). Nothing has been read or written yet, so refusing is always safe.
const MAX_DB_QUEUE = Number(process.env.MAX_DB_QUEUE) || 200;
app.use('/api', (req, res, next) => {
  if (pool.waitingCount > MAX_DB_QUEUE) {
    res.setHeader('Retry-After', '2');
    return res.status(503).json({ error: 'The server is busy right now. Please try again in a moment.' });
  }
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/incomes', incomeRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/budgets', budgetRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/goals', goalRoutes);
app.use('/api/dna', dnaRoutes);
app.use('/api/peer', peerRoutes);
app.use('/api/import', importRoutes);
app.use('/api/autopilot', autopilotRoutes);
app.use('/api/tax', taxRoutes);
app.use('/api/ai', aiRoutes);   // AI rate limit lives in ai.routes.js (per user)

// Unknown API routes answer with JSON (not an HTML page)
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Central error handler: never leak internals (SQL errors etc.) in production
app.use((err, req, res, next) => {
  // Bad client input is a 400, not a 500 (and never leaks raw DB text)
  const PG_BAD_INPUT = ['22P02', '22003', '22007', '22008', '23502', '23503', '23514', '22001'];
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request is too large' });
  }
  if (PG_BAD_INPUT.includes(err.code)) {
    return res.status(400).json({ error: 'Invalid input. Please check the values you entered.' });
  }
  console.error(JSON.stringify({ id: req.id, error: err.message }));
  if (process.env.NODE_ENV !== 'production') console.error(err);
  const status = err.status || 500;
  const message =
    status >= 500 && process.env.NODE_ENV === 'production'
      ? 'Server error'
      : err.message || 'Server error';
  res.status(status).json({ error: message });
});

export default app;
