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

We pushed FinanceAI until it broke, found why, fixed it, and ran the same test again.

**How it was tested**
- Fake users, each with their own account and login, used the app like real people about every 5 seconds: add, edit and delete expenses, add income, deposit to goals, change budgets, open the dashboard, reports, Financial DNA and Peer Check, ask the AI, and try to touch other users' data (always refused).
- The database held 100,005 accounts and 2.25 million expenses, including 5 heavy accounts with 250,000 expenses each.
- The AI, Telegram and email were replaced by local stand-ins, so only this app was tested. Everything ran on a scratch database, never on real data.
- Stages: logins and sign-ups storm, step-up until it breaks, sudden 4x crowd, 15-minute soak, recovery without restart, and a money audit.
- Speed target: 95% of reads and writes under 0.5 s with under 1% errors.
- All of it ran on one laptop (app, database and load generator sharing 10 CPU cores), so a real server will give different absolute numbers.

**Results (measured)**

| | Before fixes | After fixes |
| --- | --- | --- |
| Most active users within the speed target | under 2,000 | **6,000** |
| Breaking point (half of requests fail) | 14,000 users, 0 writes saved | **19,000 users**, still ~500 writes/s saved |
| Most successful requests per second | ~755 | **~1,861** |
| Most saved writes per second | 209 | **562** |
| Recovery after overload, no restart | 61 s | **~1 s** |
| Logins per second | 70–109 | **138–186** |
| Sign-ups per second | 74–100 | **139–156** |

- **Sudden crowd** (4,000 → 16,000 users at once): no crash, no timeouts, p95 0.11 s, back to normal at once.
- **Soak** (5,000 users for 15 minutes): 99.67% success, p95 0.09 s, memory flat (no leaks).
- **Money audit** after all runs: every goal balance equals its confirmed deposits, dashboard balances match the database, 0 lost or duplicated writes in the clean audited run, and 0 leaks in 43,332 attempts to change another user's data. Requests refused with "busy" (503) were never saved.

**Problems found and fixed**
1. No index on incomes: every income lookup read the whole table. Added an index (migration 006).
2. Login looked up `LOWER(email)` without a matching index: every login read every user. Added an index (migration 007), 29 ms → 0.02 ms.
3. Monthly totals used `EXTRACT(MONTH FROM date)`, which cannot use an index: heavy accounts read all their expenses. Rewritten as date ranges with the same results.
4. Endless waiting line for database connections: under overload every request timed out. Now the server answers "busy, try again" (503) at once when too many requests are waiting, so the rest stay fast.
5. Login lockout bug: about 20 people logging in at once from one network locked everyone out, even with correct passwords. Failed logins are now counted per network and email; wrong-password protection still works.
6. Password hashing used only 4 threads. Now one per CPU core (same hash strength).

**Next bottleneck:** one Node.js process uses 100% of one CPU core. Running several server processes is the next step.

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
