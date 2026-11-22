import { describe, it, expect, vi, beforeAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

// No real DB / Telegram connection in unit tests
const query = vi.fn();
// The login middleware checks the account's token_version on every request: answer that without using up the test's queued answers
const poolQuery = (...a) => (/token_version FROM users/.test(a[0]) ? Promise.resolve({ rows: [{ token_version: 0 }] }) : query(...a));
const client = { query: (...a) => query(...a), release: () => {} };
vi.mock('../config/db.js', () => ({
  pool: { query: (...a) => poolQuery(...a), connect: async () => client },
  withTx: async (fn) => fn(client),
}));
vi.mock('../telegramBot.js', () => ({ default: { sendMessage: vi.fn() } }));

let app;
beforeAll(async () => {
  process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';
  process.env.NODE_ENV = 'test';
  app = (await import('../app.js')).default;
});

const token = id => jwt.sign({ id }, process.env.JWT_SECRET);

describe('health & security headers', () => {
  it('GET /api/health is ok and sends helmet headers', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('auth middleware', () => {
  it('rejects requests without a token', async () => {
    const res = await request(app).get('/api/categories');
    expect(res.status).toBe(401);
  });

  it('rejects an invalid token', async () => {
    const res = await request(app).get('/api/categories').set('Authorization', 'Bearer nope');
    expect(res.status).toBe(401);
  });
});

describe('registration validation', () => {
  it('rejects a short password', async () => {
    const res = await request(app).post('/api/auth/register')
      .send({ name: 'Test', email: 'a@b.com', password: 'short' });
    expect(res.status).toBe(400);
  });

  it('rejects a bad email', async () => {
    const res = await request(app).post('/api/auth/register')
      .send({ name: 'Test', email: 'nope', password: 'longenough1' });
    expect(res.status).toBe(400);
  });
});

describe('password reset hardening', () => {
  it('requires the email, not just the code', async () => {
    const res = await request(app).post('/api/auth/reset-password')
      .send({ code: '123456', newPassword: 'longenough1' });
    expect(res.status).toBe(400);
  });

  it('rejects an unknown email with a generic error', async () => {
    query.mockResolvedValueOnce({ rows: [] });
    const res = await request(app).post('/api/auth/reset-password')
      .send({ email: 'x@y.com', code: '123456', newPassword: 'longenough1' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/invalid or expired/i);
  });

  it('locks the code after 5 wrong attempts', async () => {
    query.mockResolvedValueOnce({
      rows: [{ id: 1, reset_code: 'abc', reset_code_expires: new Date(Date.now() + 60000), attempts: 5 }],
    });
    query.mockResolvedValueOnce({ rows: [] });
    const res = await request(app).post('/api/auth/reset-password')
      .send({ email: 'x@y.com', code: '123456', newPassword: 'longenough1' });
    expect(res.status).toBe(429);
  });
});

describe('category toggle is per-user', () => {
  it('only writes to the caller\'s own user_disabled_categories rows', async () => {
    query.mockReset();
    query.mockResolvedValue({ rowCount: 0, rows: [] });
    const res = await request(app).put('/api/categories/3/toggle').set('Authorization', `Bearer ${token(42)}`);
    expect(res.status).toBe(200);
    const sqls = query.mock.calls.map(c => c[0]);
    expect(sqls.every(s => s.includes('user_disabled_categories'))).toBe(true);
    expect(query.mock.calls[0][1]).toEqual([42, 3]); // scoped to user 42
    expect(sqls.some(s => /UPDATE categories/i.test(s))).toBe(false);
  });

  it('rejects a non-numeric category id', async () => {
    const res = await request(app).put('/api/categories/abc/toggle').set('Authorization', `Bearer ${token(1)}`);
    expect(res.status).toBe(400);
  });
});

describe('AI endpoints', () => {
  it('validates the question', async () => {
    const res = await request(app).post('/api/ai/ask-your-money')
      .set('Authorization', `Bearer ${token(1)}`).send({ question: '   ' });
    expect(res.status).toBe(400);
  });

  it('rejects over-long questions', async () => {
    const res = await request(app).post('/api/ai/ask-your-money')
      .set('Authorization', `Bearer ${token(1)}`).send({ question: 'x'.repeat(501) });
    expect(res.status).toBe(400);
  });
});

describe('money input validation', () => {
  const auth = () => ({ Authorization: `Bearer ${token(1)}` });

  it('rejects non-numeric / negative expense amounts', async () => {
    for (const amount of ['abc', -5, 0]) {
      const res = await request(app).post('/api/expenses').set(auth())
        .send({ category_id: 1, amount, description: 'x' });
      expect(res.status).toBe(400);
    }
  });

  it('rejects a bad goal deposit', async () => {
    const res = await request(app).post('/api/goals/1/deposit').set(auth()).send({ amount: 'abc' });
    expect(res.status).toBe(400);
  });

  it('rejects a goal with a past deadline', async () => {
    const res = await request(app).post('/api/goals').set(auth())
      .send({ name: 'Trip', target: 1000, deadline: '2020-01-01' });
    expect(res.status).toBe(400);
  });
});

describe('forgot-password does not reveal whether an account exists', () => {
  it('gives the same response for unknown emails', async () => {
    query.mockResolvedValueOnce({ rows: [] });
    const unknown = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@x.com' });
    query.mockResolvedValueOnce({ rows: [{ id: 1, name: 'A', email: 'a@x.com', telegram_id: null }] });
    query.mockResolvedValueOnce({ rows: [] });
    const known = await request(app).post('/api/auth/forgot-password').send({ email: 'a@x.com' });
    expect(unknown.status).toBe(200);
    expect(known.body).toEqual(unknown.body);
  });
});

describe('error handling', () => {
  it('turns bad database input into a 400, not a 500', async () => {
    query.mockRejectedValueOnce(Object.assign(new Error('invalid input syntax'), { code: '22P02' }));
    const res = await request(app).delete('/api/expenses/abc').set({ Authorization: `Bearer ${token(1)}` });
    expect(res.status).toBe(400);
    expect(res.body.error).not.toMatch(/syntax/);
  });
});
