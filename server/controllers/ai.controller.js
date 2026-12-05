import { askMoney as ask } from '../ai/ask.js';
import { runAgent } from '../ai/agent.js';
import { looksLikeBankSms, parseSmsBatch } from '../services/statementParse.js';
import { reconcile } from '../services/reconcile.js';
import { buildBriefing } from '../services/briefing.js';
import { findLeaks, dismissLeak } from '../services/leaks.js';
import { forecast as runForecast } from '../services/forecast.js';
import { confirmAction } from '../ai/actions.js';
import { detectRecurring } from '../services/recurring.js';
import ProactiveInsight from '../ai/proactiveInsight.js';
import GoalIntelligence from '../ai/goalIntelligence.js';
import WhatChanged from '../ai/whatChanged.js';
import { cached } from '../ai/cache.js';

const TTL_MS = 5 * 60 * 1000; // 5 minutes

// Surface real failures (503) instead of faking a success response
const fail = (res, label, e) => {
  console.error(`${label} error:`, e);
  return res.status(503).json({ error: 'AI service is temporarily unavailable. Please try again shortly.' });
};

// Per-user daily cap so one account cannot run up the AI bill (resets at midnight server time)
const asks = new Map();
const DAILY_LIMIT = Number(process.env.AI_DAILY_LIMIT) || 150;
const underDailyLimit = (userId) => {
  const day = new Date().toDateString();
  const e = asks.get(userId);
  if (!e || e.day !== day) { asks.set(userId, { day, n: 1 }); return true; }
  if (e.n >= DAILY_LIMIT) return false;
  e.n += 1; return true;
};

export const askMoney = async (req, res) => {
  try {
    const { question, history } = req.body;                 // validated by validation/schemas.js
    if (!underDailyLimit(req.user.id)) return res.status(429).json({ error: `You have reached today's limit of ${DAILY_LIMIT} AI questions. Try again tomorrow.` });
    // A pasted bank/UPI message is not a question: compare it with the ledger instead
    if (looksLikeBankSms(question)) {
      const parsed = parseSmsBatch(question);
      if (parsed.rows.length) {
        const review = await reconcile(req.user.id, parsed.rows, { source: 'sms' });
        const m = review.counts.missing;
        return res.json({ answer: m ? `I read ${review.counts.rows} bank transaction(s). ${m} ${m === 1 ? 'is' : 'are'} not in FinanceAI yet. Tick the ones to add below.` : `I read ${review.counts.rows} bank transaction(s), and all of them are already in FinanceAI.`, sources: [], verified: true, unverifiedFigures: [], proposal: null, importReview: review });
      }
    }
    // The assistant looks things up with read-only tools; if tool calling is unavailable, fall back to the single-step answer
    try { return res.json(await runAgent(req.user.id, question, history || [])); }
    catch (e) { if (e.status === 503 || e.message === 'AI_NOT_CONFIGURED') throw e; console.warn('Agent failed, using the simple assistant:', e.message); }
    res.json(await ask(req.user.id, question, history || []));
  } catch (e) {
    fail(res, 'AskYourMoney', e);
  }
};

export const confirmProposal = async (req, res, next) => {
  try {
    res.json(await confirmAction(req.user.id, req.body.proposal));
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
};

export const recurringPayments = async (req, res, next) => {
  try { res.json(await detectRecurring(req.user.id)); } catch (e) { next(e); }
};

export const proactiveInsights = async (req, res) => {
  try {
    const result = await cached(`proactive:${req.user.id}`, TTL_MS, () =>
      new ProactiveInsight(req.user.id).detectInsights());
    res.json(result);
  } catch (e) {
    fail(res, 'ProactiveInsight', e);
  }
};

export const goalIntelligence = async (req, res) => {
  try {
    const result = await cached(`goals:${req.user.id}`, TTL_MS, () =>
      new GoalIntelligence(req.user.id).analyzeGoals());
    res.json(result);
  } catch (e) {
    fail(res, 'GoalIntelligence', e);
  }
};

export const whatChanged = async (req, res) => {
  try {
    const result = await cached(`changed:${req.user.id}`, TTL_MS, () =>
      new WhatChanged(req.user.id).detectChanges());
    res.json(result);
  } catch (e) {
    fail(res, 'WhatChanged', e);
  }
};

export const briefing = async (req, res, next) => {
  try { res.json(await cached(`briefing:${req.user.id}`, 10 * 60 * 1000, () => buildBriefing(req.user.id))); }
  catch (e) { next(e); }
};

export const leaks = async (req, res, next) => {
  try { res.json(await findLeaks(req.user.id)); } catch (e) { next(e); }
};
export const dismiss = async (req, res, next) => {
  try { await dismissLeak(req.user.id, req.body?.key); res.json({ success: true }); }
  catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); next(e); }
};
export const forecast = async (req, res, next) => {
  try {
    const q = req.query, num = (v) => (v === undefined || v === '' ? null : Number(v));
    const extra = num(q.monthly), target = num(q.target), amount = num(q.purchase);
    if ([extra, target, amount].some((v) => v !== null && !(Number.isFinite(v) && v >= 0 && v <= 1e9))) return res.status(400).json({ error: 'Amounts must be positive numbers' });
    let purchase = null;
    if (amount) {
      const m = String(q.purchaseMonth || '').match(/^(\d{4})-(\d{2})$/);
      if (!m || +m[2] < 1 || +m[2] > 12) return res.status(400).json({ error: 'Pick the month of the purchase (YYYY-MM)' });
      purchase = { amount, year: +m[1], month: +m[2] };
    }
    res.json(await runForecast(req.user.id, { extraMonthly: extra || 0, target, purchase, goal: typeof q.goal === 'string' ? q.goal.slice(0, 60) : null }));
  } catch (e) { next(e); }
};
