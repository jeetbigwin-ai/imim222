-- CHANAD V10.4 foundation. Additive only: no existing financial/game/user rows are deleted or rewritten.
CREATE TABLE IF NOT EXISTS telegram_user_links (
  telegram_user_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  telegram_username TEXT,
  first_name TEXT,
  linked_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS affiliate_review_cases (
  id TEXT PRIMARY KEY,
  invitee_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  inviter_id TEXT NOT NULL REFERENCES users(id),
  review_status TEXT NOT NULL DEFAULT 'PENDING' CHECK(review_status IN ('PENDING','APPROVED','REJECTED')),
  deposit_total REAL NOT NULL DEFAULT 0,
  valid_turnover REAL NOT NULL DEFAULT 0,
  ip_match_count INTEGER NOT NULL DEFAULT 0,
  device_match_count INTEGER NOT NULL DEFAULT 0,
  evidence_json TEXT NOT NULL DEFAULT '{}',
  review_note TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_affiliate_review_status ON affiliate_review_cases(review_status,created_at);
CREATE TABLE IF NOT EXISTS affiliate_member_qualification (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  inviter_id TEXT NOT NULL REFERENCES users(id),
  deposit_total REAL NOT NULL DEFAULT 0,
  valid_turnover REAL NOT NULL DEFAULT 0,
  threshold_reached_at TEXT,
  review_case_id TEXT REFERENCES affiliate_review_cases(id),
  qualification_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK(qualification_status IN ('PENDING_REVIEW','QUALIFIED','REJECTED')),
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_affiliate_qualification_inviter ON affiliate_member_qualification(inviter_id,qualification_status);
CREATE TABLE IF NOT EXISTS affiliate_monthly_commissions (
  id TEXT PRIMARY KEY,
  inviter_id TEXT NOT NULL REFERENCES users(id),
  invitee_id TEXT NOT NULL REFERENCES users(id),
  month_bkk TEXT NOT NULL,
  valid_turnover REAL NOT NULL DEFAULT 0,
  turnover_rate REAL NOT NULL DEFAULT 2,
  turnover_commission REAL NOT NULL DEFAULT 0,
  net_loss REAL NOT NULL DEFAULT 0,
  loss_rate REAL NOT NULL DEFAULT 35,
  loss_commission REAL NOT NULL DEFAULT 0,
  total_commission REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK(status IN ('PENDING_REVIEW','APPROVED','CREDITED','VOIDED')),
  created_at TEXT NOT NULL,
  UNIQUE(invitee_id,month_bkk)
);
CREATE INDEX IF NOT EXISTS idx_affiliate_monthly_inviter ON affiliate_monthly_commissions(inviter_id,month_bkk,status);
CREATE TABLE IF NOT EXISTS telegram_exclusive_links (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  link_code TEXT NOT NULL UNIQUE,
  click_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS chanad_red_envelope_campaigns (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  template_key TEXT NOT NULL,
  audience_json TEXT NOT NULL DEFAULT '{}',
  total_amount REAL NOT NULL DEFAULT 0,
  share_count INTEGER NOT NULL DEFAULT 0,
  amount_mode TEXT NOT NULL DEFAULT 'RANDOM' CHECK(amount_mode IN ('FIXED','RANDOM')),
  min_deposit REAL NOT NULL DEFAULT 0,
  min_turnover REAL NOT NULL DEFAULT 0,
  vip_level INTEGER NOT NULL DEFAULT 0,
  per_user_limit INTEGER NOT NULL DEFAULT 1,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','SCHEDULED','SENT','CLOSED','CANCELLED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chanad_red_envelope_claims (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES chanad_red_envelope_campaigns(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'CLAIMED' CHECK(status IN ('CLAIMED','PAID','VOIDED')),
  claimed_at TEXT NOT NULL,
  UNIQUE(campaign_id,user_id,id)
);
CREATE TABLE IF NOT EXISTS telegram_broadcast_jobs (
  id TEXT PRIMARY KEY,
  bot_kind TEXT NOT NULL CHECK(bot_kind IN ('FRONTEND','ADMIN')),
  audience_json TEXT NOT NULL,
  content_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','QUEUED','SENDING','COMPLETED','FAILED','CANCELLED')),
  total_count INTEGER NOT NULL DEFAULT 0,
  success_count INTEGER NOT NULL DEFAULT 0,
  failure_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE TABLE IF NOT EXISTS telegram_broadcast_results (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES telegram_broadcast_jobs(id),
  telegram_chat_id TEXT NOT NULL,
  delivery_status TEXT NOT NULL CHECK(delivery_status IN ('SENT','FAILED')),
  error_code TEXT,
  attempted_at TEXT NOT NULL
);
INSERT OR IGNORE INTO platform_settings(setting_key,setting_value,updated_at,updated_by) VALUES
 ('chanad_brand_name','CHANAD',CURRENT_TIMESTAMP,'SYSTEM'),
 ('affiliate_min_deposit','2000',CURRENT_TIMESTAMP,'SYSTEM'),
 ('affiliate_min_valid_turnover','10000',CURRENT_TIMESTAMP,'SYSTEM'),
 ('affiliate_turnover_rate_percent','2',CURRENT_TIMESTAMP,'SYSTEM'),
 ('affiliate_net_loss_rate_percent','35',CURRENT_TIMESTAMP,'SYSTEM'),
 ('affiliate_qualification_requires_review','1',CURRENT_TIMESTAMP,'SYSTEM'),
 ('affiliate_monthly_calculation','BANGKOK_CALENDAR_MONTH',CURRENT_TIMESTAMP,'SYSTEM'),
 ('affiliate_agent_upgrade_valid_members','6',CURRENT_TIMESTAMP,'SYSTEM');
