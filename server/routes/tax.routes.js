import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { taxSummary, addTaxItem, excludeExpense, removeTaxItem, SECTIONS } from '../services/tax.js';
import { parseAmount, parseDate } from '../utils/validate.js';

const r = Router();
r.use(auth);
r.get('/', async (req, res, next) => {
  try {
    const parents = ['none', 'yes', 'senior'].includes(req.query.parents) ? req.query.parents : 'none';
    res.json(await taxSummary(req.user.id, { senior: req.query.senior === 'true', parents }));
  } catch (e) { next(e); }
});
r.post('/items', async (req, res, next) => {
  try {
    const { section, label, amount, date } = req.body || {};
    if (!SECTIONS[section]) return res.status(400).json({ error: 'Pick a section' });
    if (typeof label !== 'string' || !label.trim() || label.length > 80) return res.status(400).json({ error: 'Add a short name (up to 80 characters)' });
    const amt = parseAmount(amount); if (amt === null) return res.status(400).json({ error: 'Amount must be a positive number' });
    const d = date ? parseDate(date) : null; if (date && !d) return res.status(400).json({ error: 'Invalid or future date' });
    res.status(201).json({ id: await addTaxItem(req.user.id, { section, label: label.trim(), amount: amt, date: d ? d.toISOString().slice(0, 10) : null }) });
  } catch (e) { next(e); }
});
r.delete('/items/:id', async (req, res, next) => {
  try { const id = Number(req.params.id); if (!Number.isInteger(id) || !(await removeTaxItem(req.user.id, id))) return res.status(404).json({ error: 'Not found' }); res.json({ success: true }); } catch (e) { next(e); }
});
r.post('/exclude/:expenseId', async (req, res, next) => {
  try { const id = Number(req.params.expenseId); if (!Number.isInteger(id) || !(await excludeExpense(req.user.id, id))) return res.status(404).json({ error: 'Expense not found' }); res.json({ success: true }); } catch (e) { next(e); }
});
export default r;
