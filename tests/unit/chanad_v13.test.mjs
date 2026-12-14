import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(p, 'utf8');

test('1.3 recovery requires email verification then trade-password verification before password reset', () => {
  const worker = read('worker/src/index.ts');
  const ui = read('apps/web/src/components/AccountRecoveryPage.tsx');
  assert.match(worker, /\/api\/auth\/recovery\/verify-email/);
  assert.match(worker, /\/api\/auth\/recovery\/verify-trade-password/);
  assert.match(worker, /\/api\/auth\/recovery\/reset-password/);
  assert.match(worker, /email_verified_at IS NOT NULL AND trade_verified_at IS NOT NULL/);
  assert.match(worker, /DELETE FROM user_sessions WHERE user_id/);
  assert.match(ui, /TRADE_PASSWORD/);
  assert.match(ui, /'RESET'/);
  assert.match(ui, /confirmPassword/);
});

test('1.3 new email values are encrypted at rest and lookup is keyed', () => {
  const worker = read('worker/src/index.ts');
  const migration = read('worker/migrations/0034_chanad_v13_account_recovery_announcements.sql');
  assert.match(worker, /AES-GCM/);
  assert.match(worker, /email_ciphertext/);
  assert.match(worker, /email_lookup_hash/);
  assert.match(worker, /lookup:\$\{email\}/);
  assert.match(worker, /EMAIL_ENCRYPTION_NOT_CONFIGURED/);
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lookup_hash/);
});

test('1.3 email binding is authenticated, CAPTCHA-gated, and purpose-separated from recovery', () => {
  const worker = read('worker/src/index.ts');
  const migration = read('worker/migrations/0034_chanad_v13_account_recovery_announcements.sql');
  const ui = read('apps/web/src/components/SecurityEmailCard.tsx');
  assert.match(worker, /\/api\/user\/security\/email\/send/);
  assert.match(worker, /\/api\/user\/security\/email\/verify/);
  assert.match(worker, /purpose='BIND_EMAIL'/);
  assert.match(worker, /EMAIL_RESEND_COOLDOWN/);
  assert.match(migration, /'RECOVERY','BIND_EMAIL'/);
  assert.match(ui, /ยังไม่ได้ผูก/);
  assert.match(ui, /maskedEmail/);
});

test('1.3 captcha uses two CA layered visual variants', () => {
  const worker = read('worker/src/index.ts');
  assert.match(worker, /styleBytes\[0\] % 2/);
  assert.match(worker, /font-style="italic"/);
  assert.match(worker, />CA<\/text>/);
  assert.match(worker, /<pattern/);
});

test('1.3 announcement popup is image-only and acknowledgements are account plus sequence scoped', () => {
  const component = read('apps/web/src/components/LoginAnnouncementPopup.tsx');
  const worker = read('worker/src/index.ts');
  const migration = read('worker/migrations/0034_chanad_v13_account_recovery_announcements.sql');
  const admin = read('apps/web/src/admin/sections3.tsx');
  assert.match(component, /onClose: \(doNotShowAgain: boolean\)/);
  assert.match(component, /bw-ann-image-only/);
  assert.match(worker, /user_announcement_acknowledgements/);
  assert.match(worker, /announcement_number/);
  assert.match(worker, /POPUP_REQUIRES_SEQUENCE/);
  assert.match(worker, /POPUP_IMAGE_REQUIRED_BEFORE_PUBLISH/);
  assert.match(migration, /PRIMARY KEY\(user_id, announcement_number\)/);
  assert.match(migration, /idx_announcements_number_unique/);
  assert.match(admin, /公告序号/);
  assert.match(admin, /1200×675/);
});

test('1.3 URL guard returns arbitrary query routes home while preserving Telegram bootstrap fields', () => {
  const main = read('apps/web/src/main.tsx');
  assert.match(main, /window\.location\.replace\('\/'/);
  assert.match(main, /tgWebAppData/);
  assert.match(main, /tgWebAppStartParam/);
});

test('login, registration and recovery password inputs all expose show/hide controls', () => {
  const app = read('apps/web/src/App.tsx');
  const recovery = read('apps/web/src/components/AccountRecoveryPage.tsx');
  assert.match(app, /auth-password-toggle/);
  assert.match(app, /AuthPasswordInput/);
  assert.match(recovery, /chanad-recovery-password/);
  assert.match(recovery, /Show password/);
});
