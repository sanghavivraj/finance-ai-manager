import { pool, withTx } from '../config/db.js';
import { parseAmount, parseDate, AMOUNT_ERROR } from '../utils/validate.js';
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

    if (!imageBase64) {
      return res.status(400).json({ error: 'Image data is required.' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is missing in server configuration.' });
    }

    const prompt = `You are a financial receipt parser. Extract expense information from this image.
CATEGORIZATION RULES:
- "Bills": MUST be used for utility bills (electricity, water, wifi, recharge, rent, maintenance) AND ALL charitable donations, temple trusts, church/mosque donations, religious funds (Daan, Puja, Prabhavna, Sadharan Fund, Sangh receipts), trust payments, and NGO contributions. ALWAYS map donation receipts and religious trusts to "Bills", NEVER "Savings".
- "Savings": MUST ONLY be used when the user explicitly saves or transfers money into their personal bank savings, emergency fund, fixed deposit (FD), recurring deposit (RD), or wealth goal. NEVER map merchant receipts, temple funds, or donation receipts to "Savings".
- "Transport": MUST be used for ALL vehicle fuel, gas, petrol, diesel, CNG, EV charging, fuel stations, petrol pumps, cabs (Uber, Ola, Rapido), trains, flights, metro, bus, parking, and tolls.
- "Shopping": MUST be used for clothes, fashion brands (Zara, H&M, Nike, Uniqlo, Myntra, Amazon, Flipkart, Westside, Snitch, etc.), shoes, electronics, apparel, e-commerce, and retail stores.
- "Food": Groceries, dining, cafes, restaurants, Swiggy, Zomato, food items, drinks, snacks.
- "Entertainment": Movies, streaming, events, gaming.
- "Health": Pharmacy, gym, medicines, hospital, doctor.

Return ONLY a raw, valid JSON object (no markdown, no codeblock) with these exact keys:
{
  "amount": number (total transaction amount),
  "category": string (must be one of: Food, Shopping, Transport, Bills, Entertainment, Health, Savings, Investments),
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

    if (!parsed.amount || isNaN(parsed.amount)) {
      return res.status(422).json({ error: 'Could not clearly identify total amount from receipt photo.' });
    }

    const amount = parseFloat(parsed.amount);
    const categoryName = parsed.category || 'Shopping';
    const merchant = parsed.merchant && parsed.merchant !== 'N/A' && parsed.merchant !== 'Receipt OCR' ? parsed.merchant : null;
    const note = parsed.note && parsed.note !== 'Scanned Receipt' ? parsed.note : (merchant || categoryName);
    const date = parsed.date || new Date().toISOString().split('T')[0];

    // Find category ID
    const { rows: categories } = await pool.query(
      `SELECT c.id, c.name FROM categories c
       WHERE NOT EXISTS (SELECT 1 FROM user_disabled_categories udc WHERE udc.user_id = $1 AND udc.category_id = c.id)`,
      [req.user.id]
    );
    let matchedCat = categories.find(c => c.name.toLowerCase() === categoryName.toLowerCase());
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
    res.status(500).json({ error: err.message || 'Failed to analyze receipt.' });
  }
};


const isAssetName = (n) => ['savings', 'investments'].includes((n || '').toLowerCase());

/** The goal a savings transaction feeds: the requested goal if it is the user's, else their oldest goal. */
async function resolveGoalId(c, userId, requestedId) {
  if (requestedId != null && Number.isInteger(Number(requestedId))) {
    const { rows } = await c.query(`SELECT id FROM goals WHERE id=$1 AND user_id=$2`, [requestedId, userId]);
    if (rows[0]) return rows[0].id;
  }
  const { rows } = await c.query(`SELECT id FROM goals WHERE user_id=$1 ORDER BY created_at ASC, id ASC LIMIT 1`, [userId]);
  return rows[0]?.id ?? null;
}

async function adjustGoal(c, goalId, delta) {
  await c.query(`UPDATE goals SET current_amount = GREATEST(0, current_amount + $1) WHERE id=$2`, [delta, goalId]);
}

async function createVaultGoal(c, userId, amount) {
  const { rows } = await c.query(
    `INSERT INTO goals (user_id, name, target_amount, current_amount, icon)
     VALUES ($1, 'Emergency & Wealth Vault', 100000, $2, '🛡️') RETURNING id`,
    [userId, amount]
  );
  return rows[0].id;
}

export const add = async (req, res, next) => {
  try {
    const { category_id, amount, description, date, merchant, item_name, payment_method, mood, goal_id } = req.body;
    const userId = req.user.id;
    const numAmount = parseAmount(amount);
    if (numAmount === null) return res.status(400).json({ error: AMOUNT_ERROR });
    if (!Number.isInteger(Number(category_id))) return res.status(400).json({ error: 'A valid category is required' });
    if (date && !parseDate(date)) return res.status(400).json({ error: 'Invalid or future date' });
    const now = new Date(date || Date.now());
    const month = now.getMonth() + 1, year = now.getFullYear();

    // One transaction: expense + goal sync + budget rebalance succeed or fail together
    const warning = await withTx(async (c) => {
      const { rows: catInfo } = await c.query(`SELECT name FROM categories WHERE id=$1`, [category_id]);
      if (!catInfo[0]) { const e = new Error('Unknown category'); e.status = 400; throw e; }
      const catName = catInfo[0].name;
      const isAssetTransfer = isAssetName(catName);

      let linkedGoal = null;
      if (isAssetTransfer) {
        linkedGoal = await resolveGoalId(c, userId, goal_id);
        if (linkedGoal === null) linkedGoal = await createVaultGoal(c, userId, 0);
        await adjustGoal(c, linkedGoal, numAmount);
      }

      await c.query(
        `INSERT INTO expenses (user_id, category_id, amount, description, date, merchant, item_name, payment_method, mood, goal_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [userId, category_id, numAmount, description, date || now, merchant || null, item_name || null, payment_method || null, mood || null, linkedGoal]
      );

      if (isAssetTransfer) return null;

      const { rows: b } = await c.query(
        `SELECT * FROM budgets WHERE user_id=$1 AND category_id=$2 AND month=$3 AND year=$4`,
        [userId, category_id, month, year]
      );
      const { rows: spent } = await c.query(
        `SELECT COALESCE(SUM(amount),0) as total FROM expenses
         WHERE user_id=$1 AND category_id=$2 AND EXTRACT(MONTH FROM date)=$3 AND EXTRACT(YEAR FROM date)=$4`,
        [userId, category_id, month, year]
      );
      const budget = b[0] ? parseFloat(b[0].amount) : 0;
      const totalSpent = parseFloat(spent[0].total);
      if (!(budget > 0 && totalSpent > budget)) return null;

      const { rows: u } = await c.query(`SELECT auto_rebalance, monthly_income FROM users WHERE id=$1`, [userId]);
      if (u[0]?.auto_rebalance) {
        const { rows: all } = await c.query(
          `SELECT b.id, b.amount, c.name FROM budgets b JOIN categories c ON c.id=b.category_id
           WHERE b.user_id=$1 AND b.month=$2 AND b.year=$3`,
          [userId, month, year]
        );
        const map = Object.fromEntries(all.map(x => [x.name, parseFloat(x.amount)]));
        map[catName] = totalSpent;
        const rebalanced = autoRebalance(map, catName, parseFloat(u[0].monthly_income));
        for (const x of all) {
          const v = Number(rebalanced[x.name]);
          if (Number.isFinite(v) && v >= 0) await c.query(`UPDATE budgets SET amount=$1 WHERE id=$2`, [v, x.id]);
        }
      }
      return { over: true, budget, spent: totalSpent, category_id };
    });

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
    await withTx(async (c) => {
      const { rows } = await c.query(
        `SELECT e.*, c.name as category_name FROM expenses e
         JOIN categories c ON c.id = e.category_id
         WHERE e.id=$1 AND e.user_id=$2 FOR UPDATE OF e`,
        [req.params.id, userId]
      );
      const exp = rows[0];
      if (!exp) return;
      if (isAssetName(exp.category_name)) {
        const goalId = exp.goal_id ?? await resolveGoalId(c, userId, null);
        if (goalId) await adjustGoal(c, goalId, -parseFloat(exp.amount));
      }
      await c.query(`DELETE FROM expenses WHERE id=$1 AND user_id=$2`, [req.params.id, userId]);
    });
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
      return true;
    });

    if (!found) return res.status(404).json({ error: 'Expense not found' });
    res.json({ success: true });
  } catch (e) { next(e); }
};
