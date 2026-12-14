-- BWIN999 V9.0
-- 1) VIP 0-5 (only weekly red packet + wheel spins; no other privileges)
-- 2) Rescue-loss (救援亏损) 5 stepped tiers, dispatched at 00:00 Bangkok next day
-- 3) Lucky wheel (转盘) with three spin channels
-- 4) Password-only admin access; Telegram bot sessions authorised by password

CREATE TABLE IF NOT EXISTS vip_levels (
  level INTEGER PRIMARY KEY CHECK (level BETWEEN 0 AND 5),
  title TEXT NOT NULL,
  required_turnover REAL NOT NULL DEFAULT 0 CHECK (required_turnover >= 0),
  weekly_bonus REAL NOT NULL DEFAULT 0 CHECK (weekly_bonus >= 0),
  daily_spins INTEGER NOT NULL DEFAULT 1 CHECK (daily_spins >= 0 AND daily_spins <= 50),
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO vip_levels (level,title,required_turnover,weekly_bonus,daily_spins,updated_at) VALUES
 (0,'VIP0',0,0,1,CURRENT_TIMESTAMP),
 (1,'VIP1',20000,1000,2,CURRENT_TIMESTAMP),
 (2,'VIP2',200000,2000,3,CURRENT_TIMESTAMP),
 (3,'VIP3',1000000,3000,4,CURRENT_TIMESTAMP),
 (4,'VIP4',30000000,4000,5,CURRENT_TIMESTAMP),
 (5,'VIP5',35000000,5000,6,CURRENT_TIMESTAMP);

ALTER TABLE users ADD COLUMN vip_manual INTEGER NOT NULL DEFAULT 0;
-- V8 gave every new account VIP1. VIP is now earned from cumulative turnover.
UPDATE users SET vip_level = 0 WHERE vip_level = 1;

CREATE TABLE IF NOT EXISTS vip_weekly_claims (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_key TEXT NOT NULL,
  vip_level INTEGER NOT NULL,
  amount REAL NOT NULL,
  ledger_key TEXT NOT NULL,
  claimed_at TEXT NOT NULL,
  PRIMARY KEY (user_id, week_key)
);

-- Rescue-loss: exactly five stepped tiers, edited as one unified table in the admin console.
DELETE FROM loss_return_tiers;
INSERT INTO loss_return_tiers (id,min_loss,max_loss,rate_percent,sort_order,is_enabled) VALUES
 ('rescue-tier-1',500,4999.99,5,1,1),
 ('rescue-tier-2',5000,29999.99,6,2,1),
 ('rescue-tier-3',30000,99999.99,7,3,1),
 ('rescue-tier-4',100000,499999.99,8,4,1),
 ('rescue-tier-5',500000,NULL,10,5,1);
UPDATE reward_rules SET name='Rescue loss bonus' WHERE reward_type='LOSS_RETURN';
ALTER TABLE reward_records ADD COLUMN popup_seen_at TEXT;
CREATE INDEX IF NOT EXISTS idx_reward_records_popup ON reward_records(user_id, reward_type, status, popup_seen_at);

-- Lucky wheel
CREATE TABLE IF NOT EXISTS wheel_prizes (
  prize_key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  amount REAL NOT NULL CHECK (amount >= 0),
  sort_order INTEGER NOT NULL UNIQUE
);
INSERT OR IGNORE INTO wheel_prizes (prize_key,label,amount,sort_order) VALUES
 ('P8','8',8,1),('P18','18',18,2),('P38','38',38,3),('P88','88',88,4),
 ('P188','188',188,5),('P588','588',588,6),('NONE','NONE',0,7);

CREATE TABLE IF NOT EXISTS wheel_weights (
  vip_level INTEGER NOT NULL CHECK (vip_level BETWEEN 0 AND 5),
  prize_key TEXT NOT NULL REFERENCES wheel_prizes(prize_key),
  weight INTEGER NOT NULL CHECK (weight >= 0 AND weight <= 1000000),
  PRIMARY KEY (vip_level, prize_key)
);
-- weights are parts per 10,000 (VIP0: 99.99% thanks-for-playing)
INSERT OR IGNORE INTO wheel_weights (vip_level,prize_key,weight) VALUES
 (0,'P8',1),(0,'P18',0),(0,'P38',0),(0,'P88',0),(0,'P188',0),(0,'P588',0),(0,'NONE',9999),
 (1,'P8',300),(1,'P18',80),(1,'P38',20),(1,'P88',5),(1,'P188',1),(1,'P588',0),(1,'NONE',9594),
 (2,'P8',500),(2,'P18',150),(2,'P38',50),(2,'P88',15),(2,'P188',3),(2,'P588',0),(2,'NONE',9282),
 (3,'P8',800),(3,'P18',250),(3,'P38',100),(3,'P88',30),(3,'P188',8),(3,'P588',1),(3,'NONE',8811),
 (4,'P8',1200),(4,'P18',400),(4,'P38',160),(4,'P88',50),(4,'P188',12),(4,'P588',2),(4,'NONE',8176),
 (5,'P8',1500),(5,'P18',600),(5,'P38',250),(5,'P88',80),(5,'P188',20),(5,'P588',5),(5,'NONE',7545);

CREATE TABLE IF NOT EXISTS wheel_grants (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_bkk TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('VIP','DEPOSIT','TURNOVER')),
  spins INTEGER NOT NULL CHECK (spins > 0),
  basis_amount REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, day_bkk, channel)
);
CREATE TABLE IF NOT EXISTS wheel_balances (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_bkk TEXT NOT NULL,
  spins_granted INTEGER NOT NULL DEFAULT 0 CHECK (spins_granted >= 0),
  spins_used INTEGER NOT NULL DEFAULT 0 CHECK (spins_used >= 0),
  PRIMARY KEY (user_id, day_bkk),
  CHECK (spins_used <= spins_granted)
);
CREATE TABLE IF NOT EXISTS wheel_spins (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_bkk TEXT NOT NULL,
  vip_level INTEGER NOT NULL,
  prize_key TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('PENDING','PAID')),
  created_at TEXT NOT NULL,
  paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_wheel_spins_user ON wheel_spins(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wheel_spins_status ON wheel_spins(status, created_at);

INSERT OR IGNORE INTO platform_settings (setting_key,setting_value,updated_at,updated_by) VALUES
 ('wheel_enabled','1',CURRENT_TIMESTAMP,'SYSTEM'),
 ('wheel_deposit_unit','400',CURRENT_TIMESTAMP,'SYSTEM'),
 ('wheel_turnover_unit','3000',CURRENT_TIMESTAMP,'SYSTEM'),
 ('wheel_channel_cap','20',CURRENT_TIMESTAMP,'SYSTEM'),
 ('vip_weekly_enabled','1',CURRENT_TIMESTAMP,'SYSTEM');

-- Telegram bot chats are authorised by the fixed admin password, never by Telegram user id.
CREATE TABLE IF NOT EXISTS telegram_admin_sessions (
  chat_id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS telegram_pending_actions (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  admin_id TEXT NOT NULL,
  action_json TEXT NOT NULL,
  summary TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

-- Admin-side manual wallet adjustments (ledger-backed, reason required)
CREATE TABLE IF NOT EXISTS admin_balance_adjustments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  admin_id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('CREDIT','DEBIT')),
  amount REAL NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE,
  ledger_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);
