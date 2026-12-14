import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync('apps/web/public/games/super-bull/manifest.json','utf8'));
const math = JSON.parse(readFileSync('apps/web/public/games/super-bull/math.json','utf8'));
const migration = readFileSync('worker/migrations/0018_v6_withdrawal_lock_and_features.sql','utf8');
const runtime = readFileSync('worker/src/services/gameRuntimeService.ts','utf8');
const worker = readFileSync('worker/src/index.ts','utf8');

test('V7 Super Bull manifest and original math are exact', () => {
  assert.equal(manifest.loader,'DOWIN GAMING');
  assert.equal(manifest.gameCode,'SUPER_BULL');
  assert.deepEqual(math.bets,[1,2,4,5,10,20,40,50,100,250,500,1000,2000]);
  assert.deepEqual(math.rules.map((r)=>[r.id,r.mult]),[['Y3',88],['R3',58],['G3',28],['ANY',8]]);
  assert.deepEqual(math.reels[0],['S','S','S','Y','R','Y','S','S','S','Y','S','S','G','G','S','G','G','S','S','S']);
});

test('withdrawal locks, boost settings and RTP audit columns exist in V6 migration', () => {
  assert.match(migration,/CREATE TABLE IF NOT EXISTS withdrawal_user_locks/);
  assert.match(migration,/CREATE TABLE IF NOT EXISTS game_feature_configs/);
  assert.match(migration,/ADD COLUMN base_bet_amount/);
  assert.match(migration,/ADD COLUMN effective_rtp/);
  assert.match(worker,/WITHDRAWAL_ALREADY_PENDING/);
});

test('player game outcome payload excludes RTP fields', () => {
  assert.match(runtime,/delete value\.effectiveRtp/);
  assert.match(runtime,/delete value\.paytableExpectedRtp/);
  assert.match(runtime,/payoutStakeBasis: 'BASE_BET'/);
  assert.doesNotMatch(runtime,/return \{ idempotentReplay: false,[^\n]*effectiveRtp/);
});

test('React DOM type dependency is a published React 18 type version', () => {
  const web = JSON.parse(readFileSync('apps/web/package.json','utf8'));
  assert.equal(web.devDependencies['@types/react-dom'],'18.3.1');
});


test('platform UI and user-facing Worker messages contain no CJK text', () => {
  const app = readFileSync('apps/web/src/App.tsx','utf8');
  const workerText = readFileSync('worker/src/index.ts','utf8');
  const shared = readFileSync('packages/shared/src/index.ts','utf8');
  assert.doesNotMatch(app,/[\u4e00-\u9fff]/);
  assert.doesNotMatch(workerText,/[\u4e00-\u9fff]/);
  assert.doesNotMatch(shared,/[\u4e00-\u9fff]/);
});


test('player UI does not expose RTP and clearly labels frozen funds as pending on wallet/withdrawal views', () => {
  const app = readFileSync('apps/web/src/App.tsx','utf8');
  const userStart = app.indexOf("{page === 'home'");
  const adminStart = app.indexOf("{page === 'admin'");
  const playerUi = app.slice(userStart, adminStart);
  assert.doesNotMatch(playerUi,/RTP|theoretical_rtp|configured_rtp/i);
  const walletStart = app.indexOf("{page === 'wallet'");
  const withdrawalStart = app.indexOf("{page === 'withdraw'");
  const frozenValueReferences = [...app.matchAll(/profile\?\.frozen_balance/g)].map((m)=>m.index);
  assert.equal(frozenValueReferences.length,3);
  assert.ok(frozenValueReferences.some((index)=>index < walletStart)); // derived once from the authenticated profile
  assert.ok(walletStart > 0 && withdrawalStart > walletStart);
  assert.match(app,/chanad-wallet-pending/);
  assert.match(app,/ยังไม่สามารถถอนหรือใช้เดิมพันได้/);
  assert.doesNotMatch(app,/frozen_after|frozen_before/);
});


test('Super Bull client is Thai-only, has no inline script and no client-side outcome logic', () => {
  const html = readFileSync('apps/web/public/games/super-bull/index.html','utf8');
  const js = readFileSync('apps/web/public/games/super-bull/game.js','utf8');
  assert.doesNotMatch(html,/<script(?![^>]*\bsrc=)/);
  assert.doesNotMatch(js,/Math\.random\(\)\s*[<>]|settle\(|evalLine\(|exactRtp\(/);
  assert.doesNotMatch(html+js,/[\u4e00-\u9fff]/);
  assert.match(html,/DOWIN GAMING/);
  assert.match(html,/bwin999-game-sdk\.js/);
  assert.match(js,/new Audio\(/);
  assert.match(js,/GAME_HOST_REQUEST_TIMEOUT/);
});
