import { askMoney as ask } from '../ai/ask.js';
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
