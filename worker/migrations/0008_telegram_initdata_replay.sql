CREATE TABLE IF NOT EXISTS telegram_initdata_replays (
  initdata_hash TEXT PRIMARY KEY,
  auth_date INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_telegram_initdata_expiry ON telegram_initdata_replays(expires_at);
