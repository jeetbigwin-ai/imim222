-- V6: enforce one open withdrawal per user at the database layer.
-- REJECTED_NO_REFUND remains locked because the funds remain frozen.
CREATE TABLE IF NOT EXISTS withdrawal_user_locks (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES withdrawal_orders(id) ON DELETE CASCADE,
  locked_at TEXT NOT NULL
);
INSERT OR IGNORE INTO withdrawal_user_locks (user_id,order_id,locked_at)
SELECT user_id,MIN(id),MIN(created_at) FROM withdrawal_orders
WHERE status IN ('CREATING','PENDING_REVIEW','REJECTED_NO_REFUND') GROUP BY user_id;

-- Per-game feature controls. These settings never grant the browser authority
-- to determine an outcome; all use is validated by the Worker.
CREATE TABLE IF NOT EXISTS game_feature_configs (
  id TEXT PRIMARY KEY,
  game_code TEXT NOT NULL,
  feature_key TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 0 CHECK (is_enabled IN (0,1)),
  trigger_probability_multiplier REAL NOT NULL DEFAULT 1.5 CHECK (trigger_probability_multiplier >= 1 AND trigger_probability_multiplier <= 3),
  bet_charge_multiplier REAL NOT NULL DEFAULT 1.5 CHECK (bet_charge_multiplier >= 1 AND bet_charge_multiplier <= 3),
  payout_stake_basis TEXT NOT NULL DEFAULT 'BASE_BET' CHECK (payout_stake_basis = 'BASE_BET'),
  updated_by TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(game_code, feature_key)
);
INSERT OR IGNORE INTO game_feature_configs
(id, game_code, feature_key, is_enabled, trigger_probability_multiplier, bet_charge_multiplier, payout_stake_basis, updated_at)
VALUES
('gfc-dowin-freegame-boost', 'DOWIN_LION_DANCE', 'FREE_GAME_BOOST', 0, 1.5, 1.5, 'BASE_BET', datetime('now'));

-- Customer-service destinations are configured by an administrator.
CREATE TABLE IF NOT EXISTS support_channels (
  channel_key TEXT PRIMARY KEY CHECK (channel_key IN ('TELEGRAM','WHATSAPP')),
  display_name TEXT NOT NULL,
  contact_url TEXT NOT NULL DEFAULT '',
  is_enabled INTEGER NOT NULL DEFAULT 0 CHECK (is_enabled IN (0,1)),
  service_status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (service_status IN ('AVAILABLE','BUSY','OFFLINE')),
  updated_by TEXT,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO support_channels (channel_key,display_name,contact_url,is_enabled,service_status,updated_at)
VALUES ('TELEGRAM','Telegram','',0,'AVAILABLE',datetime('now')),
       ('WHATSAPP','WhatsApp','',0,'AVAILABLE',datetime('now'));

ALTER TABLE game_rounds ADD COLUMN base_bet_amount REAL NOT NULL DEFAULT 0;
ALTER TABLE game_rounds ADD COLUMN boost_enabled INTEGER NOT NULL DEFAULT 0;


-- Thai-only player-facing catalog copy and remove the legacy generic lottery category.
UPDATE game_categories SET name='สล็อต',is_visible=1 WHERE code='slots';
UPDATE game_categories SET name='ลอตเตอรี่ 3 มิติ',is_visible=1 WHERE code='3d_lottery';
UPDATE game_categories SET name='ลอตเตอรี่ (ปิดใช้งาน)',is_visible=0 WHERE code='lottery';
UPDATE games SET name='วิหารมังกรทอง',name_th='วิหารมังกรทอง',description='เกมสล็อตธีมวิหารมังกร พร้อมภาพประกอบและระบบรางวัล' WHERE code='SLOT_01';
UPDATE games SET name='วงล้อแห่งโชคลาภ',name_th='วงล้อแห่งโชคลาภ',description='เกมสล็อตธีมวงล้อแห่งโชคลาภ พร้อมเอฟเฟกต์ภาพเคลื่อนไหว' WHERE code='SLOT_02';
UPDATE games SET name='สัตว์เทพนำโชค',name_th='สัตว์เทพนำโชค',description='เกมสล็อตธีมสัตว์เทพและสมบัติล้ำค่า' WHERE code='SLOT_03';
UPDATE games SET name='อัญมณีแห่งดวงดาว',name_th='อัญมณีแห่งดวงดาว',description='เกมสล็อตธีมอัญมณีและดวงดาว' WHERE code='SLOT_04';
UPDATE games SET name='ขุมทรัพย์แห่งความลับ',name_th='ขุมทรัพย์แห่งความลับ',description='ช่องเกมสำรองที่ยังไม่เปิดให้บริการ' WHERE code='SLOT_05';
UPDATE deposit_methods SET title='คิวอาร์พร้อมเพย์ (ยังไม่ตั้งค่า)',payment_instructions='ยังไม่ได้กำหนดข้อมูลรับเงินจริง ช่องทางนี้ยังไม่เปิดให้บริการ' WHERE id='dm-active-1';
UPDATE reward_rules SET name='โบนัสคืนยอดเดิมพันรายวัน' WHERE reward_type='REBATE';
UPDATE reward_rules SET name='โบนัสคืนเงินจากยอดขาดทุนรายวัน' WHERE reward_type='LOSS_RETURN';

-- V6 catalog: five visible entries per category plus 25 hidden reserved slots.
-- Replace one generic Slot placeholder with the original DOWIN Lion Dance game.
UPDATE games SET is_enabled=0,is_visible=1,is_listed=1,is_maintenance=1,is_active=0,updated_at=CURRENT_TIMESTAMP WHERE code='SLOT_05';
INSERT OR IGNORE INTO games
(id,code,name,name_en,category_code,icon_url,cover_url,description,version,entry_url,bundle_ref,is_maintenance,is_recommended,is_active,sort_order,created_at,updated_at,name_th,integration_type,thumbnail_url,is_listed,provider_supports_rtp,updated_by,is_enabled,is_visible,release_status,release_url,entrypoint_path,manifest_sha256)
VALUES
('game-dowin-lion-dance','DOWIN_LION_DANCE','ตำนานสิงโตทอง','Golden Lion Legend','slots','/assets/icons/cat-slots.svg','/assets/generated/games/dowin-lion-dance-cover.webp','สล็อตธีมเทศกาลตรุษจีน พร้อมระบบ 243 WAYS และฟีเจอร์โคมไฟ รุ่นตัวอย่างที่ยังไม่เผยแพร่','1.0.0','/games/DOWIN_LION_DANCE/1.0.0/index.html','github-release-pending',1,1,1,1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ตำนานสิงโตทอง','PLATFORM_MANAGED','/assets/generated/games/dowin-lion-dance-cover.webp',1,0,NULL,1,1,'UNPUBLISHED',NULL,'index.html','bd436d2dfe376707546f44491c5771a4b699974e739cbb789669d757371bafd0');
INSERT OR IGNORE INTO game_configs (game_id,theoretical_rtp,configured_rtp,supports_platform_rtp_edit,provider_endpoint,rtp_updated_at,payout_table_json)
VALUES ('game-dowin-lion-dance',96.00,96.00,1,NULL,CURRENT_TIMESTAMP,NULL);

-- V5 already provides five visible 3D Lottery entries and 25 hidden reserves.


-- V5 already provides 25 hidden reserved slots in each category; retain them.




-- RTP remains server-side audit data and is never embedded in player round JSON.
ALTER TABLE game_rounds ADD COLUMN effective_rtp REAL;
ALTER TABLE game_rounds ADD COLUMN paytable_expected_rtp REAL;
