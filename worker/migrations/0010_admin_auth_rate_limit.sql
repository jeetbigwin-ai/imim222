CREATE TABLE IF NOT EXISTS admin_auth_attempts (
  id TEXT PRIMARY KEY,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_auth_ip_time ON admin_auth_attempts(ip_hash,created_at DESC);
