-- CHANAD 1.3: account recovery challenge lifecycle and per-account announcement acknowledgements.
-- Additive only: existing users, wallets, orders and ledger rows are not rewritten.
ALTER TABLE announcements ADD COLUMN announcement_number TEXT NOT NULL DEFAULT '';
UPDATE announcements SET announcement_number=id WHERE announcement_number='';
CREATE UNIQUE INDEX IF NOT EXISTS idx_announcements_number_unique ON announcements(announcement_number) WHERE announcement_number<>'';
ALTER TABLE users ADD COLUMN email_ciphertext TEXT;
ALTER TABLE users ADD COLUMN email_lookup_hash TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lookup_hash ON users(email_lookup_hash) WHERE email_lookup_hash IS NOT NULL AND email_lookup_hash <> '';
ALTER TABLE captcha_challenges ADD COLUMN failed_attempts INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS account_recovery_challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email_code_hash TEXT NOT NULL,
  reset_token_hash TEXT,
  pending_email_ciphertext TEXT,
  purpose TEXT NOT NULL DEFAULT 'RECOVERY' CHECK(purpose IN ('RECOVERY','BIND_EMAIL')),
  expires_at TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  email_verified_at TEXT,
  trade_verified_at TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_recovery_user_sent ON account_recovery_challenges(user_id, sent_at);
CREATE INDEX IF NOT EXISTS idx_recovery_expiry ON account_recovery_challenges(expires_at);
CREATE TABLE IF NOT EXISTS account_recovery_ip_limits (
  ip_hash TEXT NOT NULL,
  window_start TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(ip_hash, window_start)
);
CREATE TABLE IF NOT EXISTS user_announcement_acknowledgements (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  announcement_number TEXT NOT NULL,
  acknowledged_at TEXT NOT NULL,
  PRIMARY KEY(user_id, announcement_number)
);
CREATE INDEX IF NOT EXISTS idx_user_announcement_ack ON user_announcement_acknowledgements(user_id, announcement_number);
