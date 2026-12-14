#!/usr/bin/env python3
"""Validate fresh-database Telegram auth/admin challenge schema and isolation invariants."""
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[2]
conn = sqlite3.connect(':memory:')
conn.execute('PRAGMA foreign_keys=ON')
for migration in sorted((ROOT / 'worker/migrations').glob('*.sql')):
    conn.executescript(migration.read_text(encoding='utf-8'))

cols = {row[1] for row in conn.execute('PRAGMA table_info(users)')}
assert 'telegram_password_setup_required' in cols
challenge_cols = {row[1] for row in conn.execute('PRAGMA table_info(telegram_login_challenges)')}
assert {'challenge_hash','purpose','user_id','telegram_user_id','expires_at','consumed_at'} <= challenge_cols
assert conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='telegram_admin_login_challenges'").fetchone()[0] == 1
assert conn.execute("SELECT setting_value FROM platform_settings WHERE setting_key='telegram_member_login_enabled'").fetchone()[0] == '1'
assert conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='telegram_login_ip_limits'").fetchone()[0] == 1
assert conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='telegram_notification_outbox'").fetchone()[0] == 1
assert conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='thaipay_bot_config'").fetchone()[0] == 1
thaipay_cols={row[1] for row in conn.execute('PRAGMA table_info(thaipay_bot_config)')}
assert {'bot_token_ciphertext','bot_username','transactions_enabled'} <= thaipay_cols

# One challenge hash cannot be replayed as two independent login requests.
now='2026-12-14T00:00:00Z'
conn.execute("INSERT INTO telegram_login_challenges(id,challenge_hash,status,purpose,expires_at,created_at) VALUES('c1','hash-1','PENDING','LOGIN','2026-12-14T00:10:00Z',?)",(now,))
try:
    conn.execute("INSERT INTO telegram_login_challenges(id,challenge_hash,status,purpose,expires_at,created_at) VALUES('c2','hash-1','PENDING','LOGIN','2026-12-14T00:10:00Z',?)",(now,))
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError('duplicate Telegram challenge hash accepted')

# The new Telegram link table enforces one Telegram identity per account and one account per identity.
user_id='usr-test-telegram'
conn.execute("INSERT INTO users(id,username,password_hash,status,vip_level,created_at,updated_at) VALUES(?,?,?,'ACTIVE',0,?,?)",(user_id,'TelegramA1','hash',now,now))
conn.execute("INSERT INTO telegram_user_links(telegram_user_id,user_id,telegram_username,first_name,linked_at,last_seen_at) VALUES(?,?,?,?,?,?)",('tg-100',user_id,'sample','Sample',now,now))
try:
    conn.execute("INSERT INTO telegram_user_links(telegram_user_id,user_id,telegram_username,first_name,linked_at,last_seen_at) VALUES(?,?,?,?,?,?)",('tg-200',user_id,'other','Other',now,now))
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError('one CHANAD account accepted two Telegram identities')

conn.execute("INSERT INTO telegram_notification_outbox(id,user_id,message,idempotency_key,status,attempts,next_attempt_at,created_at) VALUES('n1',?,'withdraw paid','WITHDRAWAL_PAID:order-1','PENDING',0,?,?)",(user_id,now,now))
try:
    conn.execute("INSERT INTO telegram_notification_outbox(id,user_id,message,idempotency_key,status,attempts,next_attempt_at,created_at) VALUES('n2',?,'withdraw paid','WITHDRAWAL_PAID:order-1','PENDING',0,?,?)",(user_id,now,now))
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError('Telegram notification idempotency key was not unique')

worker=(ROOT/'worker/src/index.ts').read_text(encoding='utf-8')
assert '/api/auth/telegram/challenge' in worker and '/api/auth/telegram/poll' in worker and '/api/auth/telegram/miniapp' in worker
assert '/api/user/security/telegram/challenge' in worker and '/api/telegram/frontend-webhook' in worker
assert 'telegram_password_setup_required' in worker and 'miniStartParam' in worker and 'startArg' in worker
assert 'sendTelegramUserNotice' in worker and 'queueTelegramUserNoticeBatch' in worker
v9=(ROOT/'worker/src/v9Routes.ts').read_text(encoding='utf-8')
assert 'ADMIN_PASSWORD' in v9
admin=(ROOT/'apps/web/src/admin/AdminConsole.tsx').read_text(encoding='utf-8')
assert 'password: pwd' in admin and 'adm-mobile-nav' in admin
app=(ROOT/'apps/web/src/App.tsx').read_text(encoding='utf-8')
assert 'beginTelegramLogin' in app and 'TelegramSecurityCard' in app
for asset in ('registration-success.png','channel-guide.png','vip-chat-guide.png','surprise-guide.png','security-guide.png'):
    path=ROOT/'apps/web/public/assets/telegram'/asset
    assert path.is_file(), asset
    data=path.read_bytes()
    assert data[:8] == b'\x89PNG\r\n\x1a\n', asset
    width=int.from_bytes(data[16:20],'big'); height=int.from_bytes(data[20:24],'big')
    assert (width,height)==(1200,675), (asset,width,height)
print('CHANAD 1.4 Telegram member auth, account binding, password setup, notification hooks, two-layer admin schema and 1200x675 onboarding assets PASS')
