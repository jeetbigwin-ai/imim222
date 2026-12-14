-- V10.2: immutable claim history for the fixed 2.5% turnover rebate.
CREATE TABLE IF NOT EXISTS rebate_claims (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL UNIQUE,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  turnover_amount REAL NOT NULL CHECK (turnover_amount > 0),
  rate_percent REAL NOT NULL CHECK (rate_percent = 2.5),
  amount REAL NOT NULL CHECK (amount > 0),
  ledger_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rebate_claims_user_created ON rebate_claims(user_id, created_at DESC);
