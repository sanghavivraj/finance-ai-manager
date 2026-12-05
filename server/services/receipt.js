// Reads a receipt photo with Gemini. Shared by the web "scan receipt" button and the Telegram bot,
// so both use the same rules and the same checks.
import { callGemini, extractJSON, visionModels } from '../ai/geminiClient.js';
import { parseAmount, parseDate } from '../utils/validate.js';

// The exact prompt the web receipt scan has always used (tested); now shared with the Telegram bot.
export const RECEIPT_PROMPT = `You are a financial receipt parser. Extract expense information from this image.
CATEGORIZATION RULES:
- "Bills": MUST be used for utility bills (electricity, water, wifi, recharge, rent, maintenance) AND ALL charitable donations, temple trusts, church/mosque donations, religious funds (Daan, Puja, Prabhavna, Sadharan Fund, Sangh receipts), trust payments, and NGO contributions. ALWAYS map donation receipts and religious trusts to "Bills", NEVER "Savings".
- "Savings": MUST ONLY be used when the user explicitly saves or transfers money into their personal bank savings, emergency fund, fixed deposit (FD), recurring deposit (RD), or wealth goal. NEVER map merchant receipts, temple funds, or donation receipts to "Savings".
- "Transport": MUST be used for ALL vehicle fuel, gas, petrol, diesel, CNG, EV charging, fuel stations, petrol pumps, cabs (Uber, Ola, Rapido), trains, flights, metro, bus, parking, and tolls.
- "Shopping": MUST be used for clothes, fashion brands (Zara, H&M, Nike, Uniqlo, Myntra, Amazon, Flipkart, Westside, Snitch, etc.), shoes, electronics, apparel, e-commerce, and retail stores.
- "Food": Groceries, dining, cafes, restaurants, Swiggy, Zomato, food items, drinks, snacks.
- "Entertainment": Movies, streaming, events, gaming.
- Pharmacy, gym, medicines, hospital and doctor visits go under "Bills" (there is no separate Health category).

Return ONLY a raw, valid JSON object (no markdown, no codeblock) with these exact keys:
{
  "amount": number (total transaction amount),
  "category": string (must be one of: Food, Shopping, Transport, Bills, Entertainment, Savings, Investments),
  "merchant": string or null (store, trust, or vendor name e.g. "Shell", "Zara", "McDonald's"),
  "note": string (short summary of items or description),
  "date": string (YYYY-MM-DD or today's date)
}`;


const PLACEHOLDER = new Set(['N/A', 'Receipt OCR', 'Scanned Receipt', '']);

/**
 * Photo (base64) -> { amount, categoryName, merchant, note, date, raw }.
 * Throws an Error with .status 422 when no clear total is found. `call` can be swapped in tests.
 */
export async function readReceipt(imageBase64, mimeType = 'image/jpeg', { call = callGemini } = {}) {
  const raw = await call(RECEIPT_PROMPT, { timeoutMs: 20000, perModelMs: 15000, models: visionModels('receipt'), parts: [{ inlineData: { mimeType, data: imageBase64 } }] });
  const parsed = extractJSON(raw) || {};
  const amount = parseAmount(parsed.amount);
  if (amount === null) { const e = new Error('Could not clearly identify the total amount on that receipt.'); e.status = 422; throw e; }
  const merchant = typeof parsed.merchant === 'string' && !PLACEHOLDER.has(parsed.merchant.trim()) ? parsed.merchant.trim().slice(0, 120) : null;
  const categoryName = typeof parsed.category === 'string' && parsed.category.trim() ? parsed.category.trim() : 'Shopping';
  const note = typeof parsed.note === 'string' && !PLACEHOLDER.has(parsed.note.trim()) ? parsed.note.trim().slice(0, 255) : (merchant || categoryName);
  const date = parsed.date && parseDate(parsed.date) ? String(parsed.date).slice(0, 10) : new Date().toISOString().slice(0, 10);   // a made-up or future date is ignored
  return { amount, categoryName, merchant, note, date, raw: parsed };
}
