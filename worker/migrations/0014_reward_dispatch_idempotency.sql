CREATE TABLE IF NOT EXISTS reward_dispatch_groups (
  id TEXT PRIMARY KEY,
  recipient_mode TEXT NOT NULL,
  recipient_ids_json TEXT NOT NULL,
  reward_type TEXT NOT NULL,
  amount REAL NOT NULL,
  reward_name TEXT NOT NULL,
  remark TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL REFERENCES admin_users(id),
  created_at TEXT NOT NULL
);
