-- BWIN999 Migration 0003: Auth Sessions, Admin Sessions, Extended Game Config & Check-ins
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS user_sessions (
token_hash TEXT PRIMARY KEY,
user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
expires_at TEXT NOT NULL,
created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_sessions (
token_hash TEXT PRIMARY KEY,
admin_id TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
role_code TEXT NOT NULL,
expires_at TEXT NOT NULL,
created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_checkins (
id TEXT PRIMARY KEY,
user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
cycle_date_bkk TEXT NOT NULL,
reward_amount REAL NOT NULL DEFAULT 0.0,
created_at TEXT NOT NULL,
UNIQUE(user_id, cycle_date_bkk)
);
ALTER TABLE games ADD COLUMN name_th TEXT;
ALTER TABLE games ADD COLUMN integration_type TEXT NOT NULL DEFAULT 'PLATFORM_MANAGED';
ALTER TABLE games ADD COLUMN thumbnail_url TEXT;
ALTER TABLE games ADD COLUMN is_listed INTEGER NOT NULL DEFAULT 1;
ALTER TABLE games ADD COLUMN provider_supports_rtp INTEGER NOT NULL DEFAULT 0;
ALTER TABLE games ADD COLUMN updated_by TEXT;
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin ON admin_sessions(admin_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_games_listed_maint ON games(is_active, is_listed, is_maintenance, sort_order);
