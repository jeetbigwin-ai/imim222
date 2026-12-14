import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const root = process.cwd();
const assets = resolve(root, 'apps/web/public/assets');
const covers = [
  'guardian-lion.webp','neon-dragon.webp','phoenix-blossom.webp','ocean-treasure.webp','moon-princess.webp',
  'jungle-tiger.webp','royal-vault.webp','cosmic-orbit.webp','fortune-koi.webp','golden-bull.webp'
];

test('V9 artwork batch contains ten distinct, non-empty game covers', () => {
  const hashes = new Set();
  for (const file of covers) {
    const path = resolve(assets, 'generated/games', file);
    assert.ok(existsSync(path), `missing ${file}`);
    const bytes = readFileSync(path);
    assert.ok(bytes.length > 10000, `${file} is unexpectedly small`);
    hashes.add(createHash('sha256').update(bytes).digest('hex'));
  }
  assert.equal(hashes.size, covers.length, 'cover artwork should not be duplicated');
});

test('V9 VIP, avatar, banner and symbol artwork are present', () => {
  for (let i = 0; i <= 5; i++) assert.ok(existsSync(resolve(assets, `vip/vip-${String(i).padStart(2,'0')}.svg`)));
  for (let i = 1; i <= 8; i++) assert.ok(existsSync(resolve(assets, `avatars/avatar-${String(i).padStart(2,'0')}.svg`)));
  assert.ok(existsSync(resolve(assets, 'banners/banner-vip.svg')));
  for (const symbol of ['crown','gem','wild','scatter','bell','coin','phoenix','bull','koi','dragon','moon','tiger']) {
    assert.ok(existsSync(resolve(assets, `symbols/${symbol}.svg`)), `missing ${symbol}`);
  }
});

test('V9 artwork migration changes only the first five slot and lottery artwork URLs', () => {
  const sql = readFileSync(resolve(root, 'worker/migrations/0021_v9_visual_asset_refresh.sql'), 'utf8');
  assert.equal((sql.match(/UPDATE games SET/g) || []).length, 10);
  for (const code of ['SLOT_01','SLOT_02','SLOT_03','SLOT_04','SLOT_05','3DL_01','3DL_02','3DL_03','3DL_04','3DL_05']) {
    assert.ok(sql.includes(`WHERE code='${code}'`), `missing mapping for ${code}`);
  }
  assert.doesNotMatch(sql, /is_enabled|is_visible|is_listed|release_status|is_active/i);
});
