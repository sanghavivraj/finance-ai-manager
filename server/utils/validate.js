// Shared input validation for money-related endpoints.
export const MAX_AMOUNT = 1e9;

/** Returns a finite positive number (max MAX_AMOUNT) or null. Rejects "abc", "", 0, -5, "12abc", Infinity. */
export function parseAmount(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 && value <= MAX_AMOUNT ? value : null;
  }
  if (typeof value !== 'string' || !/^\s*\d+(\.\d{1,2})?\s*$/.test(value)) return null;
  const n = parseFloat(value);
  return n > 0 && n <= MAX_AMOUNT ? n : null;
}

/** Returns a valid Date or null. Rejects unparsable dates and dates more than 1 day in the future. */
export function parseDate(value, { allowFuture = false } = {}) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return null;
  if (!allowFuture && d.getTime() > Date.now() + 24 * 3600 * 1000) return null;
  return d;
}

export const AMOUNT_ERROR = 'Amount must be a positive number (max 1,000,000,000, up to 2 decimals)';
