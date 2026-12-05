// Small helpers used everywhere on the server. One place, so every screen and message formats money the same way.

/** Any value -> a number; anything that is not a finite number becomes 0. */
export const toNumber = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };

/** Round to paise (2 decimals). Anything that is not a number becomes 0. */
export const round2 = (v) => Math.round(toNumber(v) * 100) / 100;

/** ₹ with Indian grouping, whole rupees: 123456.7 -> "₹1,23,457". */
export const inr = (v) => '₹' + Math.round(toNumber(v)).toLocaleString('en-IN');

/** ₹ with Indian grouping, keeping paise when there are any: 450.5 -> "₹450.5". */
export const inrExact = (v) => '₹' + toNumber(v).toLocaleString('en-IN');

/** A date (or date string) -> "YYYY-MM-DD". */
export const isoDate = (d) => new Date(d).toISOString().slice(0, 10);
