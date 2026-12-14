-- BWIN999 V9.1 game presentation metadata. No gameplay math or payout configuration changes.
ALTER TABLE games ADD COLUMN max_multiplier INTEGER;
UPDATE games SET max_multiplier=88 WHERE code='SUPER_BULL';
-- Original cover-led catalogue labels; only update matching catalogue entries.
UPDATE games SET name_en='Guardian Lion', name_th='สิงโตผู้พิทักษ์' WHERE code='SLOT_01';
UPDATE games SET name_en='Neon Dragon', name_th='มังกรนีออน' WHERE code='SLOT_02';
UPDATE games SET name_en='Phoenix Blossom', name_th='ฟีนิกซ์บุปผา' WHERE code='SLOT_03';
UPDATE games SET name_en='Ocean Treasure', name_th='สมบัติมหาสมุทร' WHERE code='SLOT_04';
UPDATE games SET name_en='Moon Princess', name_th='เจ้าหญิงจันทรา' WHERE code='SLOT_05';
UPDATE games SET name_en='Jungle Tiger', name_th='เสือแห่งพงไพร' WHERE code='3DL_01';
UPDATE games SET name_en='Royal Vault', name_th='คลังสมบัติหลวง' WHERE code='3DL_02';
UPDATE games SET name_en='Cosmic Orbit', name_th='วงโคจรจักรวาล' WHERE code='3DL_03';
UPDATE games SET name_en='Fortune Koi', name_th='ปลาคาร์ปนำโชค' WHERE code='3DL_04';
UPDATE games SET name_en='Golden Bull', name_th='กระทิงทองคำ' WHERE code='3DL_05';
