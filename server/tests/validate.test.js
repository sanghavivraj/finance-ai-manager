import { describe, it, expect } from 'vitest';
import { parseAmount, parseDate } from '../utils/validate.js';

describe('parseAmount', () => {
  it('accepts normal amounts', () => {
    expect(parseAmount(250)).toBe(250);
    expect(parseAmount('99.50')).toBe(99.5);
  });
  it('rejects bad amounts', () => {
    for (const v of ['abc', '', '0', 0, -5, '-5', '12abc', NaN, Infinity, null, undefined, 2e9, '1.234', {}]) {
      expect(parseAmount(v)).toBeNull();
    }
  });
});

describe('parseDate', () => {
  it('accepts today and past, rejects junk and far future', () => {
    expect(parseDate('2024-01-05')).toBeInstanceOf(Date);
    expect(parseDate('not a date')).toBeNull();
    expect(parseDate('2999-01-01')).toBeNull();
    expect(parseDate('2999-01-01', { allowFuture: true })).toBeInstanceOf(Date);
  });
});
