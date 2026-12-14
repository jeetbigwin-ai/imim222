-- BWIN999 V9.1 visual refresh: assign ten distinct original game-cover assets.
-- This migration changes presentation URLs only; it does not publish or enable any game.
UPDATE games SET cover_url='/assets/generated/games/guardian-lion.webp', thumbnail_url='/assets/generated/games/guardian-lion.webp' WHERE code='SLOT_01';
UPDATE games SET cover_url='/assets/generated/games/neon-dragon.webp', thumbnail_url='/assets/generated/games/neon-dragon.webp' WHERE code='SLOT_02';
UPDATE games SET cover_url='/assets/generated/games/phoenix-blossom.webp', thumbnail_url='/assets/generated/games/phoenix-blossom.webp' WHERE code='SLOT_03';
UPDATE games SET cover_url='/assets/generated/games/ocean-treasure.webp', thumbnail_url='/assets/generated/games/ocean-treasure.webp' WHERE code='SLOT_04';
UPDATE games SET cover_url='/assets/generated/games/moon-princess.webp', thumbnail_url='/assets/generated/games/moon-princess.webp' WHERE code='SLOT_05';
UPDATE games SET cover_url='/assets/generated/games/jungle-tiger.webp', thumbnail_url='/assets/generated/games/jungle-tiger.webp' WHERE code='3DL_01';
UPDATE games SET cover_url='/assets/generated/games/royal-vault.webp', thumbnail_url='/assets/generated/games/royal-vault.webp' WHERE code='3DL_02';
UPDATE games SET cover_url='/assets/generated/games/cosmic-orbit.webp', thumbnail_url='/assets/generated/games/cosmic-orbit.webp' WHERE code='3DL_03';
UPDATE games SET cover_url='/assets/generated/games/fortune-koi.webp', thumbnail_url='/assets/generated/games/fortune-koi.webp' WHERE code='3DL_04';
UPDATE games SET cover_url='/assets/generated/games/golden-bull.webp', thumbnail_url='/assets/generated/games/golden-bull.webp' WHERE code='3DL_05';
