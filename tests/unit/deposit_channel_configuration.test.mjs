import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('deposit channel config supports ThaiQR and USDT orders while THAIPAY stays maintenance-only', () => {
  const worker = read('worker/src/index.ts');
  const app = read('apps/web/src/App.tsx');
  assert.match(worker, /app\.get\('\/api\/deposits\/config'/);
  assert.match(worker, /channel_code=\?'/);
  assert.match(worker, /if \(channelCode === 'THAIPAY'\) return c\.json\(\{ error: 'THAIPAY_MAINTENANCE' \}/);
  assert.match(worker, /computeUniquePayableAmount\(c\.env\.DB, amount\)/);
  assert.match(worker, /promo_percent, bonus_amount/);
  assert.match(worker, /USDT_NETWORK_REQUIRED/);
  assert.match(app, /channelCode:selectedDepositChannel/);
  assert.match(app, /hot-flame\.png/);
  assert.match(app, /deposit-module-spinner/);
});

test('announcement presets are drafts and cannot publish without an image', () => {
  const admin = read('apps/web/src/admin/sections3.tsx');
  const worker = read('worker/src/index.ts');
  for (const n of ['9001', '9002', '9003']) assert.ok(admin.includes(n));
  assert.match(admin, /仅创建草稿，不会自动发布/);
  assert.match(worker, /POPUP_IMAGE_REQUIRED_BEFORE_PUBLISH/);
});
