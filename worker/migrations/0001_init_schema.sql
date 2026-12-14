-- BWIN999 Cloudflare D1 Database Schema (SQLite dialect)
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
id TEXT PRIMARY KEY,
username TEXT NOT NULL UNIQUE,
password_hash TEXT NOT NULL,
status TEXT NOT NULL DEFAULT 'ACTIVE',
vip_level INTEGER NOT NULL DEFAULT 1,
created_at TEXT NOT NULL,
updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_profiles (
user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
nickname TEXT NOT NULL,
bound_name TEXT,
phone TEXT,
avatar_id TEXT NOT NULL DEFAULT 'avatar-01',
unread_messages_count INTEGER NOT NULL DEFAULT 0,
updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_avatars (
id TEXT PRIMARY KEY,
title TEXT NOT NULL,
image_url TEXT NOT NULL,
sort_order INTEGER NOT NULL DEFAULT 0,
is_active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS user_payment_accounts (
id TEXT PRIMARY KEY,
user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
account_holder_name TEXT NOT NULL,
bank_or_wallet_name TEXT NOT NULL,
account_number TEXT NOT NULL,
is_default INTEGER NOT NULL DEFAULT 0,
created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_security (
user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
trade_password_hash TEXT,
failed_login_attempts INTEGER NOT NULL DEFAULT 0,
locked_until TEXT,
updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_users (
id TEXT PRIMARY KEY,
username TEXT NOT NULL UNIQUE,
password_hash TEXT NOT NULL,
role_code TEXT NOT NULL DEFAULT 'OPERATOR',
status TEXT NOT NULL DEFAULT 'ACTIVE',
created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_roles (
code TEXT PRIMARY KEY,
name TEXT NOT NULL,
permissions_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS wallet_accounts (
user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
currency TEXT NOT NULL DEFAULT 'THB',
available_balance REAL NOT NULL DEFAULT 0.0,
frozen_balance REAL NOT NULL DEFAULT 0.0,
version INTEGER NOT NULL DEFAULT 1,
updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS wallet_ledger (
id TEXT PRIMARY KEY,
user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
idempotency_key TEXT NOT NULL UNIQUE,
entry_type TEXT NOT NULL,
amount REAL NOT NULL,
balance_before REAL NOT NULL,
balance_after REAL NOT NULL,
frozen_before REAL NOT NULL,
frozen_after REAL NOT NULL,
reference_type TEXT NOT NULL,
reference_id TEXT NOT NULL,
remark TEXT,
created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS wallet_transactions (
id TEXT PRIMARY KEY,
user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
tx_no TEXT NOT NULL UNIQUE,
category TEXT NOT NULL,
amount REAL NOT NULL,
status TEXT NOT NULL,
created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS deposit_methods (
id TEXT PRIMARY KEY,
title TEXT NOT NULL,
channel_type TEXT NOT NULL,
account_name TEXT NOT NULL,
account_no TEXT NOT NULL,
qr_image_url TEXT,
payment_instructions TEXT NOT NULL,
is_active INTEGER NOT NULL DEFAULT 0,
updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS deposit_orders (
id TEXT PRIMARY KEY,
order_no TEXT NOT NULL UNIQUE,
user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
method_id TEXT NOT NULL REFERENCES deposit_methods(id),
payer_name TEXT NOT NULL,
requested_amount REAL NOT NULL,
payable_amount REAL NOT NULL,
confirm_phrase TEXT,
status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT',
review_remark TEXT,
reviewed_by TEXT,
reviewed_at TEXT,
created_at_bkk TEXT NOT NULL,
expires_at_bkk TEXT NOT NULL,
created_at TEXT NOT NULL,
updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS deposit_proofs (
id TEXT PRIMARY KEY,
deposit_order_id TEXT NOT NULL REFERENCES deposit_orders(id) ON DELETE CASCADE,
proof_image_url TEXT NOT NULL,
tx_hash_or_ref TEXT NOT NULL,
submitted_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS withdrawal_orders (
id TEXT PRIMARY KEY,
order_no TEXT NOT NULL UNIQUE,
user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
payment_account_id TEXT NOT NULL REFERENCES user_payment_accounts(id),
amount REAL NOT NULL,
status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
review_remark TEXT,
reviewed_by TEXT,
reviewed_at TEXT,
created_at_bkk TEXT NOT NULL,
created_at TEXT NOT NULL,
updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reward_rules (
id TEXT PRIMARY KEY,
reward_type TEXT NOT NULL UNIQUE,
name TEXT NOT NULL,
rate_percent REAL NOT NULL,
min_qualified_amount REAL NOT NULL DEFAULT 0,
max_reward_amount REAL NOT NULL DEFAULT 10000,
schedule_cron TEXT NOT NULL DEFAULT '0 17 * * *',
auto_claim INTEGER NOT NULL DEFAULT 0,
is_enabled INTEGER NOT NULL DEFAULT 1,
updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reward_records (
id TEXT PRIMARY KEY,
dispatch_key TEXT NOT NULL UNIQUE,
user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
reward_type TEXT NOT NULL,
cycle_date TEXT NOT NULL,
base_amount REAL NOT NULL DEFAULT 0,
reward_amount REAL NOT NULL,
status TEXT NOT NULL DEFAULT 'UNCLAIMED',
description TEXT,
claimed_at TEXT,
created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reward_claims (
id TEXT PRIMARY KEY,
reward_record_id TEXT NOT NULL UNIQUE REFERENCES reward_records(id) ON DELETE CASCADE,
user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
claimed_amount REAL NOT NULL,
ledger_id TEXT NOT NULL,
claimed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reward_jobs (
id TEXT PRIMARY KEY,
cycle_date TEXT NOT NULL,
reward_type TEXT NOT NULL,
status TEXT NOT NULL,
processed_count INTEGER NOT NULL DEFAULT 0,
started_at TEXT NOT NULL,
finished_at TEXT
);
CREATE TABLE IF NOT EXISTS admin_audit_logs (
id TEXT PRIMARY KEY,
admin_id TEXT NOT NULL,
action TEXT NOT NULL,
target_type TEXT NOT NULL,
target_id TEXT NOT NULL,
before_value TEXT,
after_value TEXT,
remark TEXT,
created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS telegram_callbacks (
callback_query_id TEXT PRIMARY KEY,
telegram_user_id TEXT NOT NULL,
action_payload TEXT NOT NULL,
processed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS game_categories (
id TEXT PRIMARY KEY,
code TEXT NOT NULL UNIQUE,
name TEXT NOT NULL,
sort_order INTEGER NOT NULL DEFAULT 0,
is_visible INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS games (
id TEXT PRIMARY KEY,
code TEXT NOT NULL UNIQUE,
name TEXT NOT NULL,
name_en TEXT,
category_code TEXT NOT NULL REFERENCES game_categories(code),
icon_url TEXT NOT NULL,
cover_url TEXT NOT NULL,
description TEXT,
version TEXT NOT NULL DEFAULT '1.0.0',
entry_url TEXT NOT NULL,
bundle_ref TEXT,
is_maintenance INTEGER NOT NULL DEFAULT 1,
is_recommended INTEGER NOT NULL DEFAULT 0,
is_active INTEGER NOT NULL DEFAULT 1,
sort_order INTEGER NOT NULL DEFAULT 0,
created_at TEXT NOT NULL,
updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS game_versions (
id TEXT PRIMARY KEY,
game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
version TEXT NOT NULL,
bundle_ref TEXT NOT NULL,
checksum_sha256 TEXT NOT NULL,
is_current INTEGER NOT NULL DEFAULT 1,
uploaded_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS game_configs (
game_id TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
theoretical_rtp REAL NOT NULL DEFAULT 96.0,
configured_rtp REAL,
supports_platform_rtp_edit INTEGER NOT NULL DEFAULT 0,
provider_endpoint TEXT,
rtp_updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS game_records (
id TEXT PRIMARY KEY,
user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
game_id TEXT NOT NULL REFERENCES games(id),
bet_amount REAL NOT NULL DEFAULT 0,
payout_amount REAL NOT NULL DEFAULT 0,
net_result REAL NOT NULL DEFAULT 0,
created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_notifications (
id TEXT PRIMARY KEY,
user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
title TEXT NOT NULL,
body TEXT NOT NULL,
category TEXT NOT NULL DEFAULT 'SYSTEM',
is_read INTEGER NOT NULL DEFAULT 0,
created_at TEXT NOT NULL
);
