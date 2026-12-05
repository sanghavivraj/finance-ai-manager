import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { auth } from '../middleware/auth.js';
import { validate, ai } from '../validation/schemas.js';
import {
  askMoney,
  confirmProposal,
  recurringPayments,
  proactiveInsights,
  goalIntelligence,
  whatChanged,
  briefing,
  leaks,
  dismiss,
  forecast,
} from '../controllers/ai.controller.js';

const r = Router();
r.use(auth);

// Counted per user, not per network: people sharing one Wi-Fi (an office, a college) no longer share one limit.
// Only routes that call the AI model are limited; plain database reads such as /recurring are not.
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.AI_RATE_MAX) || 60,
  keyGenerator: (req) => `user:${req.user.id}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many AI requests. Please slow down.' },
});


r.post('/ask-your-money', aiLimiter, validate(ai.ask), askMoney);
r.post('/actions/confirm', validate(ai.confirm), confirmProposal);
r.get('/recurring', recurringPayments);
r.get('/proactive-insights', aiLimiter, proactiveInsights);
r.get('/goal-intelligence', aiLimiter, goalIntelligence);
r.get('/what-changed', aiLimiter, whatChanged);
r.get('/briefing', aiLimiter, briefing);
r.get('/leaks', leaks);
r.post('/leaks/dismiss', dismiss);
r.get('/forecast', forecast);

export default r;
