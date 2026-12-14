#!/usr/bin/env python3
"""Exercise the additive CHANAD 1.1 feedback migration against SQLite."""
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DB = sqlite3.connect(':memory:')
# Sentinel records model existing production-sensitive tables. The migration must not touch them.
for table in ('users', 'wallet_accounts', 'wallet_ledger', 'deposit_orders', 'withdrawal_orders', 'game_rounds'):
    DB.execute(f'CREATE TABLE {table} (id TEXT PRIMARY KEY, marker TEXT NOT NULL)')
    DB.execute(f'INSERT INTO {table} VALUES (?,?)', (f'{table}-sentinel', 'preserve-me'))
DB.executescript((ROOT / 'worker/migrations/0033_chanad_feedback_inbox.sql').read_text(encoding='utf-8'))

columns = {row[1] for row in DB.execute('PRAGMA table_info(customer_feedback)')}
required = {'id','account_contact','problem','contact_method','contact_value','status','admin_note','created_at','updated_at','resolved_at','resolved_by'}
assert required <= columns, f'missing feedback columns: {required-columns}'
DB.execute("INSERT INTO customer_feedback(id,account_contact,problem,contact_method,contact_value,status,created_at,updated_at) VALUES(?,?,?,?,?,'OPEN','now','now')", ('f-1','member-1','login issue','TELEGRAM','@member'))
assert DB.execute('SELECT COUNT(*) FROM customer_feedback').fetchone()[0] == 1

for i in range(1, 7):
    row = DB.execute("INSERT INTO customer_feedback_rate_limits(bucket_key,request_count,window_started_at) VALUES('ip-hash',1,'2026-12-13T00:00:00Z') ON CONFLICT(bucket_key) DO UPDATE SET request_count=request_count+1 RETURNING request_count").fetchone()
    assert row[0] == i

try:
    DB.execute("INSERT INTO customer_feedback(id,account_contact,problem,contact_method,contact_value,status,created_at,updated_at) VALUES(?,?,?,?,?,'OPEN','now','now')", ('f-invalid','member-1','bad channel','LINE','@member'))
    raise AssertionError('unsupported feedback contact method was accepted')
except sqlite3.IntegrityError:
    pass

for table in ('users', 'wallet_accounts', 'wallet_ledger', 'deposit_orders', 'withdrawal_orders', 'game_rounds'):
    assert DB.execute(f'SELECT marker FROM {table} WHERE id=?', (f'{table}-sentinel',)).fetchone() == ('preserve-me',)
print('PASS: CHANAD 1.1 feedback migration is additive; schema, rate-limit upsert and channel constraint verified')
