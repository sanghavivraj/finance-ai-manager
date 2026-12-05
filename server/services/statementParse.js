// Turns bank data into clean rows: { date: 'YYYY-MM-DD', amount, direction: 'out'|'in', description, merchant, balance, check }.
// Sources: a bank statement CSV, pasted bank/UPI SMS alerts, or rows that Gemini read from a passbook photo or PDF.
// Account numbers and long reference numbers are masked before anything is shown or saved.

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');

/** "1234567890123" -> "XXXX0123". Keeps short numbers (amounts, dates) as they are. */
export const maskNumbers = (text) => String(text ?? '').replace(/\b(?:[Xx*]*\d){9,}\b/g, (m) => `XXXX${m.replace(/\D/g, '').slice(-4)}`);

/** Indian bank dates: 05/12/2026, 05-12-26, 2026-12-05, 05 Dec 2026, 05Dec26, 5-Dec-2026. Returns 'YYYY-MM-DD' or null. */
export function parseBankDate(s, now = new Date()) {
  const t = String(s ?? '').trim();
  let d, m, y;
  let r = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (r) [y, m, d] = [+r[1], +r[2], +r[3]];
  else if ((r = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) [d, m, y] = [+r[1], +r[2], +r[3]];
  else if ((r = t.match(/^(\d{1,2})[\s\-/.]?([A-Za-z]{3,4})[A-Za-z]*[\s\-/.,]*(\d{2,4})?/)) && MONTHS[r[2].toLowerCase()]) [d, m, y] = [+r[1], MONTHS[r[2].toLowerCase()], r[3] ? +r[3] : now.getFullYear()];
  else return null;
  if (y < 100) y += 2000;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= now.getFullYear() + 1)) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCDate() !== d) return null;                                  // 31 Feb etc.
  if (date.getTime() > now.getTime() + 2 * 864e5) return null;                // no future transactions
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** "1,23,456.50" / "₹450" / "Rs.450.00 Dr" -> 123456.5. Returns null when it is not a positive amount. */
export function parseMoney(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
  const s = String(v ?? '').replace(/₹|rs\.?|inr|,|\s/gi, '').replace(/(cr|dr)$/i, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(parseFloat(s) * 100) / 100;
  return n > 0 && n < 1e9 ? n : null;
}

const NOISE = new Set(['upi', 'dr', 'cr', 'imps', 'neft', 'rtgs', 'pos', 'ach', 'nach', 'ecs', 'mb', 'ib', 'inb', 'ft', 'trf', 'transfer', 'to', 'from', 'by', 'payment',
  'paid', 'p2a', 'p2m', 'txn', 'ref', 'no', 'via', 'bil', 'billpay', 'onl', 'atw', 'atm', 'cash', 'withdrawal', 'deposit', 'yesb', 'hdfc', 'icic', 'sbin', 'utib', 'kkbk',
  'pytm', 'ybl', 'okaxis', 'oksbi', 'okhdfcbank', 'okicici', 'axl', 'ibl', 'apl', 'paytm', 'gpay', 'phonepe', 'debit', 'credit', 'card', 'info', 'na']);
/** Best-effort merchant name from a bank narration: "UPI/DR/4123.../SWIGGY/YESB/swiggy@ybl" -> "Swiggy". */
export function guessMerchant(desc) {
  const text = String(desc ?? '');
  const vpa = text.match(/([a-z][a-z0-9._-]{2,})@[a-z]+/i);
  const parts = text.split(/[/|:\-@]+|\s{2,}/).map((p) => p.trim()).filter(Boolean);
  for (const p of parts) {
    const words = p.split(/\s+/).filter((w) => /[a-z]{3,}/i.test(w) && !NOISE.has(w.toLowerCase()) && !/\d{4,}/.test(w));
    if (words.length && !NOISE.has(p.toLowerCase())) return words.slice(0, 3).join(' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\B\w+/g, (w) => w.toLowerCase()).slice(0, 60);
  }
  if (vpa) return vpa[1].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 60);
  return null;
}

function row(date, amount, direction, description, balance = null) {
  const desc = maskNumbers(String(description ?? '').replace(/\s+/g, ' ').trim()).slice(0, 160);
  return { date, amount, direction, description: desc, merchant: guessMerchant(desc), balance: balance ?? null, check: null };
}

// ---------- CSV ----------
function splitCsvLine(line, sep) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (ch === sep && !q) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim()); return out;
}
/** Statement CSV from any Indian bank: finds the header row and the date / description / debit / credit / amount columns. */
export function parseStatementCSV(text, now = new Date()) {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n').filter((l) => l.trim());
  const sep = (lines.slice(0, 20).join('\n').match(/;/g) || []).length > (lines.slice(0, 20).join('\n').match(/,/g) || []).length ? ';' : lines[0]?.includes('\t') ? '\t' : ',';
  const find = (cells, re) => cells.findIndex((c) => re.test(c.toLowerCase()));
  let h = -1, col = {};
  for (let i = 0; i < Math.min(lines.length, 40); i++) {
    const cells = splitCsvLine(lines[i], sep);
    const date = find(cells, /^(txn |transaction |value |tran )?date$|^date/);
    const desc = find(cells, /narration|description|particulars|remarks|details/);
    if (date >= 0 && desc >= 0) {
      col = { date, desc, debit: find(cells, /withdrawal|debit|dr\.? ?amount|^dr$|paid out/), credit: find(cells, /deposit|credit|cr\.? ?amount|^cr$|paid in/),
        amount: find(cells, /^amount|txn amount|transaction amount/), type: find(cells, /^(dr ?\/ ?cr|cr ?\/ ?dr|type|txn type)$/), balance: find(cells, /balance/) };
      h = i; break;
    }
  }
  if (h < 0) return { rows: [], skipped: lines.length, error: 'Could not find the date and description columns in this file.' };
  const rows = []; let skipped = 0;
  for (const line of lines.slice(h + 1)) {
    const c = splitCsvLine(line, sep);
    const date = parseBankDate(c[col.date], now);
    let debit = col.debit >= 0 ? parseMoney(c[col.debit]) : null, credit = col.credit >= 0 ? parseMoney(c[col.credit]) : null;
    if (!debit && !credit && col.amount >= 0) {
      const amt = parseMoney(c[col.amount]); const kind = `${c[col.type] ?? ''} ${c[col.amount] ?? ''}`.toLowerCase();
      if (amt) { if (/\bcr\b|credit/.test(kind)) credit = amt; else debit = amt; }
    }
    if (!date || (!debit && !credit)) { skipped++; continue; }
    rows.push(row(date, debit || credit, debit ? 'out' : 'in', c[col.desc], col.balance >= 0 ? parseMoney(c[col.balance]) : null));
  }
  return { rows: checkBalances(rows), skipped };
}

// ---------- SMS / UPI alerts ----------
// word boundaries matter: "INFOSYS LIMITED" is a salary, "credit limit" is not a transaction (found in the real-data test)
const NOT_A_TXN = /\botp\b|one time password|will be debited|\bis due\b|\bdue on\b|collect request|requested money|request of|pre-?approved|\boffers?\b|\bfailed\b|\bdeclined\b|unsuccessful|\b(credit|card|spend|daily|transaction) limit\b|\blimit (exceeded|reached|increased)\b/i;
/** One bank or UPI alert -> a row, or null when it is not a completed transaction. */
export function parseBankSms(sms, now = new Date()) {
  const t = String(sms ?? '').replace(/\s+/g, ' ').trim();
  if (!t || NOT_A_TXN.test(t)) return null;
  const out = /\b(debited|spent|sent|paid|withdrawn|debit|purchase|transferred)\b/i.test(t), inn = /\b(credited|received|deposited|credit|refund(ed)?|reversed)\b/i.test(t);
  if (!out && !inn) return null;
  const amtM = t.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);
  const amount = amtM ? parseMoney(amtM[1]) : null;
  if (!amount) return null;
  // the word that comes first decides the direction ("credited ... debited from" is rare; "debited ... credited to X" means out)
  const firstOut = t.search(/\b(debited|spent|sent|paid|withdrawn|debit|purchase|transferred)\b/i), firstIn = t.search(/\b(credited|received|deposited|credit|refund(ed)?|reversed)\b/i);
  const direction = out && (!inn || (firstOut >= 0 && firstOut < firstIn)) ? 'out' : 'in';
  const dateM = t.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[\s-]?[A-Za-z]{3}[\s-]?\d{2,4})\b/);
  const date = (dateM && parseBankDate(dateM[1], now)) || parseBankDate(now.toISOString().slice(0, 10), now);
  // who: for money out look at "to/at/towards" first, for money in "from/by" first; skip "your a/c", amounts and card words
  const words = direction === 'out' ? ['to', 'at', 'towards', 'info:?', 'by', 'from'] : ['from', 'by', 'info:?', 'to', 'at'];
  const BAD = /^(your\b|a\/c\b|ac\b|acct\b|account\b|card\b|bank\b|rs\.?\s*\d|rs\b|inr\b|₹|\d|xx|\*)/i;
  let description = null;
  for (const w of words) {
    const re = new RegExp(`\\b${w}\\s+(?:vpa\\s+)?([A-Za-z0-9@._&' -]{3,60}?)(?=\\s+(?:on|ref|upi|avl|avbl|bal|via|for|is|has|\\(|-\\s)|[.,;]|$)`, 'gi');
    for (const m of t.matchAll(re)) { if (!BAD.test(m[1].trim())) { description = m[1].trim(); break; } }
    if (description) break;
  }
  // "... debited for Rs 649 on 02-Dec; ZOMATO credited." -> the payee is named before "credited"
  if (!description && direction === 'out') { const m = t.match(/[;.]\s*([A-Za-z][A-Za-z0-9 &._-]{2,40}?)\s+credited\b/i); if (m && !BAD.test(m[1])) description = m[1].trim(); }
  if (!description) description = t;
  return row(date, amount, direction, description, null);
}
/** Many pasted messages: one per blank-line block, or one per line when every line is its own alert. */
export function parseSmsBatch(text, now = new Date()) {
  const raw = String(text ?? '').replace(/\r/g, '');
  let parts = raw.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 1) { const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean); if (lines.length > 1 && lines.every((l) => /(?:rs\.?|inr|₹)\s*[\d,]/i.test(l))) parts = lines; }
  const rows = []; let skipped = 0;
  for (const p of parts.slice(0, 300)) { const r = parseBankSms(p, now); if (r) rows.push(r); else skipped++; }
  return { rows, skipped };
}
export const looksLikeBankSms = (text) => /(?:rs\.?|inr|₹)\s*[\d,]+/i.test(text) && /\b(debited|credited|spent|received|sent|withdrawn|a\/c|acct|account|upi)\b/i.test(text);

// ---------- rows read by the AI from a photo or PDF ----------
/** Validates what Gemini returned. Anything that is not a clean row is dropped, never guessed. */
export function rowsFromAI(parsed, now = new Date()) {
  const list = Array.isArray(parsed?.rows) ? parsed.rows.slice(0, 500) : [];
  const rows = []; let skipped = 0;
  for (const r of list) {
    const date = parseBankDate(r?.date, now), debit = parseMoney(r?.debit), credit = parseMoney(r?.credit);
    if (!date || (!debit === !credit)) { skipped++; continue; }                 // needs exactly one of debit / credit
    rows.push(row(date, debit || credit, debit ? 'out' : 'in', r?.description, parseMoney(r?.balance)));
  }
  return { rows: checkBalances(rows), skipped };
}

/** If the statement shows running balances, check each row adds up; a row that does not is marked for a second look. */
export function checkBalances(rows) {
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    if (a.balance == null || b.balance == null) continue;
    const expected = Math.round((a.balance + (b.direction === 'in' ? b.amount : -b.amount)) * 100) / 100;
    const reversed = Math.round((a.balance - (a.direction === 'in' ? a.amount : -a.amount)) * 100) / 100;   // newest-first statements
    if (Math.abs(expected - b.balance) > 1 && Math.abs(reversed - b.balance) > 1) b.check = 'The balance on this line does not add up. Please check the amount.';
  }
  return rows;
}
