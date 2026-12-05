import { setRefundExpected } from '../services/leaks.js';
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
// "A refund is coming for this": the leak finder reminds the user if it never arrives
r.post('/:id/refund-expected', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || typeof req.body?.expected !== 'boolean') return res.status(400).json({ error: 'Send { expected: true | false }' });
    if (!(await setRefundExpected(req.user.id, id, req.body.expected))) return res.status(404).json({ error: 'Expense not found' });
    res.json({ success: true });
  } catch (e) { next(e); }
});
r.get('/by-category/:categoryId', getByCategory);

export default r;