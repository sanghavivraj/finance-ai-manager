import { describe, it, expect, vi, beforeEach } from 'vitest';

// Financial DNA, Peer Check and the health score, tested with the exact SQL answers they depend on.
const query = vi.fn();
vi.mock('../config/db.js', () => ({ pool: { query: (...a) => query(...a) } }));

const { getFinancialDNA } = await import('../controllers/dna.controller.js');
const { getPeerBenchmark } = await import('../controllers/peer.controller.js');
const { calculateHealthScore } = await import('../controllers/health.controller.js');

const run = async (handler, req = {}) => {
  let body; const res = { json: (b) => { body = b; }, status() { return this; } };
  let err; await handler({ user: { id: 1 }, query: {}, ...req }, res, (e) => { err = e; });
  if (err) throw err; return body;
};
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().split('T')[0];
const exp = (category_name, amount, ago, dow = 3) => ({ category_name, amount: String(amount), date: day(ago), day_of_week: String(dow) });
const TIERS = [
  { id: 1, tier_name: 'Tier 1', min_income: '25000', max_income: '50000', food_pct: '22', housing_pct: '30', shopping_pct: '12', transport_pct: '10', savings_pct: '20' },
  { id: 2, tier_name: 'Tier 2', min_income: '50001', max_income: '100000', food_pct: '18', housing_pct: '28', shopping_pct: '14', transport_pct: '9', savings_pct: '25' },
];
beforeEach(() => query.mockReset());

// DNA queries in order: user, incomes(90d), expenses(90d), budgets
const dnaDb = ({ monthly = 0, income90 = 0, expenses = [], budgets = [] }) => {
  query.mockResolvedValueOnce({ rows: [{ monthly_income: monthly }] })
    .mockResolvedValueOnce({ rows: [{ total_income: income90 }] })
    .mockResolvedValueOnce({ rows: expenses })
    .mockResolvedValueOnce({ rows: budgets });
};

describe('Financial DNA', () => {
  it('has nothing to say without expenses', async () => {
    dnaDb({ income90: 300000 });
    expect((await run(getFinancialDNA)).hasData).toBe(false);
  });

  it('counts money moved to Savings as saved, not as over-spending', async () => {
    dnaDb({ monthly: 100000, income90: 300000, expenses: [exp('Savings', 40000, 5), exp('Savings', 40000, 35), exp('Savings', 40000, 65), exp('Food', 8000, 6), exp('Bills', 12000, 7)] });
    const r = await run(getFinancialDNA);
    expect(r.archetype.title).toBe('The Fortress Saver');
    expect(r.metrics.savingsRate).toBeGreaterThan(80);
    expect(r.metrics.movedToSavingsAvg).toBe(40000);
  });

  it('flags real overspending', async () => {
    dnaDb({ monthly: 50000, income90: 150000, expenses: [exp('Shopping', 80000, 5), exp('Food', 60000, 20), exp('Entertainment', 30000, 40)] });
    expect((await run(getFinancialDNA)).archetype.title).toBe('The Over-Leveraged');
  });

  it('never invents an income', async () => {
    dnaDb({ expenses: [exp('Food', 500, 2), exp('Food', 500, 3)] });
    const r = await run(getFinancialDNA);
    expect(r.incomeKnown).toBe(false);
    expect(r.archetype.title).not.toBe('The Fortress Saver');
    expect(r.metrics.impulseCount).toBe(0);
    expect(r.coolingOffAlert).toBeNull();
  });

  it('does not treat a big rent payment as an impulse purchase, but does flag a big shopping spree', async () => {
    dnaDb({ monthly: 40000, income90: 120000, expenses: [exp('Bills', 20000, 5), exp('Shopping', 15000, 9)] });
    const r = await run(getFinancialDNA);
    expect(r.metrics.impulseCount).toBe(1);
  });

  it('detects weekend-heavy spending using Saturday and Sunday only', async () => {
    const e = []; for (let i = 0; i < 12; i++) { e.push(exp('Entertainment', 3200, 3 + i * 7, 6)); e.push(exp('Food', 100, 4 + i * 7, 2)); }
    dnaDb({ monthly: 20000, income90: 60000, expenses: e });
    expect((await run(getFinancialDNA)).archetype.title).toBe('The Weekend Splurger');
  });

  it('keeps every number finite on extreme values', async () => {
    dnaDb({ monthly: 1, income90: 1, expenses: [exp('Shopping', 99999999.99, 1)] });
    const r = await run(getFinancialDNA);
    expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity|undefined/);
    r.radarScores.forEach((s) => { expect(s.score).toBeGreaterThanOrEqual(0); expect(s.score).toBeLessThanOrEqual(100); });
  });
});

// Peer queries in order: user, incomes(90d), tiers, expenses(90d)
const peerDb = ({ monthly = 0, income90 = 0, expenses = [] }) => {
  query.mockResolvedValueOnce({ rows: [{ monthly_income: monthly }] })
    .mockResolvedValueOnce({ rows: [{ total_income: income90 }] })
    .mockResolvedValueOnce({ rows: TIERS })
    .mockResolvedValueOnce({ rows: expenses });
};
const row = (r, name) => r.comparisons.find((c) => c.category.includes(name));

describe('Peer Check', () => {
  it('asks for income instead of comparing against an invented one', async () => {
    peerDb({ expenses: [exp('Food', 900, 3)] });
    const r = await run(getPeerBenchmark);
    expect(r.hasData).toBe(false); expect(r.incomeKnown).toBe(false);
  });

  it('asks for expenses when there are none', async () => {
    peerDb({ monthly: 80000, income90: 240000 });
    expect((await run(getPeerBenchmark)).hasData).toBe(false);
  });

  it('does not double count savings transfers', async () => {
    peerDb({ monthly: 100000, income90: 300000, expenses: [exp('Savings', 40000, 5), exp('Savings', 40000, 35), exp('Savings', 40000, 65), exp('Bills', 12000, 8), exp('Food', 8000, 9)] });
    const r = await run(getPeerBenchmark);
    expect(row(r, 'Savings').userPct).toBe(93);        // (300000 - 20000 living) / 300000
  });

  it('shows 0% saved when spending is above income', async () => {
    peerDb({ monthly: 50000, income90: 150000, expenses: [exp('Shopping', 200000, 5)] });
    expect(row(await run(getPeerBenchmark), 'Savings').userPct).toBe(0);
  });

  it.each(['abc', '9999', '-1', '0', '1.5', ''])('survives tierId=%s', async (tierId) => {
    peerDb({ monthly: 80000, income90: 240000, expenses: [exp('Food', 900, 3)] });
    const r = await run(getPeerBenchmark, { query: { tierId } });
    expect(r.hasData).toBe(true); expect(r.activeTier.id).toBeTruthy();
  });

  it('makes no official-statistics claims', async () => {
    peerDb({ monthly: 80000, income90: 240000, expenses: [exp('Food', 900, 3)] });
    expect(JSON.stringify(await run(getPeerBenchmark))).not.toMatch(/MoSPI|RBI|verified|macroeconomic/i);
  });
});

// Health score: pure maths (the figures come from services/money.js, tested in money.test.js)
const { healthScoreFrom } = await import('../services/money.js');
const fig = (o) => ({ income: 0, living: 0, saved: 0, budgetRows: [], spendingRows: [], ...o });

describe('Health score', () => {
  it('is 0 with nothing recorded (no free points)', () => {
    const r = healthScoreFrom(fig({ budgetRows: [{ category_id: 1, category_name: 'Food', amount: 5000 }] }));
    expect(r.score).toBe(0); expect(r.hasData).toBe(false);
  });
  it('gives no discipline points for spending without any income', () => {
    expect(healthScoreFrom(fig({ living: 2000 })).breakdown.discipline).toBe(0);
  });
  it('rewards a healthy month', () => {
    const r = healthScoreFrom(fig({ income: 100000, living: 50000, saved: 30000, budgetRows: [{ category_id: 1, category_name: 'Food', amount: 20000 }], spendingRows: [{ category_id: 1, spent: 15000 }] }));
    expect(r.score).toBeGreaterThanOrEqual(90);
  });
  it('never counts Savings or Investments as over budget', () => {
    const r = healthScoreFrom(fig({ income: 100000, living: 10000, saved: 30000, budgetRows: [{ category_id: 9, category_name: 'Savings', amount: 5000 }], spendingRows: [{ category_id: 9, spent: 30000 }] }));
    expect(r.breakdown.adherence).toBe(0);                       // no living budgets: nothing to adhere to
    expect(r.score).toBe(40 + 20);
  });
});
