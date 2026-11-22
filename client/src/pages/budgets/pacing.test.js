import { describe, it, expect } from 'vitest';
import { computePacingMetrics, computePurchaseMetrics } from './pacing.js';

const b = (name, amount, spent) => ({ category_name: name, amount, spent });
const midMonth = new Date(2026, 5, 15); // 15 June 2026 (30-day month)

describe('computePacingMetrics', () => {
  it('excludes Savings/Investments from burn (living budgets only)', () => {
    const m = computePacingMetrics([b('Food', 10000, 5000), b('Savings', 20000, 20000)], midMonth);
    expect(m.totalBudget).toBe(10000);
    expect(m.totalSpent).toBe(5000);
    expect(m.budgetUsagePercent).toBeCloseTo(50);
    expect(m.totalAllocated).toBe(30000);
  });

  it('reports "No budget set" instead of fake healthy pacing when there are no budgets', () => {
    const m = computePacingMetrics([], midMonth);
    expect(m.burnStatus.label).toBe('No budget set');
  });

  it('flags a critical burn when spending is far ahead of the calendar', () => {
    const m = computePacingMetrics([b('Food', 10000, 9500)], midMonth);
    expect(m.burnStatus.severity).toBe('critical');
  });

  it('never returns NaN for empty/zero data', () => {
    const m = computePacingMetrics([b('Food', 0, 0)], midMonth);
    for (const v of [m.budgetUsagePercent, m.zeroGuiltPool, m.zeroGuiltDailyVelocity, m.zeroGuiltUsagePercent]) {
      expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe('computePurchaseMetrics', () => {
  it('returns null without a simulation result', () => {
    expect(computePurchaseMetrics(null, 1)).toBeNull();
  });

  it('marks a purchase larger than the safe pool as critical', () => {
    const m = computePurchaseMetrics({ amount: 50000, zeroGuiltPool: 8000 }, 1);
    expect(m.severity).toBe('critical');
    expect(m.shortfall).toBe(42000);
  });

  it('splitting over months lowers the monthly cost', () => {
    const m = computePurchaseMetrics({ amount: 12000, zeroGuiltPool: 5000 }, 4);
    expect(m.monthlyCost).toBe(3000);
    expect(m.isSplit).toBe(true);
    expect(m.severity).not.toBe('critical');
  });
});
