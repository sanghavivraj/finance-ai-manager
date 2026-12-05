import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';

// Read JWT_SECRET at request time (after dotenv has loaded), not at module evaluation time.
// Module-level throws fire before dotenv.config() runs in ES modules.
const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set in environment variables.');
  return secret;
};

/**
 * Login check. A token is valid only while (a) its signature and expiry are good, (b) the account still exists
 * and (c) its version number still matches users.token_version. "Sign out everywhere" and a password reset
 * bump that number, which instantly cancels every older token.
 */
/** The same check for non-HTTP connections (the live voice WebSocket). Returns the user or null. */
export async function userFromToken(token) {
  if (typeof token !== 'string' || !token) return null;
  let decoded;
  try { decoded = jwt.verify(token, getJwtSecret()); } catch { return null; }
  const { rows } = await pool.query('SELECT token_version FROM users WHERE id=$1', [decoded.id]);
  if (!rows[0] || (decoded.tv ?? 0) !== (rows[0].token_version ?? 0)) return null;
  return decoded;
}

export const auth = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  let decoded;
  try {
    decoded = jwt.verify(token, getJwtSecret());
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
  try {
    const { rows } = await pool.query('SELECT token_version FROM users WHERE id=$1', [decoded.id]);
    if (!rows[0]) return res.status(401).json({ error: 'Invalid token' });
    if ((decoded.tv ?? 0) !== (rows[0].token_version ?? 0)) return res.status(401).json({ error: 'Session expired. Please log in again.' });
    req.user = decoded;
    next();
  } catch (e) {
    next(e);
  }
};

export const authenticateToken = auth;
export default auth;
