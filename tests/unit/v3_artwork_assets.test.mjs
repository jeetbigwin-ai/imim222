import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

test('V3 artwork manifest references present local WebP assets', () => {
  const manifestPath = resolve(root, 'apps/web/public/assets/generated/asset-manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.release, 'CHANAD V3 artwork batch 01');
  assert.equal(manifest.assets.length, 9);
  for (const asset of manifest.assets) {
    assert.ok(Number(asset.width) > 0);
    assert.ok(Number(asset.height) > 0);
    assert.ok(existsSync(resolve(root, 'apps/web/public/assets/generated', asset.path)), asset.path);
  }
});

test('V3 catalog migration only changes artwork paths and does not publish games', () => {
  const sql = readFileSync(resolve(root, 'worker/migrations/0016_v3_visual_asset_catalog.sql'), 'utf8');
  assert.equal((sql.match(/UPDATE games SET/g) || []).length, 10);
  assert.match(sql, /cover_url='\/assets\/generated\/games\/phoenix\.webp'/);
  assert.doesNotMatch(sql, /is_maintenance\s*=\s*0|is_enabled\s*=\s*1|is_visible\s*=\s*1|release_status\s*=\s*'PUBLISHED'/i);
});
