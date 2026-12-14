-- CHANAD 1.1: public login-page feedback inbox. Additive; no existing records are modified.
CREATE TABLE IF NOT EXISTS customer_feedback (
  id TEXT PRIMARY KEY,
  account_contact TEXT NOT NULL,
  problem TEXT NOT NULL,
  contact_method TEXT NOT NULL CHECK(contact_method IN ('TELEGRAM','PHONE','WHATSAPP')),
  contact_value TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','IN_PROGRESS','RESOLVED','IGNORED')),
  admin_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  resolved_at TEXT,
  resolved_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_customer_feedback_status_created ON customer_feedback(status, created_at DESC);

-- Store only a short-lived hash bucket for abuse throttling; never persist raw client IPs.
CREATE TABLE IF NOT EXISTS customer_feedback_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  request_count INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_customer_feedback_rate_window ON customer_feedback_rate_limits(window_started_at);
