-- BWIN999 V3: point the first five public catalog entries in each supported category
-- at authored high-resolution WebP artwork. Game availability flags are intentionally untouched.
UPDATE games SET
  cover_url='/assets/generated/games/phoenix.webp',
  thumbnail_url='/assets/generated/games/phoenix.webp'
WHERE code='SLOT_01';
UPDATE games SET
  cover_url='/assets/generated/games/treasure-vault.webp',
  thumbnail_url='/assets/generated/games/treasure-vault.webp'
WHERE code='SLOT_02';
UPDATE games SET
  cover_url='/assets/generated/games/golden-dragon.webp',
  thumbnail_url='/assets/generated/games/golden-dragon.webp'
WHERE code='SLOT_03';
UPDATE games SET
  cover_url='/assets/generated/games/celestial-moon.webp',
  thumbnail_url='/assets/generated/games/celestial-moon.webp'
WHERE code='SLOT_04';
UPDATE games SET
  cover_url='/assets/generated/games/fortune-wheel.webp',
  thumbnail_url='/assets/generated/games/fortune-wheel.webp'
WHERE code='SLOT_05';
UPDATE games SET
  cover_url='/assets/generated/games/prize-orbs.webp',
  thumbnail_url='/assets/generated/games/prize-orbs.webp'
WHERE code='3DL_01';
UPDATE games SET
  cover_url='/assets/generated/games/fortune-wheel.webp',
  thumbnail_url='/assets/generated/games/fortune-wheel.webp'
WHERE code='3DL_02';
UPDATE games SET
  cover_url='/assets/generated/games/celestial-moon.webp',
  thumbnail_url='/assets/generated/games/celestial-moon.webp'
WHERE code='3DL_03';
UPDATE games SET
  cover_url='/assets/generated/games/golden-dragon.webp',
  thumbnail_url='/assets/generated/games/golden-dragon.webp'
WHERE code='3DL_04';
UPDATE games SET
  cover_url='/assets/generated/games/treasure-vault.webp',
  thumbnail_url='/assets/generated/games/treasure-vault.webp'
WHERE code='3DL_05';
