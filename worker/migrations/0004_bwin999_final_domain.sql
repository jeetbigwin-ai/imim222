-- BWIN999 final-domain migration. Additive: preserves old lottery history and wallet records.
PRAGMA foreign_keys = ON;

-- Separate enabled state from customer-facing visibility.
ALTER TABLE games ADD COLUMN is_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE games ADD COLUMN is_visible INTEGER NOT NULL DEFAULT 1;
ALTER TABLE games ADD COLUMN release_status TEXT NOT NULL DEFAULT 'UNPUBLISHED';
ALTER TABLE games ADD COLUMN release_url TEXT;
ALTER TABLE games ADD COLUMN entrypoint_path TEXT;
ALTER TABLE games ADD COLUMN manifest_sha256 TEXT;
ALTER TABLE games ADD COLUMN published_at TEXT;
ALTER TABLE games ADD COLUMN disabled_reason TEXT;

ALTER TABLE user_payment_accounts ADD COLUMN account_type TEXT NOT NULL DEFAULT 'THAI_BANK';
ALTER TABLE user_payment_accounts ADD COLUMN network TEXT;
ALTER TABLE user_payment_accounts ADD COLUMN available_for_withdraw_at TEXT;
ALTER TABLE user_payment_accounts ADD COLUMN updated_at TEXT;
ALTER TABLE user_payment_accounts ADD COLUMN deleted_at TEXT;

ALTER TABLE deposit_orders ADD COLUMN channel_type TEXT NOT NULL DEFAULT 'THAI_QR';
ALTER TABLE deposit_orders ADD COLUMN actual_payment_amount REAL;
ALTER TABLE deposit_orders ADD COLUMN exchange_rate REAL;
ALTER TABLE deposit_orders ADD COLUMN tx_hash TEXT;
ALTER TABLE deposit_orders ADD COLUMN payer_account TEXT;
ALTER TABLE deposit_orders ADD COLUMN paid_at TEXT;
ALTER TABLE deposit_orders ADD COLUMN admin_note TEXT;

ALTER TABLE withdrawal_orders ADD COLUMN refund_on_reject INTEGER NOT NULL DEFAULT 1;
ALTER TABLE withdrawal_orders ADD COLUMN payment_snapshot TEXT;
ALTER TABLE withdrawal_orders ADD COLUMN risk_review_status TEXT NOT NULL DEFAULT 'PENDING';

ALTER TABLE reward_records ADD COLUMN campaign_id TEXT;
ALTER TABLE reward_records ADD COLUMN wagering_multiplier REAL NOT NULL DEFAULT 0;
ALTER TABLE reward_records ADD COLUMN expires_at TEXT;
ALTER TABLE reward_records ADD COLUMN source_reference TEXT;

ALTER TABLE game_records ADD COLUMN round_id TEXT;
ALTER TABLE game_records ADD COLUMN game_version TEXT;
ALTER TABLE game_records ADD COLUMN idempotency_key TEXT;
ALTER TABLE game_records ADD COLUMN outcome_json TEXT;

ALTER TABLE admin_users ADD COLUMN telegram_user_id TEXT;
ALTER TABLE admin_users ADD COLUMN is_primary INTEGER NOT NULL DEFAULT 0;
ALTER TABLE admin_sessions ADD COLUMN second_factor_at TEXT;
ALTER TABLE telegram_callbacks ADD COLUMN status TEXT NOT NULL DEFAULT 'RECEIVED';
ALTER TABLE telegram_callbacks ADD COLUMN error_message TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_game_records_idempotency ON game_records(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_primary_telegram ON admin_users(telegram_user_id) WHERE telegram_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_deposit_orders_active_amount ON deposit_orders(payable_amount, status);
CREATE INDEX IF NOT EXISTS idx_game_records_created_user ON game_records(created_at, user_id);
CREATE INDEX IF NOT EXISTS idx_game_records_user_created ON game_records(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_reward_records_user_status ON reward_records(user_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_inbox_user_read_created ON user_notifications(user_id, is_read, created_at);

-- Keep the legacy lottery category and its records for audit/history, but remove it from the live lobby.
UPDATE game_categories SET is_visible = 0 WHERE code = 'lottery';
UPDATE games SET is_active = 0, is_listed = 0, is_enabled = 0, is_visible = 0, is_maintenance = 1, disabled_reason = 'LEGACY_CATEGORY_ARCHIVED' WHERE category_code = 'lottery';
INSERT OR IGNORE INTO game_categories (id, code, name, sort_order, is_visible) VALUES ('cat-3d-lottery', '3d_lottery', '3D Lottery', 2, 1);
UPDATE game_categories SET name = 'Slot', is_visible = 1, sort_order = 1 WHERE code = 'slots';

-- Permanent reward model: NULL expires_at means no expiry. One unique reward per user and Bangkok business date.
CREATE TABLE IF NOT EXISTS loss_return_cycles (
  cycle_date TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK(status IN ('RUNNING','COMPLETED','FAILED')),
  processed_count INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS loss_return_tiers (
  id TEXT PRIMARY KEY,
  min_loss REAL NOT NULL,
  max_loss REAL,
  rate_percent REAL NOT NULL CHECK(rate_percent >= 0 AND rate_percent <= 100),
  sort_order INTEGER NOT NULL UNIQUE,
  is_enabled INTEGER NOT NULL DEFAULT 1
);
INSERT OR IGNORE INTO loss_return_tiers (id,min_loss,max_loss,rate_percent,sort_order,is_enabled) VALUES
 ('loss-tier-01',0,999.99,0,1,1),
 ('loss-tier-02',1000,10000,6,2,1),
 ('loss-tier-03',10001,50000,7,3,1),
 ('loss-tier-04',50001,100000,8,4,1),
 ('loss-tier-05',100001,500001,9,5,1),
 ('loss-tier-06',500002,NULL,10,6,1);

-- Independent inbox and announcement domains. Inbox reward links point to the existing reward row.
CREATE TABLE IF NOT EXISTS inbox_messages (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'SYSTEM',
  linked_reward_id TEXT REFERENCES reward_records(id),
  target_path TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_inbox_one_reward_message ON inbox_messages(linked_reward_id) WHERE linked_reward_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inbox_user_created ON inbox_messages(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  title_th TEXT NOT NULL,
  body_th TEXT NOT NULL,
  banner_asset TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  sort_order INTEGER NOT NULL DEFAULT 0,
  publish_at TEXT,
  unpublish_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  title_th TEXT NOT NULL,
  body_th TEXT NOT NULL,
  banner_asset TEXT,
  campaign_type TEXT NOT NULL,
  wagering_multiplier REAL NOT NULL DEFAULT 0,
  starts_at TEXT,
  ends_at TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Game runtime records are separate from the lobby catalog and preserve versioned sessions/rounds.
CREATE TABLE IF NOT EXISTS game_sessions (
  id TEXT PRIMARY KEY,
  session_token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id),
  game_id TEXT NOT NULL REFERENCES games(id),
  game_version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  closed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_game_sessions_user_status ON game_sessions(user_id,status,expires_at);
CREATE TABLE IF NOT EXISTS game_rounds (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  game_id TEXT NOT NULL REFERENCES games(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  game_version TEXT NOT NULL,
  bet_amount REAL NOT NULL,
  payout_amount REAL NOT NULL DEFAULT 0,
  outcome_json TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  settled_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_game_rounds_user_created ON game_rounds(user_id,created_at DESC);

-- Risk settings and events. Security controls are enforced by code and cannot be disabled by ordinary UI toggles.
CREATE TABLE IF NOT EXISTS risk_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS risk_events (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  ip_hash TEXT,
  device_hash TEXT,
  details_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  resolved_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_risk_events_status_created ON risk_events(status,created_at DESC);

-- THAI QR is the fixed local-currency method; USDT is a manual settlement channel converted into THB at order-locked rate.
UPDATE deposit_methods SET channel_type = 'THAI_QR' WHERE channel_type IN ('BANK_TRANSFER','PROMPTPAY');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-6','SLOT_06','Slot 06','Slot 06','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,6,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 06','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-7','SLOT_07','Slot 07','Slot 07','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,7,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 07','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-8','SLOT_08','Slot 08','Slot 08','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,8,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 08','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-9','SLOT_09','Slot 09','Slot 09','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,9,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 09','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-10','SLOT_10','Slot 10','Slot 10','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,10,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 10','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-11','SLOT_11','Slot 11','Slot 11','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,11,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 11','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-12','SLOT_12','Slot 12','Slot 12','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,12,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 12','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-13','SLOT_13','Slot 13','Slot 13','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,13,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 13','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-14','SLOT_14','Slot 14','Slot 14','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,14,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 14','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-15','SLOT_15','Slot 15','Slot 15','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,15,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 15','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-16','SLOT_16','Slot 16','Slot 16','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,16,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 16','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-17','SLOT_17','Slot 17','Slot 17','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,17,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 17','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-18','SLOT_18','Slot 18','Slot 18','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,18,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 18','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-19','SLOT_19','Slot 19','Slot 19','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,19,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 19','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-20','SLOT_20','Slot 20','Slot 20','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,20,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 20','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-21','SLOT_21','Slot 21','Slot 21','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,21,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 21','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-22','SLOT_22','Slot 22','Slot 22','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,22,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 22','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-23','SLOT_23','Slot 23','Slot 23','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,23,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 23','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-24','SLOT_24','Slot 24','Slot 24','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,24,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 24','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-25','SLOT_25','Slot 25','Slot 25','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,25,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 25','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-26','SLOT_26','Slot 26','Slot 26','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,26,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 26','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-27','SLOT_27','Slot 27','Slot 27','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,27,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 27','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-28','SLOT_28','Slot 28','Slot 28','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,28,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 28','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-29','SLOT_29','Slot 29','Slot 29','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,29,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 29','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-slot-30','SLOT_30','Slot 30','Slot 30','slots','/assets/icons/cat-slots.svg','/assets/games/game-placeholder.svg','Hidden configurable slot catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,30,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'เกมสล็อต 30','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','HIDDEN_UNPUBLISHED');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-1','3DL_01','3D Lottery 01','3D Lottery 01','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,1,1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 01','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',1,1,1,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-2','3DL_02','3D Lottery 02','3D Lottery 02','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,1,2,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 02','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',1,1,1,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-3','3DL_03','3D Lottery 03','3D Lottery 03','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,1,3,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 03','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',1,1,1,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-4','3DL_04','3D Lottery 04','3D Lottery 04','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,1,4,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 04','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',1,1,1,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-5','3DL_05','3D Lottery 05','3D Lottery 05','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,1,5,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 05','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',1,1,1,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-6','3DL_06','3D Lottery 06','3D Lottery 06','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,6,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 06','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-7','3DL_07','3D Lottery 07','3D Lottery 07','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,7,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 07','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-8','3DL_08','3D Lottery 08','3D Lottery 08','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,8,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 08','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-9','3DL_09','3D Lottery 09','3D Lottery 09','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,9,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 09','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-10','3DL_10','3D Lottery 10','3D Lottery 10','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,10,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 10','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-11','3DL_11','3D Lottery 11','3D Lottery 11','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,11,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 11','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-12','3DL_12','3D Lottery 12','3D Lottery 12','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,12,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 12','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-13','3DL_13','3D Lottery 13','3D Lottery 13','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,13,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 13','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-14','3DL_14','3D Lottery 14','3D Lottery 14','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,14,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 14','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-15','3DL_15','3D Lottery 15','3D Lottery 15','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,15,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 15','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-16','3DL_16','3D Lottery 16','3D Lottery 16','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,16,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 16','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-17','3DL_17','3D Lottery 17','3D Lottery 17','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,17,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 17','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-18','3DL_18','3D Lottery 18','3D Lottery 18','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,18,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 18','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-19','3DL_19','3D Lottery 19','3D Lottery 19','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,19,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 19','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-20','3DL_20','3D Lottery 20','3D Lottery 20','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,20,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 20','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-21','3DL_21','3D Lottery 21','3D Lottery 21','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,21,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 21','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-22','3DL_22','3D Lottery 22','3D Lottery 22','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,22,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 22','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-23','3DL_23','3D Lottery 23','3D Lottery 23','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,23,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 23','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-24','3DL_24','3D Lottery 24','3D Lottery 24','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,24,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 24','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-25','3DL_25','3D Lottery 25','3D Lottery 25','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,25,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 25','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-26','3DL_26','3D Lottery 26','3D Lottery 26','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,26,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 26','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-27','3DL_27','3D Lottery 27','3D Lottery 27','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,27,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 27','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-28','3DL_28','3D Lottery 28','3D Lottery 28','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,28,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 28','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-29','3DL_29','3D Lottery 29','3D Lottery 29','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,29,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 29','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');
INSERT OR IGNORE INTO games (id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,is_enabled,is_visible,release_status,disabled_reason) VALUES ('game-3dl-30','3DL_30','3D Lottery 30','3D Lottery 30','3d_lottery','/assets/icons/cat-3d-lottery.svg','/assets/games/game-placeholder.svg','Independent 3D Lottery catalog entry. Not playable until a verified game release is published.','1.0.0','','',1,0,0,30,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ลอตเตอรี่ 3 มิติ 30','PLATFORM_MANAGED','/assets/games/game-placeholder.svg',0,0,0,'UNPUBLISHED','AWAITING_VERIFIED_GAME_RELEASE');

-- Existing five Slot entries are visible catalog items, but remain maintenance-only until their actual game bundles exist.
UPDATE games SET is_enabled = 1, is_visible = 1, is_listed = 1, is_maintenance = 1, release_status = 'UNPUBLISHED', disabled_reason = 'AWAITING_VERIFIED_GAME_RELEASE' WHERE category_code = 'slots' AND code IN ('SLOT_01','SLOT_02','SLOT_03','SLOT_04','SLOT_05');
UPDATE games SET is_enabled = 0, is_visible = 0, is_listed = 0 WHERE category_code = 'slots' AND code NOT IN ('SLOT_01','SLOT_02','SLOT_03','SLOT_04','SLOT_05');

-- Seed explicit THB-only and security defaults. These are configuration defaults, not real payment credentials.
INSERT OR IGNORE INTO risk_settings (setting_key,setting_value,updated_at,updated_by) VALUES
 ('login_attempt_limit','5',CURRENT_TIMESTAMP,'SYSTEM'),
 ('login_lock_minutes','15',CURRENT_TIMESTAMP,'SYSTEM'),
 ('deposit_order_ttl_minutes','30',CURRENT_TIMESTAMP,'SYSTEM'),
 ('new_wallet_withdraw_cooldown_hours','24',CURRENT_TIMESTAMP,'SYSTEM'),
 ('global_rate_limit_per_minute','120',CURRENT_TIMESTAMP,'SYSTEM');

ALTER TABLE game_configs ADD COLUMN payout_table_json TEXT;
ALTER TABLE game_categories ADD COLUMN configured_rtp REAL;
CREATE TABLE IF NOT EXISTS platform_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL
);
INSERT OR IGNORE INTO platform_settings (setting_key,setting_value,updated_at,updated_by)
VALUES ('global_default_rtp','96.00',CURRENT_TIMESTAMP,'SYSTEM');
UPDATE admin_users SET is_primary = 1 WHERE status = 'ACTIVE' AND id = (SELECT id FROM admin_users WHERE status = 'ACTIVE' ORDER BY created_at ASC LIMIT 1);
UPDATE admin_users SET status = 'DISABLED' WHERE status = 'ACTIVE' AND id NOT IN (SELECT id FROM admin_users WHERE is_primary = 1);
CREATE UNIQUE INDEX IF NOT EXISTS idx_only_one_active_admin ON admin_users(status) WHERE status = 'ACTIVE';

ALTER TABLE game_versions ADD COLUMN manifest_json TEXT;
ALTER TABLE game_versions ADD COLUMN entrypoint_path TEXT;
ALTER TABLE game_versions ADD COLUMN github_release_url TEXT;
-- No placeholder payment recipient is active in a real deployment.
UPDATE deposit_methods SET is_active = 0, account_name = 'NOT_CONFIGURED', account_no = 'NOT_CONFIGURED', qr_image_url = NULL;

INSERT OR IGNORE INTO game_configs (game_id,theoretical_rtp,configured_rtp,supports_platform_rtp_edit,rtp_updated_at)
SELECT id,96.00,NULL,1,CURRENT_TIMESTAMP FROM games WHERE category_code IN ('slots','3d_lottery');

ALTER TABLE deposit_proofs ADD COLUMN proof_blob BLOB;
ALTER TABLE deposit_proofs ADD COLUMN proof_mime TEXT;
ALTER TABLE deposit_proofs ADD COLUMN proof_size_bytes INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS idx_deposit_unique_active_payable
ON deposit_orders(payable_amount)
WHERE status IN ('PENDING_PAYMENT','PENDING_MANUAL_REVIEW');

CREATE TABLE IF NOT EXISTS auth_login_attempts (
  id TEXT PRIMARY KEY,
  username_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  device_hash TEXT,
  success INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_attempt_ip_created ON auth_login_attempts(ip_hash,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_attempt_user_created ON auth_login_attempts(username_hash,created_at DESC);

-- Remove fabricated legacy runtime references; no game is playable before a verified Release is registered.
UPDATE games SET entry_url='',bundle_ref='',release_status='UNPUBLISHED',published_at=NULL,manifest_sha256=NULL,entrypoint_path=NULL,is_maintenance=1,disabled_reason='AWAITING_VERIFIED_GAME_RELEASE'
WHERE release_status <> 'PUBLISHED' OR bundle_ref LIKE 'bundle://%';
UPDATE deposit_methods SET title='THAI QR — NOT CONFIGURED',channel_type='THAI_QR',account_name='NOT_CONFIGURED',account_no='NOT_CONFIGURED',qr_image_url=NULL,is_active=0;
UPDATE reward_rules SET is_enabled=0,rate_percent=0,max_reward_amount=0 WHERE reward_type IN ('REBATE','LOSS_RETURN');
