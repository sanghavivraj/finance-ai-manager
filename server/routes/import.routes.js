import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { auth } from '../middleware/auth.js';
import { statement, sms, apply } from '../controllers/import.controller.js';

const r = Router();
r.use(auth);
// Reading a photo or PDF calls the AI: limit it per user
const readLimiter = rateLimit({ windowMs: 60 * 1000, max: Number(process.env.IMPORT_RATE_MAX) || 10, keyGenerator: (req) => `user:${req.user.id}`,
  standardHeaders: true, legacyHeaders: false, message: { error: 'Too many uploads. Please wait a minute.' } });
r.post('/statement', readLimiter, statement);
r.post('/sms', sms);
r.post('/apply', apply);
export default r;
