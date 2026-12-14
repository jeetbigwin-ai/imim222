import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');

test('CHANAD 1.5.2 release metadata includes game presentation and THAIPAY maintenance boundary', () => {
  assert.equal(read('VERSION').trim(), '1.5.2');
  assert.equal(JSON.parse(read('package.json')).version, '1.5.2');
  assert.ok(existsSync('worker/migrations/0035_chanad_telegram_auth_and_admin_two_factor.sql'));
  assert.ok(existsSync('worker/migrations/0037_deposit_channel_configuration.sql'));
  assert.ok(existsSync('worker/migrations/0038_thaipay_maintenance_integration.sql'));
  assert.ok(existsSync('tests/integration/thaipay_maintenance_integration_check.py'));
  assert.ok(existsSync('docs/CHANAD_1.1_GAME_INTERFACE_DEVELOPMENT_GUIDE.md'));
  assert.ok(existsSync('docs/CHANAD_THAIPAYBOT_API_CONTRACT_V1.md'));
  assert.ok(existsSync('docs/CHANAD_1.5.2_GAME_INTERFACE_DEVELOPMENT_GUIDE.md'));
  assert.ok(existsSync('docs/CHANAD_1.5.2_RELEASE_NOTES.md'));
  assert.ok(existsSync('worker/migrations/0033_chanad_feedback_inbox.sql'));
});

test('login loader keeps the C emblem fixed while only the outer orbits rotate', () => {
  const loader = read('apps/web/src/components/SplashLoader.tsx');
  const css = read('apps/web/src/styles/v9.css');
  assert.match(loader, /chanad-c-orb\.svg/);
  assert.match(css, /\.bw-splash-crest\{width:112px;height:112px;animation:none\}/);
  assert.match(css, /\.bw-splash-orbit-one[^}]*animation:bwSpin/);
  assert.match(css, /\.bw-splash-orbit-two[^}]*animation:bwSpin/);
  assert.ok(!existsSync('apps/web/public/assets/brand/chanad-ca.svg'));
});

test('beach scene animates waves and surfer direction, not the whole scene vertically', () => {
  const scene = read('apps/web/public/assets/backgrounds/chanad-beach-login.svg');
  assert.match(scene, /class="foam foam-a"/);
  assert.match(scene, /class="wave wave-one"/);
  assert.match(scene, /values="910 350;924 346;910 350;896 354;910 350"/);
  assert.doesNotMatch(scene, /values="910 350;910 344;910 350"/);
  assert.match(scene, /prefers-reduced-motion:reduce/);
});

test('auth view hides app navigation and supports resume refresh', () => {
  const app = read('apps/web/src/App.tsx');
  const css = read('apps/web/src/styles/v9.css');
  assert.match(app, /className="app-header"/);
  assert.match(css, /\.is-auth-screen \.bw-fab-stack,\.is-auth-screen \.bw-nav,\.is-auth-screen \.app-header/);
  assert.match(app, /visibilitychange/);
  assert.match(app, /pageshow/);
  assert.match(app, /visible=\{loading \|\| authSubmitting\}/);
});

test('login feedback writes through the public Worker endpoint and is visible in the admin inbox', () => {
  const app = read('apps/web/src/App.tsx');
  const worker = read('worker/src/index.ts');
  const admin = read('apps/web/src/admin/Feedback.tsx');
  const migration = read('worker/migrations/0033_chanad_feedback_inbox.sql');
  assert.match(app, /fetch\('\/api\/public\/feedback'/);
  assert.match(worker, /app\.post\('\/api\/public\/feedback'/);
  assert.match(worker, /app\.get\('\/api\/admin\/feedback'/);
  assert.match(worker, /customer_feedback_rate_limits/);
  assert.match(admin, /登录页意见反馈/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS customer_feedback/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS customer_feedback_rate_limits/);
});

test('THAIPAY remains maintenance-only and cannot create a Thai QR order', () => {
  const app = read('apps/web/src/App.tsx');
  assert.match(app, /THAIPAY กำลังปรับปรุง/);
  assert.match(app, /channelCode:selectedDepositChannel/);
  assert.match(app, /selectedDepositChannel==='THAIPAY'/);
  assert.match(app, /fetch\('\/api\/thaipay\/status'\)/);
  assert.match(app, /thaipayStatus\.maintenance/);
  assert.match(app, /Number\(channel\.is_active\)!==1/);
  const contract = read('docs/CHANAD_THAIPAYBOT_API_CONTRACT_V1.md');
  assert.match(contract, /Token 验证成功只表示 Bot 身份有效/);
  assert.ok(contract.includes('/api/thaipay/status'));
  assert.match(contract, /THAIPAY_INTEGRATION_SECRET/);
  assert.match(contract, /maintenance inbox only/);
});
