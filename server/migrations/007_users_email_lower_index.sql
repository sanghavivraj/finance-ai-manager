-- Found by the load test: login, forgot-password and reset look users up by LOWER(email),
-- which could not use the plain email index, so every login scanned the whole users table.
CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email));
