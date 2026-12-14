-- Configurable member-facing deposit channels. Existing payment methods remain intact.
ALTER TABLE deposit_methods ADD COLUMN channel_code TEXT NOT NULL DEFAULT 'THAIQR';
ALTER TABLE deposit_methods ADD COLUMN icon_data_url TEXT;
ALTER TABLE deposit_methods ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0 CHECK(is_pinned IN (0,1));
ALTER TABLE deposit_methods ADD COLUMN is_recommended INTEGER NOT NULL DEFAULT 0 CHECK(is_recommended IN (0,1));
ALTER TABLE deposit_methods ADD COLUMN display_order INTEGER NOT NULL DEFAULT 999;
ALTER TABLE deposit_methods ADD COLUMN promo_percent REAL NOT NULL DEFAULT 0;
ALTER TABLE deposit_methods ADD COLUMN min_order_amount REAL NOT NULL DEFAULT 1;
ALTER TABLE deposit_methods ADD COLUMN max_order_amount REAL NOT NULL DEFAULT 500000;
ALTER TABLE deposit_methods ADD COLUMN min_promo_amount REAL;
ALTER TABLE deposit_methods ADD COLUMN max_promo_amount REAL;
ALTER TABLE deposit_methods ADD COLUMN display_description TEXT NOT NULL DEFAULT '';
ALTER TABLE deposit_methods ADD COLUMN network_name TEXT NOT NULL DEFAULT '';
ALTER TABLE deposit_orders ADD COLUMN promo_percent REAL NOT NULL DEFAULT 0;
ALTER TABLE deposit_orders ADD COLUMN bonus_amount REAL NOT NULL DEFAULT 0;
UPDATE deposit_methods SET channel_code=CASE
  WHEN upper(channel_type) IN ('USDT','TRC20') THEN 'USDT'
  WHEN upper(channel_type) IN ('THAIPAY') THEN 'THAIPAY'
  ELSE 'THAIQR' END;
UPDATE deposit_methods SET display_order=CASE channel_code WHEN 'THAIQR' THEN 1 WHEN 'USDT' THEN 2 WHEN 'THAIPAY' THEN 3 ELSE 999 END,
  is_pinned=CASE WHEN channel_code IN ('THAIQR','USDT','THAIPAY') THEN 1 ELSE 0 END;
CREATE UNIQUE INDEX IF NOT EXISTS idx_deposit_methods_channel_code ON deposit_methods(channel_code);
CREATE UNIQUE INDEX IF NOT EXISTS idx_deposit_methods_pinned_order ON deposit_methods(display_order) WHERE is_pinned=1 AND is_active=1;
INSERT OR IGNORE INTO deposit_methods (id,title,channel_type,account_name,account_no,qr_image_url,payment_instructions,is_active,updated_at,channel_code,is_pinned,is_recommended,display_order,promo_percent,min_order_amount,max_order_amount,display_description)
VALUES ('chanad-usdt','USDT','USDT','','','','Configure USDT network and wallet in admin before enabling.',0,datetime('now'),'USDT',1,0,2,0,1,500000,'USDT deposit channel');
INSERT OR IGNORE INTO deposit_methods (id,title,channel_type,account_name,account_no,qr_image_url,payment_instructions,is_active,updated_at,channel_code,is_pinned,is_recommended,display_order,promo_percent,min_order_amount,max_order_amount,display_description)
VALUES ('chanad-thaipay','THAIPAY','THAIPAY','','','','THAIPAY is currently in maintenance. No transaction will be created.',1,datetime('now'),'THAIPAY',1,1,3,0,1,500000,'Telegram Bot payment · Maintenance');
