import { Router } from 'express';
import { register, login, me, forgotPassword, resetPassword, createTelegramLinkCode, logoutEverywhere, updatePreferences } from '../controllers/auth.controller.js';
import { auth } from '../middleware/auth.js';
import { validate, auth as v } from '../validation/schemas.js';

const r = Router();

r.post('/register', validate(v.register), register);
r.post('/login', validate(v.login), login);
r.get('/me', auth, me);
r.post('/logout-all', auth, logoutEverywhere);
r.put('/preferences', auth, validate(v.preferences), updatePreferences);

r.post('/telegram-link-code', auth, createTelegramLinkCode);
r.post('/forgot-password', validate(v.forgot), forgotPassword);
r.post('/reset-password', validate(v.reset), resetPassword);

export default r;