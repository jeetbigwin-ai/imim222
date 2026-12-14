#!/usr/bin/env python3
"""THAIPAY maintenance control plane migration and source invariants."""
import pathlib, sqlite3
ROOT = pathlib.Path(__file__).resolve().parents[2]
con = sqlite3.connect(':memory:')
con.execute('PRAGMA foreign_keys=ON')
for migration in sorted((ROOT/'worker/migrations').glob('*.sql')):
    con.executescript(migration.read_text())
cols = {r[1] for r in con.execute('PRAGMA table_info(thaipay_bot_config)')}
required = {'status','transactions_enabled','deposit_enabled','withdrawal_enabled','transfer_enabled','deposit_address','reserve_address','network'}
assert required <= cols, required-cols
con.execute("INSERT INTO thaipay_bot_config(id,bot_token_ciphertext,bot_id,bot_username,updated_at) VALUES(1,'cipher','bot-id','thaipay_bot','now')")
row = con.execute('SELECT status,transactions_enabled,deposit_enabled,withdrawal_enabled,transfer_enabled,deposit_address,reserve_address,network FROM thaipay_bot_config WHERE id=1').fetchone()
assert row == ('MAINTENANCE',0,0,0,0,'TJVPPGdjLEBPDYarMtbKQkPMB1mz2k1VgB','TUpcn7Z2w7DmFJLVkJZ6KpcMR9sZ5dbJ71','TRON_TRC20'), row
assert 'event_id TEXT NOT NULL UNIQUE' in (ROOT/'worker/migrations/0038_thaipay_maintenance_integration.sql').read_text()
source = (ROOT/'worker/src/index.ts').read_text()
for token in ["/api/thaipay/status", "/api/integrations/thaipay/v1/callbacks", "/api/integrations/thaipay/v1/handshake", "X-CHANAD-SIGNATURE", "INTEGRATION_NONCE_REPLAY", "LIVE_TRANSACTIONS_NOT_READY"]:
    assert token in source, token
admin = (ROOT/'apps/web/src/admin/AdminConsole.tsx').read_text()
assert "['thaipay', '💠 THAIPAY']" in admin and "sec === 'thaipay'" in admin
print('PASS: THAIPAY migration defaults, isolated TRC20 addresses, dashboard route, signed callback and maintenance-only transaction guard')
