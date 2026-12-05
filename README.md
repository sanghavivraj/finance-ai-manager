<p align="center">
  <img src="docs/screenshots/logo-animation.gif" alt="The FinanceAI logo: a dot grows into a coin, becomes the app icon and the rupee sign draws itself" width="220" height="220">
</p>

<h1 align="center">FinanceAI Manager</h1>

<p align="center"><em>The logo in 3 seconds. The source file is <a href="docs/logo/financeai-logo-animated.svg">docs/logo/financeai-logo-animated.svg</a>.</em></p>

A modern, full-stack personal finance and wealth management platform powered by PostgreSQL, Express, React, and an AI-driven multimodal Telegram bot. Track expenses seamlessly via web, receipt photos, or voice notes, and discover your financial behavioral personality with Financial DNA analytics.

## 🎬 The FinanceAI story

![The FinanceAI logo animation: a fuel pump fills a jar with income, spending drains it, FinanceAI steps in, and the jar is sealed with the rupee and the FinanceAI name](docs/screenshots/pump-story.gif)

*The logo animation, about 13 seconds: a fuel pump fills your jar with income, spending drains it ("Whoa, too much spent!"), FinanceAI steps in, you save, and the jar is sealed with the ₹ and the FinanceAI name. It is the same pump idea as the Pump chart on the dashboard. The numbers are examples.*

---

## 🌟 Key Features

### 1. 🤖 Multimodal Telegram Bot Integration
- **Text Expense Logging:** Add expenses naturally via standard Telegram text messages (e.g., `2500 Zara` or `50 coffee`).
- **Receipt OCR:** Snap and upload receipt photos—Google Gemini Flash automatically extracts the vendor, line items, total amount, and category.
- **Voice Note Parsing:** Send a quick voice memo—Groq Whisper transcribes speech into text in milliseconds, and Gemini categorizes and saves it directly to your database.
- **Brand & Merchant Awareness:** Intelligent category mapping correctly routes retail and fashion brands (like Zara, H&M, Nike) to `Shopping` instead of generic dining categories.
- **Learns from you:** Remembers your usual category per merchant, and your corrections count the most.
- **Smart alerts:** Warnings at 80% and 100% of a budget, an unusually big spending day, and a Sunday summary with repeating payments due. Quiet hours 10pm–8am, never duplicated. Turn on/off with `/alerts on|off` or in Settings.

### 2. 🧬 Financial DNA & Spending Persona Engine
- **Behavioral Archetypes:** Identifies your spending personality based on transaction history (e.g., *The Weekend Splurger*, *Fortress Saver*, *Balanced Strategist*).
- **5-Pillar Health Score:** Analyzes Savings Rate, Budget Discipline, Consistency, Discretionary Control, and Impulse Resistance.
- **Actionable Insights:** Algorithmic recommendations that target your biggest spending leaks and set custom cooling-off limits.

### 3. 📊 Visual Dashboard & Money Charts
- **Two views of your month:** switch between **Flow** (income to categories) and **Pump** (an income tank filling a can per category). Click any branch or can to see its expenses; the app remembers your choice. Works in light and dark mode.
- **Budget Tracking:** Real-time progress bars for category caps with visual overrun warnings.
- **Financial Goals:** Milestone prediction and savings targets.
- **Repeating payments:** Monthly and weekly payments are detected automatically and listed in Settings.

### 3b. ✨ Ask Your Money (AI)
- Numbers are calculated by the server; the AI only explains them. Every answer shows the figures it is based on and flags any amount it could not verify.
- Remembers the last few turns, and answers in English, Hindi, Gujarati or Hinglish.
- Can propose a change (set a budget, add an expense, add to a goal) but **nothing happens until you tap Confirm**.
- Privacy note in the chat: only totals, goals and recent expenses are sent to Gemini. Name, email and password never are.
- **Looks things up for you:** the assistant can search your transactions by merchant, category, dates, amounts or weekends, break spending down by category, merchant, weekday or month, and answer "Can I afford ₹40,000?" or "If I save ₹5,000 a month, when do I reach my goal?". It shows what it looked at, and every figure is checked against those lookups.
- **Weekly briefing:** every week the dashboard (and Telegram, on Sunday) shows what changed, what needs attention and up to 3 suggestions, such as moving money into a goal, that you approve with one tap.

### 3c. 🏦 Find what you missed (bank import)
- Upload a **passbook photo**, a **statement PDF** or a **bank CSV**, or **paste bank/UPI SMS** (on the web, inside the chat, or by sending it to the Telegram bot).
- FinanceAI compares it with what you saved and shows: transactions **missing** from the app, entries **saved twice**, and **amounts that differ**. Tick what to fix and apply once.
- Categories come from your own history (for example Swiggy → Food). Account and reference numbers are hidden, the file is never stored, and nothing changes until you press Apply.

### 3d. 🧭 Plan ahead and stop money leaks
- **Live voice call:** tap 🎙 Talk in Ask Your Money and speak in English, Hindi or Gujarati, like a phone call. The AI looks up your numbers while you talk but cannot change anything. Calls are limited (10 minutes each, 30 a day).
- **What-if planner:** a 12-month forecast from your last 6 months: "save ₹5,000 a month → Goa trip reached around Jun 2027", "₹40,000 phone in March: affordable or too early". Also shown as a chart inside the chat.
- **Autopilot:** rules you approve once and can pause any time: "On every salary, put 10% into my Goa goal" (at most 50%) or "Warn me when Food reaches 80% of its budget". Each salary is handled once, and every action is listed.
- **Money leak finder:** subscriptions that got more expensive ("Netflix went up ₹499 → ₹649, ₹1,800 a year"), the same charge twice within 3 days, and refunds that never arrived (tap ↩ on an expense and you are reminded after 7 days).
- **Tax helper (India):** tracks 80C (now Section 123), 80D (now Section 126), NPS 80CCD(1B) and rent through the tax year, shows limits used and left, and lets you add items like EPF by hand. These deductions count only under the **old** tax regime; it is a guide, not tax advice.

### 4. 🔐 Security & Auth
- Secure JWT authentication with hashed credentials (`bcryptjs`).
- Show/Hide interactive password visibility toggles.
- **Sign out other devices:** revokes every other login, and a password reset signs out all old logins.
- **Telegram OTP Password Reset:** One-click zero-cost reset code delivered directly to your linked Telegram account.

---

## 📸 Screenshots

> Captured from a seeded demo account (synthetic data).

### Dashboard — Flow view and Pump view of your month
![Dashboard](docs/screenshots/dashboard.png)

![Pump chart](docs/screenshots/dashboard-pump.png)

| Budgets — smart spending guardrails | Financial DNA — persona & health score |
|---|---|
| ![Budgets](docs/screenshots/budgets.png) | ![Financial DNA](docs/screenshots/financial-dna.png) |

| Savings Vault — jars with deadline pacing | Transactions — expenses tab |
|---|---|
| ![Goals](docs/screenshots/goals.png) | ![Expenses](docs/screenshots/expenses.png) |

| Peer Check — benchmarks by income tier | Reports |
|---|---|
| ![Peer Check](docs/screenshots/peer-check.png) | ![Reports](docs/screenshots/reports.png) |

| Transactions — income tab | Settings: categories, Telegram, alerts |
|---|---|
| ![Income](docs/screenshots/income.png) | ![Categories](docs/screenshots/categories.png) |

<details><summary>Login</summary>

![Login](docs/screenshots/login.png)
</details>

---

## 🛠️ Tech Stack

### Frontend
- **Framework:** React 18 (Vite)
- **Styling:** Tailwind CSS, Framer Motion
- **Icons & Visuals:** Lucide React, Recharts
- **Notifications:** React Hot Toast

### Backend
- **Runtime:** Node.js (ES Modules) & Express.js
- **Database:** PostgreSQL (`pg` connection pool)
- **Bot Engine:** `node-telegram-bot-api`
- **AI & Speech Models:**
  - Google Gemini Flash (`@google/genai`)
  - Groq Cloud Whisper Large v3 (`groq-sdk`)

---

## 🚀 Getting Started

### Prerequisites
- Node.js (v18+)
- PostgreSQL installed and running locally
- Telegram Bot Token (from [@BotFather](https://t.me/botfather))
- Free API Keys:
  - [Google AI Studio](https://aistudio.google.com/) (Gemini API)
  - [Groq Cloud](https://console.groq.com/) (Whisper API)

---

### Installation & Setup

#### 1. Clone the repository
```bash
git clone https://github.com/sanghavivraj/finance-ai-manager.git
cd finance-ai-manager
```

#### 2. Configure environment
```bash
cp server/.env.example server/.env   # then fill in JWT_SECRET, TELEGRAM_BOT_TOKEN, GEMINI_API_KEY, GROQ_API_KEY
```

#### 3a. Run with Docker (one command)
```bash
docker compose up --build            # app on http://localhost:3000
```

#### 3b. Run manually
```bash
createdb finance_manager && psql finance_manager -f database/schema.sql
cd server && npm install && npm run dev      # API on :5000
cd client && npm install && npm run dev      # UI on :3000
```

#### 4. Link Telegram
In the web app open **Category Settings → Link Telegram → Generate code**, then send `/link CODE` to your bot.

---

## 🔒 Security

- bcrypt password hashing, JWT auth, `helmet` headers, restricted CORS (`CLIENT_ORIGIN`)
- Rate limiting on login / register / password reset and on AI endpoints
- Password reset: CSPRNG 6-digit OTP, stored hashed, requires email + code, locked after 5 wrong attempts, 15 min expiry
- Telegram linking uses short-lived one-time codes (no email-only linking)
- Category on/off settings are per user

## 🧪 Tests & CI

```bash
cd server && npm test      # Vitest + Supertest, no database required
```
GitHub Actions runs server validation + tests and the client build on every push.

## 🗺️ Code map (start here if you are new)

```
server/
  index.js               starts everything: migrations, the API, the voice relay, the Telegram bot
  app.js                 the Express app: security, rate limits, and which URL goes to which route file
  routes/                one file per area (expenses, incomes, budgets, goals, ai, import, tax, autopilot…): URL -> controller
  controllers/           reads the request, checks it, calls a service, sends the answer. Keep these thin.
  services/              the real work, shared by the web app, the AI and the Telegram bot
    money.js             THE money rules: spent / saved / money left. Every screen uses this.
    ledger.js            saving expenses, incomes, goal deposits (goals stay in sync, Autopilot runs after)
    statementParse.js    reading bank CSVs and bank/UPI SMS          reconcile.js   comparing them with saved entries
    receipt.js           reading a receipt photo                      categoryKeywords.js  how categories are guessed
    leaks.js / tax.js / forecast.js / autopilot.js / briefing.js      one feature each
  ai/
    geminiClient.js      the ONLY place that talks to Gemini (model fallback, images, tool calling)
    agent.js + agentTools.js   the assistant and the read-only lookups it may use
    facts.js             numbers the AI may quote, and the checker that flags invented figures
    actions.js           AI suggestions become signed proposals that run only after the user confirms
  utils/format.js        inr(), round2(), isoDate() …  use these instead of writing your own
  migrations/            numbered SQL changes, applied once at start-up
  scripts/               end-to-end, stress, chaos and real-data tests
client/src/
  pages/                 one file per screen;  components/  reusable pieces;  lib/queries.js  all data fetching (React Query)
  utils/currency.js      formatINR() / formatINRExact();   utils/ui.js  shared form styles
```

**How one request flows:** `routes/expense.routes.js` → `controllers/expense.controller.js` (check input) → `services/ledger.js` (save in one database transaction) → back to the browser → `lib/queries.js` refreshes every screen.

**Reuse before you write:** money totals → `services/money.js`; saving money → `services/ledger.js`; any AI call → `ai/geminiClient.js`; rupees and dates → `utils/format.js` (server) or `utils/currency.js` (client); category guesses → `services/categoryKeywords.js`.

**Adding a feature, step by step:** 1) put the logic in a new file in `services/` (no Express inside, so it can be tested alone); 2) add a small route + controller that calls it; 3) add a unit test in `server/tests/` and a check in an end-to-end script; 4) for a database change, add the next numbered file in `migrations/`; 5) on the client, fetch it with React Query and add the component.

## How it is built

```
client/  React + Vite. All server data goes through one shared cache (src/lib/queries.js, React Query).
server/
  services/money.js     THE one place that decides what is "spending", "saving" and "money left".
  services/ledger.js    money-moving operations (add expense, deposit to goal, set budget), used by the web, the AI and the bot
  services/nudges.js    Telegram alerts (80% / 100% budget, unusual day, Sunday summary), sent at most once each
  services/merchantMemory.js  learns which category you use for a merchant
  ai/facts.js           the numbers the AI may talk about (calculated in code, never by the AI)
  ai/ask.js             Ask Your Money: answer + "based on" sources + figure check + optional proposal
  ai/actions.js         AI can only PROPOSE a change; it runs after you confirm (signed, 10 min, single use)
  validation/schemas.js one zod schema per write endpoint
  migrations/           versioned SQL, applied once each at startup (config/migrate.js)
```

## Testing

| What | Command |
| --- | --- |
| Unit tests (no database) | `cd server && npm test` / `cd client && npm test` |
| Real-database checks (rollover, goals, rollback) | `cd server && DB_NAME=finance_test npm run test:integration` |
| Every feature over HTTP (scratch DB!) | `cd server && BASE=http://localhost:5051 npm run test:e2e` |
| Dashboard / DNA / Peer strict checks | `cd server && BASE=http://localhost:5051 npm run test:strict` |
| Password reset by email (fake mail server) | `cd server && node scripts/e2e-email.mjs` |
| AI quality, against the real AI | `cd server && BASE=http://localhost:5051 node scripts/ai-eval.mjs` |
| Browser end to end | `cd client && BASE=http://localhost:3012 npm run test:e2e` |

Start the test API with `REGISTER_RATE_MAX=5000 RESET_RATE_MAX=5000` (the tests create many users) and **never against your real database**. Optional settings: `AI_DAILY_LIMIT` (AI questions per user per day, default 150), `LOG_REQUESTS=1` (one JSON log line per request), `GET /api/health/deep` for uptime monitors.

## 🔥 Load and stress testing

We tested FinanceAI with thousands of fake users at the same time to see how much it can handle.

**How it was tested**
- Every fake user had their own account and used the app like a real person, about once every 5 seconds: add, edit and delete expenses, add income, save into goals, change budgets, open the dashboard, reports, Financial DNA and Peer Check, and ask the AI.
- The database held **100,005 accounts and 2.25 million expenses**, including 5 heavy accounts with **250,000 expenses each**.
- The AI, Telegram and email were replaced by local stand-ins, so only this app was measured. Everything ran on a separate test database.
- Everything ran on one laptop (app, database and test tool sharing 10 CPU cores). A real server will give different numbers.

**What it handles (measured)**

| Test | Result |
| --- | --- |
| People using the app at the same time, still fast (95% of answers under 0.1 s) | **6,000** |
| People using the app at the same time before it starts turning half of them away | **19,000** |
| Requests answered per second | **about 1,860** |
| Expenses and other changes saved per second | **up to 562** |
| Logins per second | **138–186** |
| New sign-ups per second | **139–156** |
| Sudden jump from 4,000 to 16,000 people in one second | no crash, no timeouts, answers in 0.11 s |
| 5,000 people for 15 minutes non-stop | 99.67% success, no memory leaks |
| Back to normal after overload | **about 1 second**, no restart needed |
| Heavy account with 250,000 expenses | every page under 0.25 s |

**Is the data safe under this load?**
- More than **600,000 saved expenses, 86,000 incomes and 184,000 goal deposits** were checked after the tests: nothing lost and nothing saved twice.
- Every goal balance exactly matches the money put into it, and dashboard balances match the database.
- **43,332 attempts** to change or delete another user's data: **all refused**.
- When the server is too busy, it answers "busy, try again" at once, and those requests are never half-saved.

**Run it yourself** (scratch database only; the scripts refuse to run against `finance_manager`):

```bash
cd server
DB_NAME=finance_chaos USERS=100000 HISTORY=10 WHALES=5 WHALE_ROWS=250000 node scripts/chaos/seed.mjs
MOCK_LATENCY_MS=800 node scripts/chaos/mock-gemini.mjs &          # local stand-in for the AI
# start the API with DB_NAME=finance_chaos GEMINI_API_KEY=mock GEMINI_BASE_URL=http://localhost:5099 METRICS_FILE=metrics.jsonl
BASE=http://localhost:5051 node scripts/chaos/auth-storm.mjs
OUT=out MODE=ramp START=2000 STEP=2000 FINE_STEP=1000 METRICS_FILE=metrics.jsonl node scripts/chaos/run.mjs
JOURNALS=out BASE=http://localhost:5051 node scripts/chaos/audit.mjs
```

## 🧠 AI tested on real data

The AI features were tested with the real Gemini model on a copy of a real database (the original was never changed), plus one realistic 6-month account. Every expected rupee amount was calculated separately with SQL, and the AI's answer had to contain it exactly.

| What was tested | Result |
| --- | --- |
| AI assistant exam: lookups, plans, leaks, tax, follow-up questions, actions after Confirm, security, honesty, real accounts | **29 / 29 (100%)**, typical answer 1.7 s |
| Languages: Hindi, Gujarati, Hinglish answers in the right script with exact amounts | **5 / 5 (100%)** |
| Passbook reading: clean scan, PDF, tilted phone photo, dark low-quality photo (16 rows each) | **64 / 64 rows exact (100%)**, about 15 s a page |
| Live voice call (real Gemini Live): English and Hindi | heard correctly, exact amount, answer starts in 0.3–0.8 s |
| Bank SMS reader: 18 messages from 7 banks, including OTP, offers, failed payments and future debits | **18 / 18 (100%)** |
| Weekly briefing, leaks, tax, planner and Autopilot checked against SQL | **16 / 16 (100%)** |

**Problems the real-data test found, and fixed:** the AI once did hidden maths and gave a wrong total (it must now use a lookup, and hidden maths is flagged); tilted phone photos shifted dates by one line (bank pages now use Gemini's stronger flash model: 3/16 → 16/16 rows right); salary SMS from companies named "… Limited" were ignored; the AI-written weekly summary was always rejected by its own checker; raw AI provider errors could reach users; Hindi voice answers came out in Hinglish.

**Limits:** the free Gemini plan allows 15 requests a minute per model, so many users at once need a paid plan; Gujarati voice and a live Telegram bot were not tested; the realistic account is test data, built to look like real use.

Run it yourself (on a copy of your database only): `scripts/real-eval/seed-real-life.mjs`, `ai-strict.mjs`, `passbook.mjs`, `voice.mjs` and `features.mjs` in `server/`.
