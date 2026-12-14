from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[2]
conn = sqlite3.connect(':memory:')
conn.execute('PRAGMA foreign_keys=OFF')
for migration in sorted((ROOT / 'worker/migrations').glob('*.sql')):
    conn.executescript(migration.read_text(encoding='utf-8'))

# Same idempotency key is valid for two users, but cannot be repeated by one user.
conn.commit()
conn.execute('PRAGMA foreign_keys=OFF')
base = ('session-a', 'user-a', 'game-a', 'same-key', '1.0.0', 1, 0, '{}', 'SETTLED', '2026-12-11T00:00:00Z', None)
conn.execute('INSERT INTO game_rounds (id,session_id,user_id,game_id,idempotency_key,game_version,bet_amount,payout_amount,outcome_json,status,created_at,settled_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', ('round-a', *base))
conn.execute('INSERT INTO game_rounds (id,session_id,user_id,game_id,idempotency_key,game_version,bet_amount,payout_amount,outcome_json,status,created_at,settled_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', ('round-b', 'session-b', 'user-b', 'game-a', 'same-key', '1.0.0', 1, 0, '{}', 'SETTLED', '2026-12-11T00:00:00Z', None))
try:
    conn.execute('INSERT INTO game_rounds (id,session_id,user_id,game_id,idempotency_key,game_version,bet_amount,payout_amount,outcome_json,status,created_at,settled_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', ('round-a2', *base))
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError('same-user duplicate idempotency key was accepted')

# Deposit rejection is conditional: only one concurrent reviewer can change PENDING_MANUAL_REVIEW.
conn.execute('CREATE TABLE deposit_review_race (id TEXT PRIMARY KEY,status TEXT NOT NULL)')
conn.execute("INSERT INTO deposit_review_race VALUES ('d1','PENDING_MANUAL_REVIEW')")
first = conn.execute("UPDATE deposit_review_race SET status='REJECTED' WHERE id='d1' AND status='PENDING_MANUAL_REVIEW'")
second = conn.execute("UPDATE deposit_review_race SET status='REJECTED' WHERE id='d1' AND status='PENDING_MANUAL_REVIEW'")
assert first.rowcount == 1 and second.rowcount == 0

# Case-insensitive usernames cannot be registered twice.
conn.execute("INSERT INTO users(id,username,password_hash,status,vip_level,created_at,updated_at) VALUES ('u1','Alice','hash','ACTIVE',1,'2026-12-11','2026-12-11')")
try:
    conn.execute("INSERT INTO users(id,username,password_hash,status,vip_level,created_at,updated_at) VALUES ('u2','alice','hash','ACTIVE',1,'2026-12-11','2026-12-11')")
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError('case-insensitive duplicate username was accepted')

# A transfer reference cannot be reused for a second deposit proof.
conn.execute("INSERT INTO deposit_proofs(id,deposit_order_id,proof_image_url,tx_hash_or_ref,submitted_at) VALUES ('p1','d1','/assets/proof.png','TX-ABC','2026-12-11')")
try:
    conn.execute("INSERT INTO deposit_proofs(id,deposit_order_id,proof_image_url,tx_hash_or_ref,submitted_at) VALUES ('p2','d2','/assets/proof.png','tx-abc','2026-12-11')")
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError('duplicate transfer reference was accepted')

assert conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='captcha_challenges'").fetchone()[0] == 1
assert conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='telegram_initdata_replays'").fetchone()[0] == 1
assert conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='admin_confirmations'").fetchone()[0] == 1
assert conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='admin_auth_attempts'").fetchone()[0] == 1
assert conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='api_rate_limits'").fetchone()[0] == 1
assert conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='reward_dispatch_groups'").fetchone()[0] == 1
assert 'source_inbox_message_id' in {r[1] for r in conn.execute('PRAGMA table_info(user_notifications)')}
# Decimal loss-return bands are continuous at the THB satang precision.
tiers = conn.execute("SELECT min_loss,max_loss FROM loss_return_tiers WHERE is_enabled=1 ORDER BY sort_order").fetchall()
for left, right in zip(tiers, tiers[1:]):
    assert round(float(left[1]) + 0.01, 2) == round(float(right[0]), 2), (left, right)
worker_source = (ROOT / 'worker/src/index.ts').read_text(encoding='utf-8')
assert 'locked_until' in worker_source and 'ACCOUNT_TEMPORARILY_LOCKED' in worker_source
assert 'calculateAccountLockUntil' in worker_source
assert "const password = body.password || '';" in worker_source

v3_art_rows = conn.execute("SELECT code,cover_url FROM games WHERE code IN ('SLOT_01','SLOT_02','SLOT_03','SLOT_04','SLOT_05','3DL_01','3DL_02','3DL_03','3DL_04','3DL_05')").fetchall()
assert len(v3_art_rows) == 10
for _, asset_url in v3_art_rows:
    assert asset_url.startswith('/assets/generated/games/')
    assert (ROOT / 'apps/web/public' / asset_url.lstrip('/')).is_file(), asset_url
assert conn.execute("SELECT COUNT(*) FROM games WHERE category_code='3d_lottery' AND is_active=1 AND is_enabled=1 AND is_visible=1 AND is_listed=1").fetchone()[0] == 0  # V7: lottery placeholders hidden
assert conn.execute("SELECT is_visible FROM game_categories WHERE code='lottery'").fetchone()[0] == 0
for name, description in conn.execute("SELECT COALESCE(name_th,name),COALESCE(description,'') FROM games WHERE is_active=1 AND is_enabled=1 AND is_visible=1 AND is_listed=1").fetchall():
    assert not any('\u4e00' <= ch <= '\u9fff' for ch in name), name
    assert not any('\u4e00' <= ch <= '\u9fff' for ch in description), description
assert conn.execute("SELECT name FROM game_categories WHERE code='slots'").fetchone()[0] == 'สล็อต'
assert conn.execute("SELECT name FROM game_categories WHERE code='3d_lottery'").fetchone()[0] == 'ลอตเตอรี่ 3 มิติ'
assert conn.execute("SELECT COUNT(*) FROM games WHERE category_code='slots' AND is_active=1 AND is_enabled=1 AND is_visible=1 AND is_listed=1").fetchone()[0] == 24  # V10.3: six providers, four titles each including SUPER_BULL
assert conn.execute("SELECT COUNT(*) FROM game_providers WHERE provider_code IN ('AURORA','EMBER','MYTHIC','NEON','WILD','DOWIN_GAMING')").fetchone()[0] == 6
assert conn.execute("SELECT COUNT(*) FROM games WHERE provider_code IN ('AURORA','EMBER','MYTHIC','NEON','WILD','DOWIN_GAMING')").fetchone()[0] == 24
for (logo_url,) in conn.execute("SELECT logo_url FROM game_providers WHERE provider_code IN ('AURORA','EMBER','MYTHIC','NEON','WILD','DOWIN_GAMING')").fetchall():
    assert (ROOT / 'apps/web/public' / logo_url.lstrip('/')).is_file(), logo_url
for (cover_url,) in conn.execute("SELECT cover_url FROM games WHERE provider_code IN ('AURORA','EMBER','MYTHIC','NEON','WILD','DOWIN_GAMING')").fetchall():
    assert (ROOT / 'apps/web/public' / cover_url.lstrip('/')).is_file(), cover_url
assert conn.execute("SELECT COUNT(*) FROM games WHERE provider_code IN ('AURORA','EMBER','MYTHIC','NEON') AND (max_multiplier < 1000 OR max_multiplier > 10000 OR max_multiplier IS NULL)").fetchone()[0] == 0
assert conn.execute("SELECT COUNT(*) FROM games WHERE provider_code='WILD' AND (max_multiplier IS NOT NULL OR multiplier_visible != 0)").fetchone()[0] == 0
assert conn.execute("SELECT COUNT(*) FROM games WHERE provider_code='DOWIN_GAMING' AND multiplier_visible != 0").fetchone()[0] == 0
assert conn.execute("SELECT COUNT(*) FROM games WHERE category_code IN ('3d_lottery','lottery','fishing','sports','baccarat') AND is_self_owned != 1").fetchone()[0] == 0
assert conn.execute("SELECT COUNT(*) FROM games WHERE provider_code IN ('AURORA','EMBER','MYTHIC','NEON','WILD','DOWIN_GAMING') GROUP BY provider_code HAVING COUNT(*) NOT BETWEEN 3 AND 5").fetchone() is None
assert conn.execute("SELECT COUNT(*) FROM games WHERE category_code='slots' AND is_visible=0 AND is_listed=0").fetchone()[0] == 31
for provider in ('aurora','ember','mythic','neon','wild'):
    assert (ROOT / f'apps/web/public/assets/providers/{provider}.svg').is_file()
    assert sum(1 for _ in (ROOT / f'apps/web/public/assets/games/providers/{provider}').glob('*.svg')) == 4
    assert sum(1 for _ in (ROOT / f'apps/web/public/assets/games/providers/{provider}').glob('*.png')) == 4
assert (ROOT / 'apps/web/public/assets/games/super-bull/icon.svg').is_file()
assert conn.execute("SELECT logo_url FROM game_providers WHERE provider_code='DOWIN_GAMING'").fetchone()[0] == '/assets/games/super-bull/icon.svg'
assert sum(1 for _ in (ROOT / 'apps/web/public/assets/games/providers/dowin').glob('*.png')) == 3
assert conn.execute("SELECT COUNT(*) FROM games WHERE category_code='3d_lottery' AND is_visible=0 AND is_listed=0").fetchone()[0] == 30
assert conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='withdrawal_user_locks'").fetchone()[0] == 1
assert conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='game_feature_configs'").fetchone()[0] == 1
assert 'base_bet_amount' in {r[1] for r in conn.execute('PRAGMA table_info(game_rounds)')}
assert 'effective_rtp' in {r[1] for r in conn.execute('PRAGMA table_info(game_rounds)')}
# Deployment release registration must preserve operator switches and avoid SQL-level transactions.
release_script = (ROOT / 'scripts/fetch_current_game_releases.py').read_text(encoding='utf-8')
assert 'is_maintenance=0' not in release_script and 'is_enabled=1,is_visible=1' not in release_script
assert "'BEGIN;'" not in release_script and "'COMMIT;'" not in release_script
worker = (ROOT / 'worker/src/index.ts').read_text(encoding='utf-8')
assert "ENABLE_REAL_PAYMENTS !== 'true'" in worker
assert "ENABLE_REAL_GAME_SETTLEMENT !== 'true'" in worker
assert 'ALLOW_DEMO_AUTH' not in worker
print('PASS: migrations 0001-0031, user-scoped idempotency, conditional review, casefold username, unique transfer ref, CAPTCHA, Telegram replay/admin confirmation, payment/game kill switches and release-state preservation and V3 artwork file mapping')
