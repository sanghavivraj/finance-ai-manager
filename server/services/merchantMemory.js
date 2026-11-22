// "Learn from corrections": remember which category THIS user puts a merchant in.
// Every saved expense with a merchant counts as a vote; a manual category change counts as a strong vote.
import { pool } from '../config/db.js';

/** "Zomato  Ltd." -> "zomato ltd". Keeps Hindi/Gujarati letters so local shop names work too. */
export const merchantKey = (m) => String(m ?? '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ઀-૿ ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
const PLACEHOLDERS = new Set(['', 'n a', 'na', 'unknown', 'receipt ocr', 'voice entry', 'test']);

export async function rememberMerchant(db, userId, merchant, categoryId, { corrected = false } = {}) {
  const key = merchantKey(merchant);
  if (PLACEHOLDERS.has(key) || !Number.isInteger(Number(categoryId))) return;
  await db.query(
    `INSERT INTO merchant_categories (user_id, merchant_key, category_id, hits, corrected)
     VALUES ($1, $2, $3, 1, $4)
     ON CONFLICT (user_id, merchant_key, category_id)
     DO UPDATE SET hits = merchant_categories.hits + 1, corrected = merchant_categories.corrected OR EXCLUDED.corrected, updated_at = NOW()`,
    [userId, key, categoryId, corrected]
  );
}

/** The category this user most often uses for the merchant, or null when we are not sure yet. */
export async function suggestCategory(userId, merchant, db = pool) {
  const key = merchantKey(merchant);
  if (PLACEHOLDERS.has(key)) return null;
  const { rows } = await db.query(
    `SELECT m.category_id, c.name, m.hits, m.corrected, (m.hits + CASE WHEN m.corrected THEN 5 ELSE 0 END) AS score
     FROM merchant_categories m JOIN categories c ON c.id = m.category_id
     WHERE m.user_id = $1 AND m.merchant_key = $2
       AND NOT EXISTS (SELECT 1 FROM user_disabled_categories d WHERE d.user_id = $1 AND d.category_id = m.category_id)
     ORDER BY score DESC, m.updated_at DESC LIMIT 1`, [userId, key]);
  const best = rows[0];
  if (!best || Number(best.score) < 2) return null;              // one lonely entry is not a habit yet
  return { category_id: best.category_id, name: best.name, hits: Number(best.hits), corrected: best.corrected };
}
