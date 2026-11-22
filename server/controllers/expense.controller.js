import { pool, withTx } from '../config/db.js';
import { parseAmount, parseDate, AMOUNT_ERROR } from '../utils/validate.js';
import { createExpense, isAssetName, resolveGoalId, adjustGoal, createVaultGoal } from '../services/ledger.js';
import { rememberMerchant, suggestCategory } from '../services/merchantMemory.js';
import { autoRebalance } from '../ai/budgetEngine.js';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

let _ai = null;
function getAI() {
  if (!_ai && process.env.GEMINI_API_KEY) {
    _ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return _ai;
}

async function callGemini(contents) {
  const ai = getAI();
  if (!ai) throw new Error('GEMINI_API_KEY is not configured on server.');
  const models = process.env.GEMINI_MODELS
    ? process.env.GEMINI_MODELS.split(',').map(m => m.trim()).filter(Boolean)
    : ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash'];
  let lastErr = null;
  for (const model of models) {
    try {
      const res = await ai.models.generateContent({ model, contents });
      return res;
    } catch (e) {
      console.warn(`⚠️ Model ${model} failed in web OCR: ${e.message}. Trying next fallback...`);
      lastErr = e;
    }
  }
  throw lastErr;
}

function sanitizeAndParseJson(text) {
  if (!text) return {};
  let cleaned = String(text).replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.substring(firstBrace, lastBrace + 1);
  }
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    console.warn('⚠️ OCR JSON parse warning:', err.message);
    return {};
  }
}

export const scanReceipt = async (req, res, next) => {
  try {
    const { imageBase64, mimeType = 'image/jpeg' } = req.body;

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'Image data is required.' });
    }
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/heic'].includes(mimeType)) {
      return res.status(400).json({ error: 'Please upload a JPG, PNG or WebP photo.' });
    }
    if (imageBase64.length > 8 * 1024 * 1024) {
      return res.status(413).json({ error: 'That photo is too large. Please use a smaller one.' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: 'Receipt scanning is not set up on this server.' });
    }

    const prompt = `You are a financial receipt parser. Extract expense information from this image.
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

    const geminiRes = await callGemini([
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: mimeType || 'image/jpeg', data: imageBase64 } },
          { text: prompt }
        ]
      }
    ]);

    const rawText = geminiRes.text || geminiRes.response?.text() || '{}';
    const parsed = sanitizeAndParseJson(rawText);

    const amount = parseAmount(parsed.amount);
    if (amount === null) {
      return res.status(422).json({ error: 'Could not clearly identify total amount from receipt photo.' });
    }
    const categoryName = parsed.category || 'Shopping';
    const merchant = parsed.merchant && parsed.merchant !== 'N/A' && parsed.merchant !== 'Receipt OCR' ? parsed.merchant : null;
    const note = parsed.note && parsed.note !== 'Scanned Receipt' ? parsed.note : (merchant || categoryName);
    // The model sometimes invents a date: only trust a real, non-future one
    const parsedDate = parsed.date ? parseDate(parsed.date) : null;
    const date = parsedDate ? String(parsed.date).slice(0, 10) : new Date().toISOString().split('T')[0];

    // Find category ID
    const { rows: categories } = await pool.query(
      `SELECT c.id, c.name FROM categories c
       WHERE NOT EXISTS (SELECT 1 FROM user_disabled_categories udc WHERE udc.user_id = $1 AND udc.category_id = c.id)`,
      [req.user.id]
    );
    let matchedCat = categories.find(c => c.name.toLowerCase() === categoryName.toLowerCase());
    // What this user has done before with this merchant beats the AI's guess
    const learned = merchant ? await suggestCategory(req.user.id, merchant) : null;
    if (learned) matchedCat = categories.find(c => c.id === learned.category_id) || matchedCat;
    if (!matchedCat) {
      matchedCat = categories.find(c => c.name.toLowerCase() === 'shopping') || categories[0];
    }

    res.json({
      amount,
      category: matchedCat.name,
      category_id: matchedCat.id,
      merchant,
      description: note,
      date,
      raw: parsed,
    });
  } catch (err) {
    console.error('Scan receipt controller error:', err);
    res.status(503).json({ error: 'Could not read that receipt right now. Please try again or enter it by hand.' });
  }
};


export const add = async (req, res, next) => {
  try {
    const { warning } = await createExpense(req.user.id, req.body);
    res.json({ success: true, warning });
  } catch (e) { next(e); }
};

export const list = async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 1000, 1), 2000);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    const { rows } = await pool.query(
      `SELECT e.*, c.name as category_name, c.icon FROM expenses e
       JOIN categories c ON c.id=e.category_id
       WHERE e.user_id=$1 AND NOT EXISTS (SELECT 1 FROM user_disabled_categories udc WHERE udc.user_id = $1 AND udc.category_id = c.id)
       ORDER BY e.date DESC, e.id DESC LIMIT $2 OFFSET $3`,
      [req.user.id, limit, offset]
    );
    res.json(rows);
  } catch (e) { next(e); }
};

export const getByCategory = async (req, res, next) => {
  try {
    const { categoryId } = req.params;
    const { rows } = await pool.query(
      `SELECT 
         COALESCE(merchant, 'General / Other') as merchant, 
         SUM(amount) as total, 
         COUNT(*) as transaction_count,
         MAX(date) as last_date
       FROM expenses 
       WHERE user_id=$1 AND category_id=$2 
       GROUP BY merchant 
       ORDER BY total DESC`,
      [req.user.id, categoryId]
    );
    res.json(rows);
  } catch (e) { next(e); }
};

export const remove = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const found = await withTx(async (c) => {
      const { rows } = await c.query(
        `SELECT e.*, c.name as category_name FROM expenses e
         JOIN categories c ON c.id = e.category_id
         WHERE e.id=$1 AND e.user_id=$2 FOR UPDATE OF e`,
        [req.params.id, userId]
      );
      const exp = rows[0];
      if (!exp) return false;
      if (isAssetName(exp.category_name)) {
        const goalId = exp.goal_id ?? await resolveGoalId(c, userId, null);
        if (goalId) await adjustGoal(c, goalId, -parseFloat(exp.amount));
      }
      await c.query(`DELETE FROM expenses WHERE id=$1 AND user_id=$2`, [req.params.id, userId]);
      return true;
    });
    if (!found) return res.status(404).json({ error: 'Expense not found' });
    res.json({ success: true });
  } catch (e) { next(e); }
};

export const update = async (req, res, next) => {
  try {
    const { category_id, amount, description, date, merchant, item_name, payment_method, mood } = req.body;
    const userId = req.user.id;
    const newAmount = parseAmount(amount);
    if (newAmount === null) return res.status(400).json({ error: AMOUNT_ERROR });
    if (!Number.isInteger(Number(category_id))) return res.status(400).json({ error: 'A valid category is required' });
    if (!date || !parseDate(date)) return res.status(400).json({ error: 'Invalid or future date' });

    const found = await withTx(async (c) => {
      const { rows } = await c.query(
        `SELECT e.*, c.name as category_name FROM expenses e
         JOIN categories c ON c.id = e.category_id
         WHERE e.id=$1 AND e.user_id=$2 FOR UPDATE OF e`,
        [req.params.id, userId]
      );
      const old = rows[0];
      if (!old) return false;

      const { rows: nc } = await c.query(`SELECT name FROM categories WHERE id=$1`, [category_id]);
      if (!nc[0]) { const e = new Error('Unknown category'); e.status = 400; throw e; }
      const oldIsAsset = isAssetName(old.category_name);
      const newIsAsset = isAssetName(nc[0].name);
      const oldAmount = parseFloat(old.amount);

      // Settle the goal the old row fed, then the goal the new row feeds
      let newGoalId = null;
      if (oldIsAsset && newIsAsset) {
        newGoalId = old.goal_id ?? await resolveGoalId(c, userId, null);
        if (newGoalId) await adjustGoal(c, newGoalId, newAmount - oldAmount);
      } else if (oldIsAsset) {
        const g = old.goal_id ?? await resolveGoalId(c, userId, null);
        if (g) await adjustGoal(c, g, -oldAmount);
      } else if (newIsAsset) {
        newGoalId = await resolveGoalId(c, userId, null);
        if (newGoalId === null) newGoalId = await createVaultGoal(c, userId, 0);
        await adjustGoal(c, newGoalId, newAmount);
      }

      await c.query(
        `UPDATE expenses
         SET category_id=$1, amount=$2, description=$3, date=$4, merchant=$5, item_name=$6, payment_method=$7, mood=$8, goal_id=$9
         WHERE id=$10 AND user_id=$11`,
        [category_id, newAmount, description, date, merchant, item_name, payment_method, mood, newIsAsset ? newGoalId : null, req.params.id, userId]
      );
      // A manual category change is the strongest hint about this merchant: remember it
      if (String(old.category_id) !== String(category_id)) await rememberMerchant(c, userId, merchant || old.merchant, category_id, { corrected: true });
      return true;
    });

    if (!found) return res.status(404).json({ error: 'Expense not found' });
    res.json({ success: true });
  } catch (e) { next(e); }
};

// GET /expenses/suggest?merchant=Zomato -> the category this user usually files that merchant under
export const suggest = async (req, res, next) => {
  try {
    const merchant = typeof req.query.merchant === 'string' ? req.query.merchant.slice(0, 80) : '';
    res.json({ suggestion: merchant ? await suggestCategory(req.user.id, merchant) : null });
  } catch (e) { next(e); }
};
