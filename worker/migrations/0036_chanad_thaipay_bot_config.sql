-- CHANAD-only THAIPAY Bot identity reservation. No payment/withdrawal transactions are enabled by this migration.
CREATE TABLE IF NOT EXISTS thaipay_bot_config (
  id INTEGER PRIMARY KEY CHECK(id=1),
  bot_token_ciphertext TEXT NOT NULL,
  bot_id TEXT NOT NULL,
  bot_username TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'MAINTENANCE' CHECK(status IN ('MAINTENANCE','CONFIGURED')),
  transactions_enabled INTEGER NOT NULL DEFAULT 0 CHECK(transactions_enabled=0),
  updated_at TEXT NOT NULL,
  updated_by TEXT
);
