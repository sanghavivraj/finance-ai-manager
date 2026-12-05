// Native bcrypt hashes on libuv worker threads, so a sign-up storm no longer freezes every other request.
// It reads the older bcryptjs hashes ($2a$) too, so existing passwords keep working.
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { pool } from '../config/db.js';
import bot from '../telegramBot.js';
import { sendMail } from '../utils/mailer.js';

const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set in environment variables.');
  return secret;
};


export const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;   // already validated by validation/schemas.js
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1,$2,$3) RETURNING id, name, email`,
      [name.trim(), email.trim().toLowerCase(), hash]
    );
    const token = jwt.sign({ id: rows[0].id, tv: 0 }, getJwtSecret(), { expiresIn: '7d' });
    res.json({ token, user: rows[0] });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'An account with this email already exists' });
    next(e);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    
    // Validate email
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }
    
    if (!password || typeof password !== 'string') {
      return res.status(400).json({ error: 'Password is required' });
    }
    
    const { rows } = await pool.query(`SELECT * FROM users WHERE LOWER(email)=LOWER($1)`, [email]);
    if (!rows[0]) return res.status(401).json({ error: 'Invalid credentials' });
    const ok = await bcrypt.compare(password, rows[0].password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
    const token = jwt.sign({ id: rows[0].id, tv: rows[0].token_version ?? 0 }, getJwtSecret(), { expiresIn: '7d' });
    const u = rows[0];
    // Only expose safe fields (never reset/link code hashes, telegram ids, etc.)
    const user = {
      id: u.id, name: u.name, email: u.email,
      monthly_income: u.monthly_income, auto_rebalance: u.auto_rebalance,
      telegram_linked: u.telegram_id != null,
    };
    res.json({ token, user });
  } catch (e) { next(e); }
};

export const me = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, email, monthly_income, auto_rebalance, telegram_alerts, (telegram_id IS NOT NULL) AS telegram_linked FROM users WHERE id=$1`,
      [req.user.id]
    );
    res.json(rows[0]);
  } catch (e) { next(e); }
};

export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    
    // Validate email
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }
    
    const { rows } = await pool.query(
      `SELECT id, name, email, telegram_id FROM users WHERE LOWER(email) = LOWER($1)`,
      [email]
    );

    // Same response whether or not the account exists (prevents account enumeration)
    const GENERIC = { message: 'If an account with that email exists, a 6-digit reset code has been sent to its email and linked Telegram (if any). The code is valid for 15 minutes.' };
    if (rows.length === 0) return res.json(GENERIC);

    const user = rows[0];
    const resetCode = crypto.randomInt(100000, 1000000).toString(); // CSPRNG 6-digit OTP
    const hashedCode = crypto.createHash('sha256').update(resetCode).digest('hex');
    const expires = new Date(Date.now() + 15 * 60 * 1000); // 15 mins

    await pool.query(
      `UPDATE users
       SET reset_code = $1, reset_code_expires = $2, reset_attempts = 0
       WHERE id = $3`,
      [hashedCode, expires, user.id]
    );

    // Send 6-digit OTP code via Telegram Bot if linked
    if (user.telegram_id && bot) {
      try {
        await bot.sendMessage(
          user.telegram_id,
          `🔑 *Password Reset Verification Code*\n\nHello ${user.name},\nYour 6-digit password reset OTP code is:\n\n\`${resetCode}\`\n\n*Note:* This code will expire in 15 minutes.`,
          { parse_mode: 'Markdown' }
        );
      } catch (err) {
        console.error('Telegram OTP send failed:', err.message);
      }
    }

    // Email delivery works for everyone (Telegram is optional)
    await sendMail(
      user.email,
      'Your FinanceAI password reset code',
      `Hello ${user.name},\n\nYour 6-digit password reset code is: ${resetCode}\n\nIt expires in 15 minutes. If you did not request this, you can ignore this email.`
    );

    // Dev only: print the code to the server console (never in the HTTP response)
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[DEV] Reset code for ${user.email}: ${resetCode}`);
    }
    res.json(GENERIC);
  } catch (e) {
    next(e);
  }
};

export const resetPassword = async (req, res, next) => {
  try {
    const { email, code, token, newPassword } = req.body;
    const userCode = (code || token || '').toString().trim();

    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Email is required' });
    }
    if (!/^\d{6}$/.test(userCode)) {
      return res.status(400).json({ error: 'Reset code must be a 6-digit number' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }
    if (newPassword.length > 128) {
      return res.status(400).json({ error: 'Password must be at most 128 characters' });
    }

    const { rows } = await pool.query(
      `SELECT id, reset_code, reset_code_expires, COALESCE(reset_attempts, 0) AS attempts
       FROM users WHERE LOWER(email) = LOWER($1)`,
      [email]
    );
    const user = rows[0];
    const invalid = () => res.status(400).json({ error: 'Invalid or expired reset code' });

    if (!user || !user.reset_code || new Date(user.reset_code_expires) < new Date()) return invalid();

    // Lock the code after 5 wrong guesses (brute-force protection)
    if (user.attempts >= 5) {
      await pool.query(`UPDATE users SET reset_code = NULL, reset_code_expires = NULL WHERE id = $1`, [user.id]);
      return res.status(429).json({ error: 'Too many attempts. Request a new code.' });
    }

    const hashed = crypto.createHash('sha256').update(userCode).digest('hex');
    const a = Buffer.from(hashed);
    const b = Buffer.from(user.reset_code);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      await pool.query(`UPDATE users SET reset_attempts = COALESCE(reset_attempts, 0) + 1 WHERE id = $1`, [user.id]);
      return invalid();
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await pool.query(
      `UPDATE users
       SET password_hash = $1, reset_code = NULL, reset_code_expires = NULL,
           reset_token = NULL, reset_token_expires = NULL, reset_attempts = 0,
           token_version = COALESCE(token_version, 0) + 1   -- every old login stops working
       WHERE id = $2`,
      [newHash, user.id]
    );

    res.json({ message: 'Password reset successful! You can now log in with your new password.' });
  } catch (e) {
    next(e);
  }
};

// Generate a one-time code the user sends to the Telegram bot: /link <code>
export const createTelegramLinkCode = async (req, res, next) => {
  try {
    const code = crypto.randomBytes(4).toString('hex').toUpperCase(); // 8 hex chars
    const hashed = crypto.createHash('sha256').update(code).digest('hex');
    const expires = new Date(Date.now() + 10 * 60 * 1000);
    await pool.query(
      `UPDATE users SET telegram_link_code = $1, telegram_link_expires = $2 WHERE id = $3`,
      [hashed, expires, req.user.id]
    );
    res.json({ code, expiresInMinutes: 10 });
  } catch (e) { next(e); }
};

// Sign out of every device: bump the version, hand this device a fresh token so it stays logged in.
export const logoutEverywhere = async (req, res, next) => {
  try {
    const { rows } = await pool.query(`UPDATE users SET token_version = COALESCE(token_version, 0) + 1 WHERE id = $1 RETURNING token_version`, [req.user.id]);
    const token = jwt.sign({ id: req.user.id, tv: rows[0].token_version }, getJwtSecret(), { expiresIn: '7d' });
    res.json({ success: true, token });
  } catch (e) { next(e); }
};

export const updatePreferences = async (req, res, next) => {
  try {
    await pool.query(`UPDATE users SET telegram_alerts = $1 WHERE id = $2`, [req.body.telegram_alerts, req.user.id]);
    res.json({ success: true, telegram_alerts: req.body.telegram_alerts });
  } catch (e) { next(e); }
};
