-- Sign out everywhere: every login token carries this number; bumping it cancels all older tokens.
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 0;
-- Telegram nudges (budget warnings, weekly summary) can be switched off per user.
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_alerts BOOLEAN NOT NULL DEFAULT TRUE;
