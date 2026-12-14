#!/usr/bin/env python3
"""Apply the complete D1 migration chain and prove 0034 preserves existing financial rows."""
import pathlib
import sqlite3

ROOT = pathlib.Path(__file__).resolve().parents[2]
MIGRATIONS = sorted((ROOT / "worker" / "migrations").glob("*.sql"))
TARGET = next(p for p in MIGRATIONS if p.name.startswith("0034_"))

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for migration in MIGRATIONS:
    if migration == TARGET:
        break
    db.executescript(migration.read_text())

now = "2026-12-13T00:00:00Z"
db.execute(
    "INSERT INTO users(id,username,password_hash,status,vip_level,created_at,updated_at,email) VALUES (?,?,?,?,?,?,?,?)",
    ("keep-u", "KeepUser01", "hash", "ACTIVE", 1, now, now, "legacy@example.com"),
)
db.execute(
    "INSERT INTO wallet_accounts(user_id,currency,available_balance,frozen_balance,version,updated_at) VALUES (?,?,?,?,?,?)",
    ("keep-u", "THB", 125.5, 20, 1, now),
)
db.execute(
    "INSERT INTO wallet_ledger(id,user_id,idempotency_key,entry_type,amount,balance_before,balance_after,frozen_before,frozen_after,reference_type,reference_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ("keep-ledger", "keep-u", "keep-key", "DEPOSIT", 125.5, 0, 125.5, 0, 0, "TEST", "keep-ref", now),
)
db.execute(
    "INSERT INTO announcements(id,title_th,body_th,banner_asset,status,sort_order,login_popup,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
    ("legacy-ann", "", "", "/assets/legacy.webp", "PUBLISHED", 0, 1, now, now),
)
db.executescript(TARGET.read_text())

assert db.execute("SELECT email FROM users WHERE id='keep-u'").fetchone()[0] == "legacy@example.com"
assert db.execute("SELECT available_balance,frozen_balance FROM wallet_accounts WHERE user_id='keep-u'").fetchone() == (125.5, 20.0)
assert db.execute("SELECT COUNT(*) FROM wallet_ledger WHERE id='keep-ledger'").fetchone()[0] == 1
assert db.execute("SELECT announcement_number FROM announcements WHERE id='legacy-ann'").fetchone()[0] == "legacy-ann"
assert "failed_attempts" in {r[1] for r in db.execute("PRAGMA table_info(captcha_challenges)")}
for table in ("account_recovery_challenges", "account_recovery_ip_limits", "user_announcement_acknowledgements"):
    assert db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()

db.execute("INSERT INTO user_announcement_acknowledgements VALUES ('keep-u','legacy-ann',?)", (now,))
db.execute("INSERT OR IGNORE INTO user_announcement_acknowledgements VALUES ('keep-u','legacy-ann',?)", ("later",))
assert db.execute("SELECT COUNT(*) FROM user_announcement_acknowledgements").fetchone()[0] == 1
print("CHANAD 1.3 migration 0034: additive schema, legacy member/wallet/ledger preservation, sequence backfill and account-scoped acknowledgement PASS")
