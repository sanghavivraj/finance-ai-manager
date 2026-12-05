# Steps to take FinanceAI Manager from 8/10 to 9/10

No deployment and no money needed. Every step is free and is tested before we move on.
Rule for every step: write the code, test it, then ask before committing. No co-author line.

## Where we are (8/10)

Done: one shared money-rules module, versioned migrations, input validation, "sign out everywhere",
a checked AI with confirm-first actions, Telegram alerts, merchant learning, repeating payments,
Flow and Pump charts, dark mode, about 500 end-to-end checks, passing CI, no leaked secrets,
Lighthouse 99 / 100 / 100 / 100 on the login page.

Not done: login token is still in localStorage, no email verification, no way to find missed
transactions, no error tracking, some SQL still inside old controllers, Lighthouse only tested the login page.

## Step 1. Safer login (httpOnly cookie)

Why: a script on the page can read localStorage. A cookie that JavaScript cannot read is safer.

- [ ] Server sets the login token in an `httpOnly`, `SameSite=Lax` cookie (`Secure` when on HTTPS) at login and register.
- [ ] Auth middleware reads the cookie (keep the Authorization header working for the tests and the bot).
- [ ] Logout and "sign out everywhere" clear the cookie.
- [ ] Add CSRF protection for write requests (SameSite plus a custom header check).
- [ ] Client stops saving the token in localStorage; axios sends cookies (`withCredentials`).
- [ ] Update the e2e scripts and the browser test.

Done when: no token in localStorage, login/logout/refresh work, wrong-origin writes are refused,
all test suites green.

## Step 2. Bank statement import (find missed transactions)

Why: this answers "did I miss an expense or income?" without any bank login. No regulation, no bank secrets.

- [ ] Upload a bank statement (CSV first; PDF later if time). Max size and type checks, never stored longer than needed.
- [ ] Parser for the common Indian bank CSV layouts (date, description, debit, credit, balance); the user can map columns if the layout is unknown.
- [ ] Match each statement row with existing expenses and income (same amount, date within 2 days, similar merchant).
- [ ] Screen "You may have missed these": unmatched rows, with a suggested category from merchant memory.
- [ ] One tap to add a row, or ignore it. Adding goes through the shared ledger service so budgets and goals update.
- [ ] Skip duplicates if the same file is uploaded twice.
- [ ] Tests: parser (several layouts), matching (exact, near, none), duplicates, bad files, huge files.

Done when: a sample statement with 5 missing rows shows exactly those 5, adding them updates the dashboard,
uploading again adds nothing new.

## Step 3. Email verification

Why: stops fake sign-ups and makes password reset safer.

- [ ] New `email_verified` column (migration 006).
- [ ] Send a verification link or code on register (free test mail server in development, normal SMTP settings in real use).
- [ ] Unverified users can log in but see a clear "verify your email" banner; sensitive actions need a verified email.
- [ ] Resend with a rate limit.
- [ ] Extend the fake-mail e2e test.

Done when: register, receive mail, verify, banner disappears; wrong or expired codes are refused.

## Step 4. Error tracking and a health view

- [ ] Central error logger with the request id (already added) written to a log file in JSON.
- [ ] Optional Sentry hook that switches on only when `SENTRY_DSN` is set (free tier).
- [ ] Admin-only or local-only `/api/health/deep` details (database time, migration version).

Done when: a forced error shows up in the log with its request id and no secrets.

## Step 5. Clean-up

- [ ] Move the SQL still inside old controllers into the services layer (one controller at a time, tests after each).
- [ ] Run Lighthouse on the logged-in pages (pass a token) and fix what it finds.
- [ ] Retake the old screenshots (Financial DNA, Peer Check, Reports, Login).
- [ ] Add the browser end-to-end test to the CI workflow.
- [ ] Re-count the numbers in the presentation and README (tests, routes, tables).

## Not planned (and why)

- Linking a real bank account: in India this needs the regulated Account Aggregator system and a registered
  company, plus a large security duty. Statement import gives the same benefit safely. A sandbox demo with
  fake data is possible later.
- Deployment: costs money. Free tiers exist later if wanted.

## Order

1. httpOnly cookie  2. Statement import  3. Email verification  4. Error tracking  5. Clean-up
