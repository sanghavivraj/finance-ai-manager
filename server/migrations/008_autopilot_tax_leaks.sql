-- Autopilot: rules the user approves once (e.g. "on salary day put 10% into my Goa goal"). Each can be paused.
CREATE TABLE IF NOT EXISTS autopilot_rules (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(30) NOT NULL,
  params JSONB NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_autopilot_rules_user ON autopilot_rules (user_id);
-- Every time a rule acted: run_key makes each run happen at most once (one salary = one transfer).
CREATE TABLE IF NOT EXISTS autopilot_runs (
  id SERIAL PRIMARY KEY,
  rule_id INT NOT NULL REFERENCES autopilot_rules(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  run_key TEXT NOT NULL,
  result JSONB NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (rule_id, run_key)
);
CREATE INDEX IF NOT EXISTS idx_autopilot_runs_user ON autopilot_runs (user_id, created_at DESC);

-- Tax helper: items the user adds by hand (e.g. EPF from salary) and detected items they exclude.
CREATE TABLE IF NOT EXISTS tax_items (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fy INT NOT NULL,                       -- tax year start: 2026 = 1 Apr 2026 to 31 Mar 2027
  section VARCHAR(20) NOT NULL,
  label VARCHAR(80),
  amount NUMERIC(12,2),
  date DATE,
  expense_id INT REFERENCES expenses(id) ON DELETE CASCADE,
  kind VARCHAR(10) NOT NULL DEFAULT 'manual',   -- manual | exclude
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tax_items_user_fy ON tax_items (user_id, fy);

-- Money leaks: alerts the user dismissed, and expenses where a refund is expected.
CREATE TABLE IF NOT EXISTS leak_dismissals (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  leak_key TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, leak_key)
);
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS refund_expected_at TIMESTAMP;
