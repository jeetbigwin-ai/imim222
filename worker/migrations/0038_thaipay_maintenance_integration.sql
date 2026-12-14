-- THAIPAY integration control plane. Trading remains disabled by default.
ALTER TABLE thaipay_bot_config RENAME TO thaipay_bot_config_v1;
CREATE TABLE thaipay_bot_config (
  id INTEGER PRIMARY KEY CHECK(id=1),
  bot_token_ciphertext TEXT NOT NULL,
  bot_id TEXT NOT NULL,
  bot_username TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'MAINTENANCE' CHECK(status IN ('MAINTENANCE','READY','DISABLED')),
  transactions_enabled INTEGER NOT NULL DEFAULT 0 CHECK(transactions_enabled IN (0,1)),
  deposit_enabled INTEGER NOT NULL DEFAULT 0 CHECK(deposit_enabled IN (0,1)),
  withdrawal_enabled INTEGER NOT NULL DEFAULT 0 CHECK(withdrawal_enabled IN (0,1)),
  transfer_enabled INTEGER NOT NULL DEFAULT 0 CHECK(transfer_enabled IN (0,1)),
  deposit_address TEXT NOT NULL DEFAULT 'TJVPPGdjLEBPDYarMtbKQkPMB1mz2k1VgB',
  reserve_address TEXT NOT NULL DEFAULT 'TUpcn7Z2w7DmFJLVkJZ6KpcMR9sZ5dbJ71',
  network TEXT NOT NULL DEFAULT 'TRON_TRC20',
  updated_at TEXT NOT NULL,
  updated_by TEXT
);
INSERT INTO thaipay_bot_config (
 id,bot_token_ciphertext,bot_id,bot_username,status,transactions_enabled,
 deposit_enabled,withdrawal_enabled,transfer_enabled,deposit_address,reserve_address,network,updated_at,updated_by
)
SELECT id,bot_token_ciphertext,bot_id,bot_username,'MAINTENANCE',0,0,0,0,
 'TJVPPGdjLEBPDYarMtbKQkPMB1mz2k1VgB','TUpcn7Z2w7DmFJLVkJZ6KpcMR9sZ5dbJ71','TRON_TRC20',updated_at,updated_by
FROM thaipay_bot_config_v1;
DROP TABLE thaipay_bot_config_v1;

CREATE TABLE IF NOT EXISTS thaipay_integration_events (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  order_id TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  nonce TEXT NOT NULL UNIQUE,
  received_at TEXT NOT NULL,
  processed_at TEXT,
  status TEXT NOT NULL DEFAULT 'RECEIVED',
  error_code TEXT
);
CREATE INDEX IF NOT EXISTS idx_thaipay_integration_events_order ON thaipay_integration_events(order_id,received_at);

CREATE TABLE IF NOT EXISTS thaipay_platform_links (
  id TEXT PRIMARY KEY,
  chanad_user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  thaipay_uid TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACTIVE','REVOKED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
