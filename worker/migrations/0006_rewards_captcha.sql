-- Reward presentation metadata and single-use four-digit image CAPTCHA challenges.
ALTER TABLE reward_records ADD COLUMN reward_name TEXT;
ALTER TABLE reward_records ADD COLUMN reward_remark TEXT;
ALTER TABLE reward_records ADD COLUMN created_by TEXT;
ALTER TABLE reward_records ADD COLUMN dispatch_group_id TEXT;
CREATE TABLE IF NOT EXISTS captcha_challenges (
  id TEXT PRIMARY KEY,
  answer_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_captcha_expiry ON captcha_challenges(expires_at);
INSERT OR IGNORE INTO platform_settings (setting_key,setting_value,updated_at,updated_by)
VALUES ('loss_return_enabled','1',CURRENT_TIMESTAMP,'SYSTEM');
