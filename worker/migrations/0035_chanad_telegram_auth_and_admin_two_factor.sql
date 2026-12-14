-- CHANAD 1.4 foundation: first-party Telegram member auth and two-step fixed-password admin access.
-- Additive only; safe for a newly provisioned CHANAD D1 and does not attach to legacy databases.
ALTER TABLE users ADD COLUMN telegram_password_setup_required INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS telegram_login_challenges (
  id TEXT PRIMARY KEY,
  challenge_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','COMPLETED','EXPIRED','CONSUMED')),
  purpose TEXT NOT NULL DEFAULT 'LOGIN' CHECK(purpose IN ('LOGIN','BIND')),
  user_id TEXT REFERENCES users(id),
  telegram_user_id TEXT,
  expires_at TEXT NOT NULL,
  completed_at TEXT,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_telegram_login_challenge_expiry ON telegram_login_challenges(status,expires_at);

CREATE TABLE IF NOT EXISTS telegram_admin_login_challenges (
  chat_id TEXT PRIMARY KEY,
  first_verified_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_telegram_admin_login_expiry ON telegram_admin_login_challenges(expires_at);

INSERT OR IGNORE INTO platform_settings(setting_key,setting_value,updated_at,updated_by) VALUES
 ('telegram_member_login_enabled','1',CURRENT_TIMESTAMP,'SYSTEM'),
 ('telegram_member_welcome_enabled','1',CURRENT_TIMESTAMP,'SYSTEM');

CREATE TABLE IF NOT EXISTS telegram_login_ip_limits (
  ip_hash TEXT NOT NULL,
  window_start TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(ip_hash,window_start)
);

CREATE TABLE IF NOT EXISTS telegram_notification_outbox (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  message TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','PROCESSING','SENT','FAILED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  processing_at TEXT,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_telegram_notification_outbox_due ON telegram_notification_outbox(status,next_attempt_at,created_at);
