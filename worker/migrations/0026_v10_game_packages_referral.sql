-- V10: admin-uploaded game packages (stored in D1, served from /gamepkg/...) and referral / commission ledger.
CREATE TABLE IF NOT EXISTS game_packages (
  id TEXT PRIMARY KEY,
  game_code TEXT NOT NULL,
  version TEXT NOT NULL,
  category_code TEXT NOT NULL,
  entrypoint TEXT NOT NULL,
  sha256 TEXT NOT NULL CHECK (length(sha256)=64),
  size_bytes INTEGER NOT NULL,
  file_count INTEGER NOT NULL,
  manifest_json TEXT NOT NULL,
  math_json TEXT,
  status TEXT NOT NULL DEFAULT 'UPLOADED' CHECK (status IN ('UPLOADED','PUBLISHED','ARCHIVED')),
  uploaded_by TEXT NOT NULL,
  uploaded_at TEXT NOT NULL,
  published_at TEXT,
  UNIQUE (game_code, version)
);
CREATE TABLE IF NOT EXISTS game_files (
  game_code TEXT NOT NULL,
  version TEXT NOT NULL,
  path TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  content BLOB NOT NULL,
  PRIMARY KEY (game_code, version, path)
);

-- Referral program. DISABLED by default: the owner has not yet confirmed the commission policy.
CREATE TABLE IF NOT EXISTS referral_codes (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS referral_bindings (
  invitee_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  inviter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bound_at TEXT NOT NULL,
  CHECK (invitee_id <> inviter_id)
);
CREATE INDEX IF NOT EXISTS idx_referral_inviter ON referral_bindings(inviter_id);
CREATE TABLE IF NOT EXISTS referral_commissions (
  id TEXT PRIMARY KEY,
  inviter_id TEXT NOT NULL REFERENCES users(id),
  invitee_id TEXT NOT NULL REFERENCES users(id),
  day_bkk TEXT NOT NULL,
  base_amount REAL NOT NULL,
  rate_percent REAL NOT NULL,
  amount REAL NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'CREDITED',
  created_at TEXT NOT NULL,
  UNIQUE (invitee_id, day_bkk)
);
CREATE INDEX IF NOT EXISTS idx_referral_comm_inviter ON referral_commissions(inviter_id, day_bkk);
INSERT OR IGNORE INTO platform_settings (setting_key,setting_value,updated_at,updated_by) VALUES
 ('referral_enabled','0',CURRENT_TIMESTAMP,'SYSTEM'),
 ('referral_commission_rate_percent','0',CURRENT_TIMESTAMP,'SYSTEM'),
 ('referral_min_daily_net_loss','100',CURRENT_TIMESTAMP,'SYSTEM');
