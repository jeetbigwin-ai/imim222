-- BWIN999 Initial Seed Data
INSERT OR IGNORE INTO game_categories (id, code, name, sort_order, is_visible) VALUES
('cat-slots', 'slots', '老虎机', 1, 1),
('cat-lottery', 'lottery', '彩票', 2, 1);
INSERT OR IGNORE INTO user_avatars (id, title, image_url, sort_order, is_active) VALUES
('avatar-01', 'Classic Portrait 01', '/assets/avatars/avatar-01.svg', 1, 1),
('avatar-02', 'Classic Portrait 02', '/assets/avatars/avatar-02.svg', 2, 1),
('avatar-03', 'Classic Portrait 03', '/assets/avatars/avatar-03.svg', 3, 1),
('avatar-04', 'Classic Portrait 04', '/assets/avatars/avatar-04.svg', 4, 1),
('avatar-05', 'Classic Portrait 05', '/assets/avatars/avatar-05.svg', 5, 1),
('avatar-06', 'Classic Portrait 06', '/assets/avatars/avatar-06.svg', 6, 1),
('avatar-07', 'Classic Portrait 07', '/assets/avatars/avatar-07.svg', 7, 1),
('avatar-08', 'Classic Portrait 08', '/assets/avatars/avatar-08.svg', 8, 1);
INSERT OR IGNORE INTO games (id, code, name, name_en, category_code, icon_url, cover_url, description, version, entry_url, bundle_ref, is_maintenance, is_recommended, is_active, sort_order, created_at, updated_at) VALUES
('game-slot-1', 'SLOT_01', '黄金老虎机一号', 'Golden Tiger Slot 01', 'slots', '/assets/icons/maintenance-gear.svg', '/assets/games/slots/slot-01-cover.svg', '预置老虎机游戏槽位 #1，当前处于维护状态。', '1.0.0', '/games/slot-01/index.html', 'bundle://slots/slot-01-v1.0.0', 1, 1, 1, 1, '2026-12-09T00:00:00Z', '2026-12-09T00:00:00Z'),
('game-slot-2', 'SLOT_02', '幸运转轮二号', 'Fortune Wheel Slot 02', 'slots', '/assets/icons/maintenance-gear.svg', '/assets/games/slots/slot-02-cover.svg', '预置老虎机游戏槽位 #2，当前处于维护状态。', '1.0.0', '/games/slot-02/index.html', 'bundle://slots/slot-02-v1.0.0', 1, 1, 1, 2, '2026-12-09T00:00:00Z', '2026-12-09T00:00:00Z'),
('game-slot-3', 'SLOT_03', '招财神兽三号', 'Prosperity Beast Slot 03', 'slots', '/assets/icons/maintenance-gear.svg', '/assets/games/slots/slot-03-cover.svg', '预置老虎机游戏槽位 #3，当前处于维护状态。', '1.0.0', '/games/slot-03/index.html', 'bundle://slots/slot-03-v1.0.0', 1, 0, 1, 3, '2026-12-09T00:00:00Z', '2026-12-09T00:00:00Z'),
('game-slot-4', 'SLOT_04', '星辰宝石四号', 'Starlight Gems Slot 04', 'slots', '/assets/icons/maintenance-gear.svg', '/assets/games/slots/slot-04-cover.svg', '预置老虎机游戏槽位 #4，当前处于维护状态。', '1.0.0', '/games/slot-04/index.html', 'bundle://slots/slot-04-v1.0.0', 1, 0, 1, 4, '2026-12-09T00:00:00Z', '2026-12-09T00:00:00Z'),
('game-slot-5', 'SLOT_05', '秘境宝藏五号', 'Mystic Treasure Slot 05', 'slots', '/assets/icons/maintenance-gear.svg', '/assets/games/slots/slot-05-cover.svg', '预置老虎机游戏槽位 #5，当前处于维护状态。', '1.0.0', '/games/slot-05/index.html', 'bundle://slots/slot-05-v1.0.0', 1, 0, 1, 5, '2026-12-09T00:00:00Z', '2026-12-09T00:00:00Z'),
('game-lot-1', 'LOT_01', '极速快乐彩一号', 'Turbo Lottery 01', 'lottery', '/assets/icons/maintenance-gear.svg', '/assets/games/lottery/lottery-01-cover.svg', '预置彩票游戏槽位 #1，当前处于维护状态。', '1.0.0', '/games/lottery-01/index.html', 'bundle://lottery/lottery-01-v1.0.0', 1, 1, 1, 1, '2026-12-09T00:00:00Z', '2026-12-09T00:00:00Z'),
('game-lot-2', 'LOT_02', '黄金号码彩二号', 'Golden Number Lottery 02', 'lottery', '/assets/icons/maintenance-gear.svg', '/assets/games/lottery/lottery-02-cover.svg', '预置彩票游戏槽位 #2，当前处于维护状态。', '1.0.0', '/games/lottery-02/index.html', 'bundle://lottery/lottery-02-v1.0.0', 1, 0, 1, 2, '2026-12-09T00:00:00Z', '2026-12-09T00:00:00Z');
INSERT OR IGNORE INTO game_configs (game_id, theoretical_rtp, configured_rtp, supports_platform_rtp_edit, provider_endpoint, rtp_updated_at) VALUES
('game-slot-1', 96.50, NULL, 0, NULL, '2026-12-09T00:00:00Z'),
('game-slot-2', 96.20, NULL, 0, NULL, '2026-12-09T00:00:00Z'),
('game-slot-3', 96.80, NULL, 0, NULL, '2026-12-09T00:00:00Z'),
('game-slot-4', 95.90, NULL, 0, NULL, '2026-12-09T00:00:00Z'),
('game-slot-5', 96.40, NULL, 0, NULL, '2026-12-09T00:00:00Z'),
('game-lot-1', 94.00, NULL, 0, NULL, '2026-12-09T00:00:00Z'),
('game-lot-2', 94.50, NULL, 0, NULL, '2026-12-09T00:00:00Z');
INSERT OR IGNORE INTO deposit_methods (id, title, channel_type, account_name, account_no, qr_image_url, payment_instructions, is_active, updated_at) VALUES
('dm-active-1', 'THAI QR — NOT CONFIGURED', 'THAI_QR', 'NOT_CONFIGURED', 'NOT_CONFIGURED', NULL, '真实收款资料尚未配置。', 0, '2026-12-09T00:00:00Z');
INSERT OR IGNORE INTO reward_rules (id, reward_type, name, rate_percent, min_qualified_amount, max_reward_amount, schedule_cron, auto_claim, is_enabled, updated_at) VALUES
('rule-rebate', 'REBATE', '每日反水奖励', 0.80, 100.00, 5000.00, '0 17 * * *', 0, 1, '2026-12-09T00:00:00Z'),
('rule-loss', 'LOSS_RETURN', '每日亏损返还奖励', 5.00, 200.00, 10000.00, '30 17 * * *', 0, 1, '2026-12-09T00:00:00Z');
