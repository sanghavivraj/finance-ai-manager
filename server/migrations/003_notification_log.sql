-- Remembers which Telegram nudges were already sent, so nobody gets the same alert twice.
CREATE TABLE IF NOT EXISTS notification_log (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind    VARCHAR(30) NOT NULL,
  dedupe_key VARCHAR(100) NOT NULL,
  sent_at TIMESTAMP NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, kind, dedupe_key)
);
