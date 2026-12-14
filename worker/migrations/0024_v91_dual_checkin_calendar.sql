-- V9.1 dual check-in records: normal and golden are independent per Bangkok day.
CREATE TABLE IF NOT EXISTS checkin_records (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_bkk TEXT NOT NULL,
  checkin_type TEXT NOT NULL CHECK (checkin_type IN ('NORMAL','GOLD')),
  reward_amount REAL NOT NULL DEFAULT 0 CHECK (reward_amount >= 0),
  created_at TEXT NOT NULL,
  UNIQUE(user_id, day_bkk, checkin_type)
);
CREATE INDEX IF NOT EXISTS idx_checkin_records_user_day ON checkin_records(user_id, day_bkk DESC);
INSERT OR IGNORE INTO checkin_records(id,user_id,day_bkk,checkin_type,reward_amount,created_at)
SELECT id,user_id,cycle_date_bkk,'NORMAL',reward_amount,created_at FROM user_checkins;
INSERT OR IGNORE INTO platform_settings(setting_key,setting_value,updated_at,updated_by) VALUES
 ('checkin_normal_reward','0',CURRENT_TIMESTAMP,'SYSTEM'),
 ('checkin_gold_reward','0',CURRENT_TIMESTAMP,'SYSTEM'),
 ('checkin_vip_monthly_enabled','0',CURRENT_TIMESTAMP,'SYSTEM');
