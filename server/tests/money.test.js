import { describe, it, expect, vi } from 'vitest';

// The one source of truth for "spending vs saving": test it with the real SQL answers it relies on.
vi.mock('../config/db.js', () => ({ pool: { query: vi.fn() } }));
const { monthFigures, isTransfer, previousMonth, daysInMonth, currentMonth } = await import('../services/money.js');

const db = (rowsBy) => ({ query: async (sql) => {
  const s = sql.replace(/\s+/g, ' ');
  if (/FROM incomes/.test(s)) return { rows: [{ total: rowsBy.income }] };
  if (/FILTER/.test(s)) return { rows: [{ living: rowsBy.living, saved: rowsBy.saved }] };
  if (/FROM categories c LEFT JOIN/.test(s)) return { rows: rowsBy.spending || [] };
  if (/FROM budgets b/.test(s)) return { rows: rowsBy.budgets || [] };
  return { rows: [] };
} });

describe('money rules', () => {
  it('Savings and Investments are transfers, everything else is spending', () => {
    for (const n of ['Savings', 'savings', 'INVESTMENTS', 'Investments']) expect(isTransfer(n)).toBe(true);
    for (const n of ['Food', 'Bills', 'Transport', 'Shopping', 'Entertainment', '', null, undefined]) expect(isTransfer(n)).toBe(false);
  });
  it('remaining = income - living - saved', async () => {
    const f = await monthFigures(1, { month: 11, year: 2026 }, db({ income: '100000', living: '20000', saved: '30000' }));
    expect(f.income).toBe(100000); expect(f.living).toBe(20000); expect(f.saved).toBe(30000); expect(f.remaining).toBe(50000);
  });
  it('can go negative (overspent) and never returns NaN', async () => {
    const f = await monthFigures(1, { month: 11, year: 2026 }, db({ income: '1000', living: '5000', saved: null }));
    expect(f.remaining).toBe(-4000); expect(Number.isFinite(f.saved)).toBe(true);
  });
  it('month helpers handle January and leap years', () => {
    expect(previousMonth({ month: 1, year: 2026 })).toEqual({ month: 12, year: 2025 });
    expect(previousMonth({ month: 5, year: 2026 })).toEqual({ month: 4, year: 2026 });
    expect(daysInMonth({ month: 2, year: 2028 })).toBe(29); expect(daysInMonth({ month: 2, year: 2026 })).toBe(28);
    expect(currentMonth(new Date(2026, 10, 22))).toEqual({ month: 11, year: 2026 });
  });
});
