// Bank import: passbook photo, statement PDF/CSV or pasted SMS -> review -> the user applies what they choose.
import { callGemini, extractJSON, isAIConfigured } from '../ai/geminiClient.js';
import { parseStatementCSV, parseSmsBatch, rowsFromAI } from '../services/statementParse.js';
import { reconcile, applyImport } from '../services/reconcile.js';

const IMAGE = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];
const MAX_BASE64 = 8 * 1024 * 1024;

export const STATEMENT_PROMPT = `You read Indian bank passbook pages and bank statements.
Return ONLY JSON: {"rows":[{"date":"YYYY-MM-DD","description":string,"debit":number|null,"credit":number|null,"balance":number|null}]}
Rules:
- One object per transaction line, in the order printed. Skip headers, opening/closing balance lines, totals and page numbers.
- "debit" = money that left the account (withdrawal, Dr). "credit" = money that came in (deposit, Cr). Exactly one of them per row.
- Copy amounts exactly as printed (no currency signs, no commas). Copy the description/narration as printed.
- If a line is unreadable, leave it out. Never guess a number.
- The page may be photographed at an angle. Read each printed line straight across: the date, particulars, amount and balance on ONE printed line belong together. Never take a date from the line above or below.
- Use the running balance to check yourself: each balance = previous balance - withdrawal + deposit.`;
// Bank pages need the stronger vision model: in our real-photo test the lite model shifted dates by one line
// on a tilted phone photo (3/16 rows right) while flash read all 16 rows right. Override with GEMINI_VISION_MODELS.
const VISION_MODELS = () => (process.env.GEMINI_VISION_MODELS ? process.env.GEMINI_VISION_MODELS.split(',').map((m) => m.trim()).filter(Boolean) : ['gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']);

/** Read rows out of a photo or PDF with Gemini (vision). Injectable for tests. */
export async function readStatementWithAI(base64, mimeType, call = callGemini) {
  let raw;
  try { raw = await call(STATEMENT_PROMPT, { timeoutMs: 60000, perModelMs: 45000, models: VISION_MODELS(), parts: [{ inlineData: { mimeType, data: base64 } }] }); }
  catch (e) {                                                   // never pass the AI provider's raw error to the user
    console.error('Statement reading failed:', String(e?.message || e).slice(0, 300));
    const err = new Error('Could not read that file right now. Please try again, or upload a CSV.'); err.status = 503; throw err;
  }
  const parsed = extractJSON(raw);
  if (!parsed) { const e = new Error('Could not read that page. Try a clearer, straight photo in good light.'); e.status = 422; throw e; }
  return rowsFromAI(parsed);
}

const send = (res, e, next) => (e.status ? res.status(e.status).json({ error: e.message }) : next(e));

export const statement = async (req, res, next) => {
  try {
    const { fileBase64, mimeType, text } = req.body;
    let parsed;
    if (typeof text === 'string' && text.trim()) {
      if (text.length > 2_000_000) return res.status(413).json({ error: 'That file is too large.' });
      parsed = parseStatementCSV(text);
      if (parsed.error) return res.status(422).json({ error: parsed.error });
    } else {
      if (typeof fileBase64 !== 'string' || !fileBase64) return res.status(400).json({ error: 'Please choose a photo, PDF or CSV file.' });
      if (![...IMAGE, 'application/pdf'].includes(mimeType)) return res.status(400).json({ error: 'Please upload a JPG, PNG, WebP or PDF file (or a CSV).' });
      if (fileBase64.length > MAX_BASE64) return res.status(413).json({ error: 'That file is too large. Please use one under 6 MB.' });
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(fileBase64.replace(/\s/g, ''))) return res.status(400).json({ error: 'That file could not be read. Please choose it again.' });
      if (!isAIConfigured()) return res.status(503).json({ error: 'Reading photos and PDFs is not set up on this server. You can still upload a CSV.' });
      parsed = await readStatementWithAI(fileBase64, mimeType);
    }
    if (!parsed.rows.length) return res.status(422).json({ error: 'No transactions were found in that file.' });
    // the photo/PDF itself is never stored: only the review goes back to the user
    res.json({ ...(await reconcile(req.user.id, parsed.rows, { source: text ? 'csv' : mimeType === 'application/pdf' ? 'pdf' : 'photo' })), unreadable: parsed.skipped });
  } catch (e) { send(res, e, next); }
};

export const sms = async (req, res, next) => {
  try {
    const { text } = req.body;
    if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: 'Paste one or more bank or UPI messages.' });
    if (text.length > 200_000) return res.status(413).json({ error: 'That is too much text at once.' });
    const parsed = parseSmsBatch(text);
    if (!parsed.rows.length) return res.status(422).json({ error: 'No completed bank transactions were found in that text.' });
    res.json({ ...(await reconcile(req.user.id, parsed.rows, { source: 'sms' })), unreadable: parsed.skipped });
  } catch (e) { send(res, e, next); }
};

export const apply = async (req, res, next) => {
  try {
    const { token, add, fix, remove } = req.body;
    if (typeof token !== 'string' || token.length > 200_000) return res.status(400).json({ error: 'This review is not valid.' });
    const arr = (v) => (Array.isArray(v) ? v.slice(0, 500) : []);
    res.json(await applyImport(req.user.id, token, { add: arr(add), fix: arr(fix), remove: arr(remove) }));
  } catch (e) { send(res, e, next); }
};
