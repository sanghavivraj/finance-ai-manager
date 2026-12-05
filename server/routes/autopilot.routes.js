import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { listRules, createRule, setRuleEnabled, deleteRule, listActivity } from '../services/autopilot.js';

const r = Router();
r.use(auth);
const id = (req) => { const n = Number(req.params.id); return Number.isInteger(n) && n > 0 ? n : null; };
const fail = (res, e, next) => (e.status ? res.status(e.status).json({ error: e.message }) : next(e));
r.get('/rules', async (req, res, next) => { try { res.json(await listRules(req.user.id)); } catch (e) { next(e); } });
r.post('/rules', async (req, res, next) => {
  try { res.status(201).json(await createRule(req.user.id, req.body?.type, req.body?.params || {})); } catch (e) { fail(res, e, next); }
});
r.patch('/rules/:id', async (req, res, next) => {
  try {
    if (!id(req) || typeof req.body?.enabled !== 'boolean') return res.status(400).json({ error: 'Send { enabled: true | false }' });
    if (!(await setRuleEnabled(req.user.id, id(req), req.body.enabled))) return res.status(404).json({ error: 'Rule not found' });
    res.json({ success: true });
  } catch (e) { next(e); }
});
r.delete('/rules/:id', async (req, res, next) => {
  try { if (!id(req) || !(await deleteRule(req.user.id, id(req)))) return res.status(404).json({ error: 'Rule not found' }); res.json({ success: true }); } catch (e) { next(e); }
});
r.get('/activity', async (req, res, next) => { try { res.json(await listActivity(req.user.id)); } catch (e) { next(e); } });
export default r;
