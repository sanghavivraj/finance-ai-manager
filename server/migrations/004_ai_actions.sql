-- Audit trail: every change the AI proposed and the user confirmed.
CREATE TABLE IF NOT EXISTS ai_actions (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(30) NOT NULL,
  params JSONB NOT NULL,
  summary TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
