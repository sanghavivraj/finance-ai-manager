import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { validate, income } from '../validation/schemas.js';
import { add, list, remove, update } from '../controllers/income.controller.js';

const r = Router();
r.use(auth);

r.post('/', validate(income), add);
r.get('/', list);
r.put('/:id', validate(income), update);
r.delete('/:id', remove);

export default r;