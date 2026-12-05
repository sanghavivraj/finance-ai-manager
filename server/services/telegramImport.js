// Telegram: passbook/statement photos and files, pasted bank SMS, and one-tap approval of weekly-briefing suggestions.
// Everything goes through the same review + signed, single-use confirmation as the web app.
import crypto from 'node:crypto';
import axios from 'axios';
import { looksLikeBankSms, parseSmsBatch, parseStatementCSV } from './statementParse.js';
import { reconcile, applyImport } from './reconcile.js';
import { readStatementWithAI } from '../controllers/import.controller.js';
import { confirmAction } from '../ai/actions.js';
import { invalidateUser } from '../ai/cache.js';
import { isAIConfigured } from '../ai/geminiClient.js';

const pending = new Map();                                     // short id -> { kind, userId, chatId, data, expires }
const keep = (entry, ms) => { const id = crypto.randomBytes(6).toString('hex'); pending.set(id, { ...entry, expires: Date.now() + ms }); return id; };
const take = (id) => { const p = pending.get(id); if (!p || p.expires < Date.now()) { pending.delete(id); return null; } return p; };
setInterval(() => { for (const [k, v] of pending) if (v.expires < Date.now()) pending.delete(k); }, 10 * 60 * 1000).unref();

const inr = (v) => '₹' + Number(v).toLocaleString('en-IN');
const esc = (v) => String(v ?? '').replace(/([_*`\[])/g, '\\$1');

export const isStatementCaption = (caption) => /passbook|statement|bank|पासबुक|સ્ટેટમેન્ટ|પાસબુક/i.test(caption || '');

/** Send a short review with buttons: add everything that has a category, or dismiss. */
export async function sendReview(bot, chatId, userId, review) {
  const c = review.counts;
  if (!c.rows) return bot.sendMessage(chatId, 'I could not find any transactions there.');
  const ready = review.missing.filter((m) => m.kind === 'income' || m.suggested);
  const lines = review.missing.slice(0, 10).map((m) => `• ${m.date} ${m.kind === 'income' ? '➕' : '➖'} ${inr(m.amount)} ${esc(m.merchant || m.description).slice(0, 30)}${m.kind === 'income' ? ' (income)' : m.suggested ? ` → ${esc(m.suggested.categoryName)}` : ' (pick a category on the web)'}${m.check ? ' ⚠️' : ''}`);
  let text = `🏦 *Bank check* (${review.period.from} to ${review.period.to})\nRead ${c.rows} transaction(s): ${c.matched} already in FinanceAI.`;
  if (c.missing) text += `\n\n*Missing from FinanceAI (${c.missing}):*\n${lines.join('\n')}${c.missing > 10 ? `\n…and ${c.missing - 10} more` : ''}`;
  if (c.amountDiffers) text += `\n\n✏️ ${c.amountDiffers} amount(s) differ from the bank.`;
  if (c.duplicates) text += `\n\n♻️ ${c.duplicates} entry(ies) may be saved twice.`;
  if (c.amountDiffers || c.duplicates) text += '\nFix those on the web: Transactions → Import from bank.';
  if (review.missing.some((m) => m.check)) text += '\n⚠️ = the balance did not add up on that line, please double-check it.';
  const buttons = [];
  if (ready.length) {
    const id = keep({ kind: 'import', userId, chatId, data: { token: review.token, add: ready.map((m) => ({ i: m.i, categoryId: m.suggested?.categoryId })) } }, 30 * 60 * 1000);
    buttons.push([{ text: `✅ Add ${ready.length} now`, callback_data: `imp:add:${id}` }, { text: '✖ Not now', callback_data: `imp:no:${id}` }]);
  }
  return bot.sendMessage(chatId, text, { parse_mode: 'Markdown', ...(buttons.length ? { reply_markup: { inline_keyboard: buttons } } : {}) });
}

async function download(bot, fileId) {
  const link = await bot.getFileLink(fileId);
  const res = await axios.get(link, { responseType: 'arraybuffer', maxContentLength: 8 * 1024 * 1024 });
  return Buffer.from(res.data);
}

/** A passbook/statement sent as a photo or as a PDF/CSV/image file. */
export async function handleStatementFile(bot, chatId, userId, { fileId, mimeType, fileName = '' }) {
  try {
    let parsed;
    if (/csv/i.test(mimeType) || /\.csv$/i.test(fileName)) {
      parsed = parseStatementCSV((await download(bot, fileId)).toString('utf8'));
      if (parsed.error) return bot.sendMessage(chatId, `⚠️ ${parsed.error}`);
    } else {
      if (!isAIConfigured()) return bot.sendMessage(chatId, '⚠️ Reading photos and PDFs is not set up on this server. Send a CSV instead.');
      await bot.sendMessage(chatId, '🔍 Reading your bank page… this can take a few seconds.');
      parsed = await readStatementWithAI((await download(bot, fileId)).toString('base64'), mimeType);
    }
    if (!parsed.rows.length) return bot.sendMessage(chatId, 'I could not find any transactions there. Try a clearer, straight photo.');
    await sendReview(bot, chatId, userId, await reconcile(userId, parsed.rows, { source: mimeType === 'application/pdf' ? 'pdf' : /csv/i.test(mimeType) ? 'csv' : 'photo' }));
  } catch (e) {
    console.error('Telegram statement import failed:', e.message);
    bot.sendMessage(chatId, `⚠️ ${e.status ? e.message : 'Could not read that file. Please try again.'}`);
  }
}

/** Pasted/forwarded bank SMS. Returns true when the message was handled. */
export async function handleSmsText(bot, chatId, userId, text) {
  if (!looksLikeBankSms(text)) return false;
  const parsed = parseSmsBatch(text);
  if (!parsed.rows.length) return false;
  await sendReview(bot, chatId, userId, await reconcile(userId, parsed.rows, { source: 'sms' }));
  return true;
}

/** Weekly briefing with one button per suggestion (used by the nudge scheduler). */
export async function sendWithApprovals(bot, chatId, text, { suggestions = [], userId } = {}) {
  const rows = suggestions.slice(0, 3).map((s, i) => {
    const id = keep({ kind: 'approve', userId, chatId, data: { token: s.token, summary: s.summary } }, 24 * 60 * 60 * 1000);
    return [{ text: `✅ ${i + 1}. Approve`, callback_data: `ap:${id}` }];
  });
  return bot.sendMessage(chatId, text, { parse_mode: 'Markdown', ...(rows.length ? { reply_markup: { inline_keyboard: rows } } : {}) });
}

/** Button taps for imports and approvals. Returns true when the tap was ours. */
export async function handleCallback(bot, query, getUserIdByChatId) {
  const data = query.data || '';
  if (!data.startsWith('imp:') && !data.startsWith('ap:')) return false;
  const chatId = query.message.chat.id;
  const [kind, a, b] = data.split(':');
  const id = kind === 'imp' ? b : a;
  const p = take(id);
  const userId = await getUserIdByChatId(chatId);
  if (!p || !userId || p.userId !== userId || p.chatId !== chatId) { await bot.answerCallbackQuery(query.id, { text: 'This expired. Please send it again.' }); return true; }
  pending.delete(id);                                            // one tap only
  try {
    if (kind === 'imp' && a === 'no') { await bot.answerCallbackQuery(query.id, { text: 'OK, nothing added.' }); await bot.editMessageReplyMarkup({ inline_keyboard: [] }, { chat_id: chatId, message_id: query.message.message_id }); return true; }
    if (kind === 'imp') {
      const r = await applyImport(userId, p.data.token, { add: p.data.add });
      invalidateUser(userId);
      await bot.answerCallbackQuery(query.id, { text: `Added ${r.added}` });
      await bot.sendMessage(chatId, `✅ Added ${r.added} transaction(s) to FinanceAI.${r.skipped.length ? ` ${r.skipped.length} skipped.` : ''}`);
    } else {
      await confirmAction(userId, p.data.token);
      invalidateUser(userId);
      await bot.answerCallbackQuery(query.id, { text: 'Done' });
      await bot.sendMessage(chatId, `✅ Done: ${p.data.summary}`);
    }
    await bot.editMessageReplyMarkup({ inline_keyboard: [] }, { chat_id: chatId, message_id: query.message.message_id }).catch(() => {});
  } catch (e) {
    await bot.answerCallbackQuery(query.id, { text: e.status ? e.message.slice(0, 180) : 'Could not do that. Please try on the web.' });
  }
  return true;
}
