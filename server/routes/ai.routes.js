import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { validate, ai } from '../validation/schemas.js';
import {
  askMoney,
  confirmProposal,
  recurringPayments,
  proactiveInsights,
  goalIntelligence,
  whatChanged,
} from '../controllers/ai.controller.js';

const r = Router();
r.use(auth);

r.post('/ask-your-money', validate(ai.ask), askMoney);
r.post('/actions/confirm', validate(ai.confirm), confirmProposal);
r.get('/recurring', recurringPayments);
r.get('/proactive-insights', proactiveInsights);
r.get('/goal-intelligence', goalIntelligence);
r.get('/what-changed', whatChanged);

export default r;
