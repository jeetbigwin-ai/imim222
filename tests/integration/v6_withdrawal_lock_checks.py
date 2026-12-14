from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[2]
conn = sqlite3.connect(':memory:')
conn.execute('PRAGMA foreign_keys=ON')
for migration in sorted((ROOT/'worker/migrations').glob('*.sql')):
    if migration.name == '0018_v6_withdrawal_lock_and_features.sql':
        break
    conn.executescript(migration.read_text(encoding='utf-8'))

for user_id in ('u-pending','u-no-refund','u-creating'):
    conn.execute("INSERT INTO users(id,username,password_hash,status,vip_level,created_at,updated_at) VALUES (?,?,?,'ACTIVE',1,'2026-12-11','2026-12-11')", (user_id,user_id,'hash'))
    account_id=f'acc-{user_id}'
    conn.execute('INSERT INTO user_payment_accounts(id,user_id,account_holder_name,bank_or_wallet_name,account_number,created_at) VALUES (?,?,?,?,?,?)',(account_id,user_id,'Test User','Test Bank','0000000000','2026-12-11'))
    status={'u-pending':'PENDING_REVIEW','u-no-refund':'REJECTED_NO_REFUND','u-creating':'CREATING'}[user_id]
    conn.execute('INSERT INTO withdrawal_orders(id,order_no,user_id,payment_account_id,amount,status,created_at_bkk,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',(f'wd-{user_id}',f'ORD-{user_id}',user_id,account_id,100,status,'2026-12-11','2026-12-11','2026-12-11'))
conn.commit()
conn.executescript((ROOT/'worker/migrations/0018_v6_withdrawal_lock_and_features.sql').read_text(encoding='utf-8'))

locks = dict(conn.execute('SELECT user_id,order_id FROM withdrawal_user_locks').fetchall())
assert locks == {u:f'wd-{u}' for u in ('u-pending','u-no-refund','u-creating')}, locks
# A second concurrent order cannot take the same user's lock.
conn.execute("INSERT OR IGNORE INTO withdrawal_user_locks(user_id,order_id,locked_at) VALUES ('u-pending','wd-second','2026-12-11')")
assert conn.execute("SELECT order_id FROM withdrawal_user_locks WHERE user_id='u-pending'").fetchone()[0] == 'wd-u-pending'
# Paid / refunded final callbacks release the lock; no-refund remains locked.
conn.execute("UPDATE withdrawal_orders SET status='PAID' WHERE id='wd-u-pending'")
conn.execute("DELETE FROM withdrawal_user_locks WHERE user_id='u-pending'")
assert conn.execute("SELECT 1 FROM withdrawal_user_locks WHERE user_id='u-pending'").fetchone() is None
assert conn.execute("SELECT 1 FROM withdrawal_user_locks WHERE user_id='u-no-refund'").fetchone() is not None
assert conn.execute("SELECT 1 FROM withdrawal_user_locks WHERE user_id='u-creating'").fetchone() is not None
print('PASS: V6 migration backfills locks for existing pending / creating / no-refund withdrawals and enforces one lock per user')
