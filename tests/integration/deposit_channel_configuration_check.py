#!/usr/bin/env python3
"""Fresh-database checks for CHANAD deposit channel migration/config constraints."""
import pathlib
import sqlite3

ROOT = pathlib.Path(__file__).resolve().parents[2]
MIGRATIONS = ROOT / 'worker' / 'migrations'

def main():
    db = sqlite3.connect(':memory:')
    for name in ('0001_init_schema.sql', '0002_seed_initial_data.sql', '0037_deposit_channel_configuration.sql'):
        db.executescript((MIGRATIONS / name).read_text())
    rows = db.execute('SELECT channel_code,is_active,is_pinned,display_order,qr_image_url FROM deposit_methods ORDER BY display_order').fetchall()
    assert [r[0] for r in rows] == ['THAIQR', 'USDT', 'THAIPAY'], rows
    assert rows[0][4] is None and rows[1][4] == '' and rows[2][4] == ''
    assert rows[1][1] == 0, 'USDT must remain unavailable until its wallet/network is configured'
    assert rows[2][1] == 1, 'THAIPAY info page remains visible while transaction endpoint is maintenance-gated'
    try:
        db.execute("INSERT INTO deposit_methods (id,title,channel_type,account_name,account_no,qr_image_url,payment_instructions,is_active,updated_at,channel_code,is_pinned,display_order) VALUES ('dup','duplicate','CUSTOM','','','','',1,'now','CUSTOM',1,3)")
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError('duplicate active pinned order was accepted')
    try:
        db.execute("INSERT INTO deposit_methods (id,title,channel_type,account_name,account_no,qr_image_url,payment_instructions,is_active,updated_at,channel_code) VALUES ('dup-code','duplicate','CUSTOM','','','','',0,'now','USDT')")
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError('duplicate channel code was accepted')
    db.execute("UPDATE deposit_methods SET is_active=1 WHERE channel_code='USDT'")
    assert db.execute("SELECT count(*) FROM deposit_methods WHERE channel_code='USDT' AND is_active=1").fetchone()[0] == 1
    print('PASS: fresh migrations, fixed channels, default assets, disabled USDT, unique channel codes, pinned order collision guard')

if __name__ == '__main__':
    main()
