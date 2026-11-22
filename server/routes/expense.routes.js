import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { add, list, remove, getByCategory, update, scanReceipt, suggest } from '../controllers/expense.controller.js';
import { getMoneyDNA } from '../controllers/dna.controller.js';
import { validate, expense } from '../validation/schemas.js';

const r = Router();
r.use(auth);

r.post('/scan-receipt', scanReceipt);
r.post('/', validate(expense.add), add);
r.get('/', list);
r.get('/suggest', suggest);
r.get('/dna', getMoneyDNA); 
r.put('/:id', validate(expense.update), update);
r.delete('/:id', remove);
r.get('/by-category/:categoryId', getByCategory);

export default r;