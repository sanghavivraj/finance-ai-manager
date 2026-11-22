import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { validate, goal } from '../validation/schemas.js';
import { list, create, deposit, remove } from '../controllers/goal.controller.js';

const r = Router();
r.use(auth);

r.get('/', list);
r.post('/', validate(goal.create), create);
r.post('/:id/deposit', validate(goal.deposit), deposit);
r.delete('/:id', remove);

export default r;
