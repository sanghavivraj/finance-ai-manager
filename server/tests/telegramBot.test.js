import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import crypto from 'node:crypto';

// The Telegram bot, driven by fake messages: no network, no real database.
const handlers = { text: [], on: {} };
const sent = [];
vi.mock('node-telegram-bot-api', () => ({
  default: class FakeBot {
    onText(re, cb) { handlers.text.push([re, cb]); }
    on(ev, cb) { handlers.on[ev] = cb; }
    stopPolling() {}
    sendMessage(chatId, text, opts) { sent.push({ chatId, text, opts }); return Promise.resolve(); }
    editMessageText(text, opts) { sent.push({ edit: true, text, opts }); return Promise.resolve(); }
    answerCallbackQuery() { return Promise.resolve(); }
    getFileLink() { return Promise.resolve('http://x'); }
  },
}));
vi.mock('@google/genai', () => ({ GoogleGenAI: class { constructor() { this.models = { generateContent: vi.fn() }; } } }));
vi.mock('groq-sdk', () => ({ default: class {}, toFile: vi.fn() }));
vi.mock('axios', () => ({ default: { get: vi.fn() } }));

const db = { linkedUser: null, duplicate: null, failInsert: false, inserts: [], incomes: [], userUpdates: [], link: null, balance: { income: 0, living: 0, saved: 0 }, goals: [] };
const CATS = ['Food', 'Shopping', 'Transport', 'Bills', 'Entertainment', 'Savings', 'Investments'];
const query = vi.fn(async (sql, params = []) => {
  const s = sql.replace(/\s+/g, ' ');
  if (/FROM users WHERE telegram_id/.test(s)) return { rows: db.linkedUser ? [{ id: db.linkedUser, name: 'Test', email: 't@e.co' }] : [] };
  if (/FROM categories WHERE LOWER\(name\) = \$1/.test(s)) { const n = String(params[0]); const m = CATS.find((c) => c.toLowerCase() === n); return { rows: m ? [{ id: CATS.indexOf(m) + 1, name: m }] : [] }; }
  if (/FROM categories WHERE LOWER\(name\) = '(\w+)'/.test(s)) { const m = CATS.find((c) => c.toLowerCase() === s.match(/= '(\w+)'/)[1]); return { rows: m ? [{ id: CATS.indexOf(m) + 1, name: m }] : [] }; }
  if (/FROM categories ORDER BY id ASC/.test(s)) return { rows: [{ id: 1, name: 'Food' }] };
  if (/FROM expenses e JOIN categories c.*e\.amount = \$2/.test(s)) return { rows: db.duplicate ? [db.duplicate] : [] };
  if (/INSERT INTO incomes/.test(s)) { db.incomes.push(params); return { rows: [{ id: db.incomes.length }] }; }   // params: user, source, amount, date, is_salary
  if (/autopilot_rules/.test(s)) return { rows: [] };
  if (/UPDATE users SET monthly_income/.test(s)) { db.userUpdates.push(params); return { rows: [] }; }
  if (/FROM users\s+WHERE telegram_link_code/.test(s)) return { rows: db.link && db.link.hash === params[0] ? [{ id: 9, name: 'Linked Person', email: 'l@e.co' }] : [] };
  if (/UPDATE users SET telegram_id/.test(s)) return { rows: [] };
  if (/FROM incomes/.test(s)) return { rows: [{ total: db.balance.income }] };
  if (/FILTER \(WHERE/.test(s)) return { rows: [{ living: db.balance.living, saved: db.balance.saved }] };
  return { rows: [] };
});
const client = { query: vi.fn(async (sql, params) => {
  if (db.failInsert && /INSERT INTO expenses/.test(sql)) { const e = new Error('numeric field overflow'); e.code = '22003'; throw e; }
  if (/INSERT INTO expenses/.test(sql)) db.inserts.push(params);
  if (/FROM goals/.test(sql)) return { rows: db.goals };
  if (/INSERT INTO goals/.test(sql)) return { rows: [{ id: 1 }] };
  return { rows: [] };
}) };
vi.mock('../config/db.js', () => ({ pool: { query: (...a) => query(...a) }, withTx: async (fn) => fn(client) }));
vi.mock('../utils/monthRollover.js', () => ({ ensureMonthSetup: vi.fn(async () => {}) }));

const say = async (text, chatId = 1) => { sent.length = 0; await handlers.on.message({ chat: { id: chatId }, text }); return sent.map((m) => m.text).join('\n'); };
const cmd = async (text, chatId = 1) => { sent.length = 0; for (const [re, cb] of handlers.text) { const m = text.match(re); if (m) await cb({ chat: { id: chatId }, text }, m); } return sent.map((m) => m.text).join('\n'); };

beforeAll(async () => { process.env.TELEGRAM_BOT_TOKEN = 'fake'; await import('../telegramBot.js'); });
beforeEach(() => { db.linkedUser = 7; db.duplicate = null; db.failInsert = false; db.inserts = []; db.incomes = []; db.userUpdates = []; db.link = null; db.goals = []; query.mockClear(); });

describe('Telegram bot: logging expenses by text', () => {
  it('asks an unlinked chat to link first, and writes nothing', async () => {
    db.linkedUser = null;
    expect(await say('230 food')).toMatch(/link your account/i);
    expect(db.inserts).toHaveLength(0);
  });
  it.each([
    ['230 food', 230, 'Food'], ['230.34 food', 230.34, 'Food'], ['₹500 petrol', 500, 'Transport'], ['spent 120 on coffee', 120, 'Food'],
    ['1200 shopping at zara', 1200, 'Shopping'], ['petrol 500.50 at HPCL', 500.5, 'Transport'], ['food 99', 99, 'Food'], ['rs 75 chai', 75, 'Food'],
    ['2000 sip', 2000, 'Investments'], ['350 netflix', 350, 'Entertainment'],
  ])('"%s" is logged as %s in %s', async (text, amount, cat) => {
    const reply = await say(text);
    expect(db.inserts, reply).toHaveLength(1);
    expect(db.inserts[0][2]).toBe(amount);
    expect(db.inserts[0][1]).toBe(CATS.indexOf(cat) + 1);
    expect(reply).toMatch(/Added/);
  });
  it('does not mistake a decimal amount with "@" for an email link attempt', async () => {
    const reply = await say('230.34 food @ zomato');
    expect(reply).not.toMatch(/Invalid code/i);
    expect(db.inserts).toHaveLength(1);
  });
  it('replies with help for text it cannot read, and writes nothing', async () => {
    for (const t of ['hello there', 'food', '12345', '0 food', '-50 food', '😀😀😀', '']) { const r = await say(t); expect(db.inserts, t).toHaveLength(0); expect(typeof r).toBe('string'); }
    expect(await say('hello there')).toMatch(/Try text like/);
  });
  it('survives a huge amount: tells the user, does not crash, writes nothing', async () => {
    db.failInsert = true;
    const reply = await say('99999999999999 food');
    expect(reply).toMatch(/amount|valid|too/i);
    expect(db.inserts).toHaveLength(0);
  });
  it('survives a database failure without throwing', async () => {
    db.failInsert = true;
    await expect(say('230 food')).resolves.toMatch(/couldn.t|error|try again/i);
  });
  it('survives a 5000-character message', async () => {
    await expect(say('x'.repeat(5000))).resolves.toBeTypeOf('string');
  });
  it('records salary as income and updates the monthly income', async () => {
    await say('salary 50000');
    expect(db.incomes).toHaveLength(1); expect(db.incomes[0][2]).toBe(50000); expect(db.incomes[0][4]).toBe(true);
    expect(db.userUpdates[0][0]).toBe(50000);
  });
  it('records other income without touching monthly income', async () => {
    await say('freelance 8000');
    expect(db.incomes[0][4]).toBe(false); expect(db.userUpdates).toHaveLength(0);
  });
  it('maps health words to a real category (not silently to Food)', async () => {
    await say('500 pharmacy');
    expect(db.inserts[0][1]).not.toBe(1);
  });
});

describe('Telegram bot: duplicate protection', () => {
  it('asks before adding a same-amount expense, then adds on Yes', async () => {
    db.duplicate = { id: 1, amount: 230, merchant: 'Food', category_name: 'Food' };
    const reply = await say('230 food');
    expect(reply).toMatch(/Duplicate/i); expect(db.inserts).toHaveLength(0);
    const kb = sent[0].opts.reply_markup.inline_keyboard[0]; const yes = kb[0].callback_data, no = kb[1].callback_data;
    sent.length = 0; await handlers.on.callback_query({ id: 'q', data: yes, message: { chat: { id: 1 }, message_id: 5 } });
    expect(db.inserts).toHaveLength(1);
    await handlers.on.callback_query({ id: 'q', data: yes, message: { chat: { id: 1 }, message_id: 5 } });
    expect(sent.some((m) => /expired/i.test(m.text))).toBe(true);
    expect(db.inserts).toHaveLength(1);                                   // a second tap cannot add it twice
    void no;
  });
  it('Cancel adds nothing', async () => {
    db.duplicate = { id: 1, amount: 99, merchant: 'Food', category_name: 'Food' };
    await say('99 food'); const no = sent[0].opts.reply_markup.inline_keyboard[0][1].callback_data;
    await handlers.on.callback_query({ id: 'q', data: no, message: { chat: { id: 1 }, message_id: 5 } });
    expect(db.inserts).toHaveLength(0);
  });
});

describe('Telegram bot: alerts switch', () => {
  it('/alerts off and /alerts on confirm the change', async () => {
    expect(await cmd('/alerts off')).toMatch(/Alerts are OFF/);
    expect(await cmd('/alerts on')).toMatch(/Alerts are ON/);
    expect(query.mock.calls.some(([sql, p]) => /UPDATE users SET telegram_alerts/.test(sql) && p[0] === false)).toBe(true);
  });
  it('/alerts alone shows the current setting, and an unlinked chat is told to link', async () => {
    expect(await cmd('/alerts')).toMatch(/Alerts are/);
    db.linkedUser = null; expect(await cmd('/alerts off')).toMatch(/not linked/i);
  });
});

describe('Telegram bot: linking and commands', () => {
  it('/start and /help explain how to use it', async () => { expect(await cmd('/start')).toMatch(/link/i); expect(await cmd('/help')).toMatch(/balance/i); });
  it.each(['/link abc', '/link 12345', '/link ZZZZZZZZ', '/link  '])('rejects a malformed code: %s', async (t) => { expect(await cmd(t)).toMatch(/Invalid code|invalid/i); });
  it('links with a correct, unexpired one-time code', async () => {
    db.link = { hash: crypto.createHash('sha256').update('ABCD1234').digest('hex') };
    expect(await cmd('/link abcd1234')).toMatch(/Successfully linked/i);
  });
  it('refuses a well-formed but unknown code', async () => { db.link = { hash: 'nope' }; expect(await cmd('/link ABCD1234')).toMatch(/invalid or expired/i); });
  it('/status tells an unlinked chat to link', async () => { db.linkedUser = null; expect(await cmd('/status')).toMatch(/not linked/i); });
  it('/status shows the linked account', async () => { expect(await cmd('/status')).toMatch(/Linked Account/); });
  it('/balance for an unlinked chat asks to link', async () => { db.linkedUser = null; expect(await cmd('/balance')).toMatch(/not linked/i); });
  it('/balance does the sums right', async () => {
    db.balance = { income: '100000', living: '30000', saved: '20000' };
    const r = await cmd('/balance');
    expect(r).toContain('1,00,000'); expect(r).toContain('30,000'); expect(r).toMatch(/Left to spend: ₹50,000/);
  });
});
