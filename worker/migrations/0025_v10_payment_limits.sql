-- V10: deposit / withdrawal limits and turnover requirement (all editable from the admin console, audited).
INSERT OR IGNORE INTO risk_settings (setting_key,setting_value,updated_at,updated_by) VALUES
 ('deposit_min_amount','100',CURRENT_TIMESTAMP,'SYSTEM'),
 ('deposit_max_amount','500000',CURRENT_TIMESTAMP,'SYSTEM'),
 ('withdraw_min_amount','100',CURRENT_TIMESTAMP,'SYSTEM'),
 ('withdraw_max_amount','200000',CURRENT_TIMESTAMP,'SYSTEM'),
 ('withdraw_daily_max_amount','500000',CURRENT_TIMESTAMP,'SYSTEM'),
 ('withdraw_turnover_multiplier','1',CURRENT_TIMESTAMP,'SYSTEM');
