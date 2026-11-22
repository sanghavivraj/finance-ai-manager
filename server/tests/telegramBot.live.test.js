import { describe, it, expect, vi, beforeAll } from 'vitest';
import fs from 'node:fs';

// LIVE check of the bot's photo and voice features against the real Gemini and Groq APIs.
// Skipped unless you ask for it:   LIVE_AI=1 LIVE_DIR=/folder/with/files npx vitest run tests/telegramBot.live.test.js
// Telegram itself and the database are faked, so nothing is sent or saved anywhere.
const run = process.env.LIVE_AI === '1';
const handlers = { on: {} }; const sent = [];
vi.mock('node-telegram-bot-api', () => ({
  default: class FakeBot {
    onText() {} on(ev, cb) { handlers.on[ev] = cb; } stopPolling() {}
    sendMessage(chatId, text, opts) { sent.push({ text, opts }); return Promise.resolve({ message_id: 1 }); }
    deleteMessage() { return Promise.resolve(); } editMessageText() { return Promise.resolve(); } answerCallbackQuery() { return Promise.resolve(); }
    getFileLink() { return Promise.resolve('http://fake/file'); }
  },
}));
let nextFile = null;
vi.mock('axios', () => ({ default: { get: vi.fn(async () => ({ data: nextFile })) } }));
const inserts = [], incomes = [];
const CATS = ['Food', 'Shopping', 'Transport', 'Bills', 'Entertainment', 'Savings', 'Investments'];
vi.mock('../config/db.js', () => ({
  pool: { query: async (sql, params = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (/FROM users WHERE telegram_id/.test(s)) return { rows: [{ id: 7 }] };
    if (/FROM categories WHERE LOWER\(name\) = \$1/.test(s)) { const m = CATS.find((c) => c.toLowerCase() === String(params[0])); return { rows: m ? [{ id: CATS.indexOf(m) + 1, name: m }] : [] }; }
    if (/FROM categories WHERE LOWER\(name\) = '(\w+)'/.test(s)) { const m = CATS.find((c) => c.toLowerCase() === s.match(/= '(\w+)'/)[1]); return { rows: m ? [{ id: CATS.indexOf(m) + 1, name: m }] : [] }; }
    if (/FROM categories ORDER BY id/.test(s)) return { rows: [{ id: 1, name: 'Food' }] };
    if (/INSERT INTO incomes/.test(s)) { incomes.push(params); return { rows: [] }; }
    return { rows: [] };
  } },
  withTx: async (fn) => fn({ query: async (sql, params) => { if (/INSERT INTO expenses/.test(sql)) inserts.push(params); return { rows: [] }; } }),
}));
vi.mock('../utils/monthRollover.js', () => ({ ensureMonthSetup: async () => {} }));

const dir = process.env.LIVE_DIR || '';
beforeAll(async () => { if (run) { process.env.TELEGRAM_BOT_TOKEN = 'fake'; await import('../telegramBot.js'); } });
const d = run ? describe : describe.skip;

d('live Gemini receipt photos', () => {
  it('reads a cafe receipt', async () => {
    nextFile = fs.readFileSync(`${dir}/rc-cafe.png`); inserts.length = 0; sent.length = 0;
    await handlers.on.photo({ chat: { id: 1 }, photo: [{ file_id: 'a', file_size: 1000 }] });
    expect(inserts, JSON.stringify(sent.map((m) => m.text))).toHaveLength(1);
    expect(inserts[0][2]).toBe(567); expect(inserts[0][1]).toBe(1);
  }, 60000);
  it('reads a petrol receipt as Transport', async () => {
    nextFile = fs.readFileSync(`${dir}/rc-petrol.png`); inserts.length = 0;
    await handlers.on.photo({ chat: { id: 1 }, photo: [{ file_id: 'a', file_size: 1000 }] });
    expect(inserts[0][2]).toBe(1310); expect(inserts[0][1]).toBe(3);
  }, 60000);
  it('says so (and saves nothing) for a photo with no receipt', async () => {
    nextFile = fs.readFileSync(`${dir}/rc-blank.png`); inserts.length = 0; sent.length = 0;
    await handlers.on.photo({ chat: { id: 1 }, photo: [{ file_id: 'a', file_size: 1000 }] });
    expect(inserts).toHaveLength(0); expect(sent.at(-1).text).toMatch(/clearer photo|Could not/i);
  }, 60000);
});

d('live Groq voice notes', () => {
  it('understands "two hundred and fifty rupees on lunch"', async () => {
    nextFile = fs.readFileSync(`${dir}/v1.wav`); inserts.length = 0; sent.length = 0;
    await handlers.on.voice({ chat: { id: 1 }, voice: { file_id: 'v', file_size: 1000, duration: 4 } });
    expect(inserts, JSON.stringify(sent.map((m) => m.text))).toHaveLength(1);
    expect(inserts[0][2]).toBe(250); expect(inserts[0][1]).toBe(1);
  }, 60000);
  it('understands "twelve hundred for petrol" as Transport', async () => {
    nextFile = fs.readFileSync(`${dir}/v2.wav`); inserts.length = 0; sent.length = 0;
    await handlers.on.voice({ chat: { id: 1 }, voice: { file_id: 'v', file_size: 1000, duration: 4 } });
    expect(inserts, JSON.stringify(sent.map((m) => m.text))).toHaveLength(1);
    expect(inserts[0][2]).toBe(1200); expect(inserts[0][1]).toBe(3);
  }, 60000);
});
