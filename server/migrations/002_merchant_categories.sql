-- What category does THIS user usually put a merchant in? (learned from their own entries and corrections)
CREATE TABLE IF NOT EXISTS merchant_categories (
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  merchant_key VARCHAR(80) NOT NULL,
  category_id INT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  hits        INT NOT NULL DEFAULT 1,
  corrected   BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at  TIMESTAMP NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, merchant_key, category_id)
);
CREATE INDEX IF NOT EXISTS idx_merchant_categories_lookup ON merchant_categories (user_id, merchant_key);
