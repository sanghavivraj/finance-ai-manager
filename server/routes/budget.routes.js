import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { validate, budget } from '../validation/schemas.js';
import { list, update, generateWithAI } from '../controllers/budget.controller.js';
import { frictionCheck, marketEstimate } from '../controllers/purchase.controller.js';

const r = Router();
r.use(auth);

r.get('/', list);
r.put('/:id', validate(budget.update), update);
r.post('/generate-ai', validate(budget.generate), generateWithAI);
r.post('/market-estimate', marketEstimate);
r.post('/friction-check', frictionCheck);

export default r;