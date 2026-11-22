// One validation style for every write endpoint (zod). A bad request always becomes {"error": "<first problem>"} with status 400.
import { z } from 'zod';
import { parseAmount, parseDate, AMOUNT_ERROR } from '../utils/validate.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text = (label, min, max) => z.string({ required_error: `${label} is required`, invalid_type_error: `${label} must be text` })
  .trim().min(min, `${label} must be ${min === max ? max : `${min}-${max}`} characters`).max(max, `${label} must be ${min}-${max} characters`);

/** A money amount: positive, max 1,000,000,000, up to 2 decimals. Numbers and numeric strings both work. */
export const money = (message = AMOUNT_ERROR) => z.unknown().refine((v) => parseAmount(v) !== null, { message }).transform((v) => parseAmount(v));
const optionalText = (max) => z.preprocess((v) => (v === '' || v === null ? undefined : v), z.string().max(max).optional());
const intLike = (message) => z.unknown().refine((v) => v !== null && v !== '' && Number.isInteger(Number(v)), { message }).transform(Number);
const pastDate = (message = 'Invalid or future date') => z.unknown().refine((v) => typeof v === 'string' && !!parseDate(v), { message });
const password = z.string({ required_error: 'Password is required', invalid_type_error: 'Password must be text' })
  .min(8, 'Password must be at least 8 characters').max(128, 'Password must be at most 128 characters');
const email = z.string({ required_error: 'Email is required', invalid_type_error: 'Email must be text' })
  .max(254, 'Invalid email format').regex(EMAIL, 'Invalid email format');

export const auth = {
  register: z.object({ name: text('Name', 2, 50), email, password }),
  login: z.object({ email: z.string({ required_error: 'Email is required', invalid_type_error: 'Email must be text' }), password: z.string({ required_error: 'Password is required', invalid_type_error: 'Password is required' }).min(1, 'Password is required') }),
  forgot: z.object({ email }),
  reset: z.object({
    email,
    code: z.preprocess((v) => (v === undefined || v === null ? '' : String(v).trim()), z.string().regex(/^\d{6}$/, 'Reset code must be a 6-digit number')),
    newPassword: password.optional().refine((v) => v !== undefined, 'Password must be at least 8 characters'),
  }),
  preferences: z.object({ telegram_alerts: z.boolean({ invalid_type_error: 'telegram_alerts must be true or false' }) }),
};

export const income = z.object({
  source: text('Source', 2, 50),
  amount: money(),
  date: z.unknown().optional().refine((v) => v === undefined || v === null || v === '' || !isNaN(new Date(v).getTime()), 'Invalid date format'),
  is_salary: z.unknown().optional(),
});

const expenseBase = {
  category_id: intLike('A valid category is required'),
  amount: money(),
  description: z.string().max(2000, 'Description is too long').nullish(),
  merchant: z.string().max(120).nullish(),
  item_name: z.string().max(255).nullish(),
  payment_method: z.string().max(50).nullish(),
  mood: z.string().max(20).nullish(),
};
export const expense = {
  add: z.object({ ...expenseBase, date: z.unknown().optional().refine((v) => v === undefined || v === null || v === '' || (typeof v === 'string' && !!parseDate(v)), 'Invalid or future date'), goal_id: z.unknown().optional() }),
  update: z.object({ ...expenseBase, date: pastDate() }),
};

export const budget = {
  update: z.object({ amount: z.unknown().refine((v) => parseAmount(v) !== null, { message: AMOUNT_ERROR }).transform((v) => parseAmount(v)) }),
  generate: z.object({
    monthly_limit: z.unknown().optional(), total_budget: z.unknown().optional(),
  }).superRefine((b, ctx) => {
    const sent = b.monthly_limit ?? b.total_budget;
    if (sent !== undefined && sent !== null && sent !== '' && parseAmount(sent) === null) ctx.addIssue({ code: 'custom', message: 'Monthly limit must be a positive number (max 1,000,000,000)' });
  }),
};

export const goal = {
  create: z.object({
    name: z.string({ required_error: 'Goal name must be 1-60 characters', invalid_type_error: 'Goal name must be 1-60 characters' }).trim().min(1, 'Goal name must be 1-60 characters').max(60, 'Goal name must be 1-60 characters'),
    target: z.unknown().refine((v) => parseAmount(v) !== null, { message: 'Target amount must be a positive number (max 1,000,000,000, up to 2 decimals)' }),
    current: z.unknown().optional(), deadline: z.unknown().optional(), icon: z.string().max(30).nullish(),
  }),
  deposit: z.object({ amount: money() }),
};

export const ai = {
  ask: z.object({
    question: z.string({ required_error: 'Question is required', invalid_type_error: 'Question is required' }).trim().min(1, 'Question is required').max(500, 'Question must be under 500 characters'),
    history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(1500) })).max(12).optional(),
  }),
  confirm: z.object({ proposal: z.string().min(10).max(4000) }),
};

/** Express middleware: validate req.body with a zod schema, replace it with the cleaned data, or answer 400. */
export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) return res.status(400).json({ error: result.error.issues[0]?.message || 'Invalid input' });
  req.body = result.data;
  next();
};
