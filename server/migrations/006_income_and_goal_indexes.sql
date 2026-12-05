-- Found by the load test: every income lookup scanned the whole incomes table (no user index),
-- and goal ledgers were looked up by goal_id without an index.
CREATE INDEX IF NOT EXISTS idx_incomes_user_date ON incomes (user_id, date);
CREATE INDEX IF NOT EXISTS idx_expenses_goal ON expenses (goal_id) WHERE goal_id IS NOT NULL;
