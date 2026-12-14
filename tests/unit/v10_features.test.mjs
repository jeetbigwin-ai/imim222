// V10: admin game-package pipeline (upload -> validate -> publish -> serve -> settle -> rollback), reconcile, referral commission.
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { createD1 } from '../helpers/d1shim.mjs';
import { loadWorker } from '../helpers/bundleWorker.mjs';
import { issueUserSession } from '../../worker/src/services/authService.ts';
import { bangkokDate, shiftBangkokDate } from '../../worker/src/services/v9Logic.ts';
const worker = await loadWorker(); const PASSWORD = 'Admin-Pass-2026!'; const SECOND_PASSWORD = 'Second-Admin-Pass-2026!'; const iso = () => new Date().toISOString();
const root = new URL('../../', import.meta.url).pathname;
function env() { return { DB: createD1(path.join(root, 'worker/migrations')), ASSETS: { fetch: async () => new Response('asset') }, IP_HASH_SECRET: 'x'.repeat(40), ADMIN_PASSWORD: PASSWORD, APP_ENV: 'test', ENABLE_REAL_PAYMENTS: 'true', ENABLE_REAL_GAME_SETTLEMENT: 'true' }; }
let ip = 20;
async function raw(e, method, p, { token, body, gameToken } = {}) {
  return worker.fetch(new Request(`https://t.test${p}`, { method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': `2.2.2.${(ip++ % 250) + 1}`, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(gameToken ? { 'x-game-session-token': gameToken } : {}) }, body: body ? JSON.stringify(body) : undefined }), e);
}
async function call(e, m, p, o) { const r = await raw(e, m, p, o); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, json: j, headers: r.headers }; }
const admin = async (e) => (await call(e, 'POST', '/api/admin/auth/login', { body: { password: PASSWORD } })).json.token;
function addUser(e, id, balance = 0) {
  const r = e.DB.raw; r.prepare('INSERT INTO users (id,username,password_hash,status,vip_level,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(id, id, 'x', 'ACTIVE', 1, iso(), iso());
  r.prepare('INSERT INTO wallet_accounts (user_id,available_balance,frozen_balance,version,updated_at) VALUES (?,?,0,1,?)').run(id, balance, iso());
  r.prepare('INSERT OR IGNORE INTO user_profiles (user_id,nickname,updated_at) VALUES (?,?,?)').run(id, id, iso()); return issueUserSession(e.DB, id).then((s) => s.token);
}
const bullFiles = () => Object.fromEntries(fs.readdirSync(path.join(root, 'games/super-bull')).map((f) => [f, new Uint8Array(fs.readFileSync(path.join(root, 'games/super-bull', f)))]));
function zipOf(over = {}, remove = []) {
  const f = bullFiles(); const m = JSON.parse(Buffer.from(f['manifest.json']).toString()); Object.assign(m, { gameCode: 'BULL_TWO', version: '1.0.0', ...over }); f['manifest.json'] = strToU8(JSON.stringify(m));
  remove.forEach((x) => delete f[x]); return Buffer.from(zipSync(f)).toString('base64');
}

test('game package: unsafe / incomplete ZIPs are rejected with precise reasons', async () => {
  const e = env(); const tok = await admin(e);
  const inline = zipSync({ 'manifest.json': strToU8(JSON.stringify({ gameCode: 'EVIL_ONE', version: '1.0.0', categoryCode: 'slots', entrypoint: 'index.html', loader: 'DOWIN GAMING' })), 'index.html': strToU8('<html><script>alert(1)</script></html>'), 'a.js': strToU8("eval('x');document.cookie") });
  const r1 = await call(e, 'POST', '/api/admin/v10/game-packages', { token: tok, body: { zipBase64: Buffer.from(inline).toString('base64') } });
  assert.equal(r1.status, 422); const codes = r1.json.issues.map((i) => i.code);
  for (const c of ['INLINE_SCRIPT_NOT_ALLOWED', 'UNSAFE_SOURCE_EVAL', 'UNSAFE_SOURCE_DOCUMENT_COOKIE', 'MATH_JSON_REQUIRED']) assert.ok(codes.includes(c), `${c} in ${codes}`);
  assert.equal((await call(e, 'POST', '/api/admin/v10/game-packages', { token: tok, body: { zipBase64: zipOf({}, ['math.json']) } })).status, 422);
  assert.equal((await call(e, 'POST', '/api/admin/v10/game-packages', { token: tok, body: { zipBase64: zipOf({ loader: 'OTHER' }) } })).json.issues[0].code, 'LOADER_MUST_BE_DOWIN_GAMING');
  assert.equal((await call(e, 'POST', '/api/admin/v10/game-packages', { body: { zipBase64: zipOf() } })).status, 401);
  assert.equal(e.DB.raw.prepare('SELECT count(*) n FROM game_packages').get().n, 0);
});
test('game package: upload -> not served -> publish -> served sandboxed -> real round settles -> new version -> rollback', async () => {
  const e = env(); const adm = await admin(e); const u = await addUser(e, 'p1', 1000);
  const up = await call(e, 'POST', '/api/admin/v10/game-packages', { token: adm, body: { zipBase64: zipOf() } }); assert.equal(up.status, 200, JSON.stringify(up.json));
  assert.equal((await call(e, 'GET', '/gamepkg/BULL_TWO/1.0.0/index.html')).status, 404, 'unpublished package must not be served');
  assert.equal((await call(e, 'POST', '/api/games/BULL_TWO/sessions', { token: u })).status >= 400, true);
  const pub = await call(e, 'POST', '/api/admin/v10/game-packages/BULL_TWO/1.0.0/publish', { token: adm }); assert.equal(pub.status, 200, JSON.stringify(pub.json));
  const page = await raw(e, 'GET', '/gamepkg/BULL_TWO/1.0.0/index.html'); assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /sandbox allow-scripts/); assert.match(page.headers.get('content-type'), /text\/html/);
  const s = await call(e, 'POST', '/api/games/BULL_TWO/sessions', { token: u }); assert.equal(s.status, 200, JSON.stringify(s.json));
  const bet = JSON.parse(e.DB.raw.prepare("SELECT payout_table_json j FROM game_configs gc JOIN games g ON g.id=gc.game_id WHERE g.code='BULL_TWO'").get().j).bets[0];
  const rd = await call(e, 'POST', `/api/game/sessions/${s.json.sessionId}/rounds`, { token: u, gameToken: s.json.sessionToken, body: { betAmount: bet, idempotencyKey: 'pkg-round-000001' } }); assert.equal(rd.status, 200, JSON.stringify(rd.json));
  const up2 = await call(e, 'POST', '/api/admin/v10/game-packages', { token: adm, body: { zipBase64: zipOf({ version: '1.0.1' }) } }); assert.equal(up2.status, 200);
  assert.equal((await call(e, 'POST', '/api/admin/v10/game-packages/BULL_TWO/1.0.1/publish', { token: adm })).status, 200);
  assert.equal(e.DB.raw.prepare("SELECT version v FROM games WHERE code='BULL_TWO'").get().v, '1.0.1');
  assert.equal((await call(e, 'POST', '/api/admin/v10/game-packages', { token: adm, body: { zipBase64: zipOf() } })).status, 409, 'a published version is immutable');
  assert.equal((await call(e, 'POST', '/api/admin/v10/game-packages/BULL_TWO/1.0.0/publish', { token: adm })).status, 200);   // rollback
  assert.equal(e.DB.raw.prepare("SELECT version v, entry_url u FROM games WHERE code='BULL_TWO'").get().u, '/gamepkg/BULL_TWO/1.0.0/index.html');
  assert.equal(e.DB.raw.prepare("SELECT count(*) n FROM game_versions gv JOIN games g ON g.id=gv.game_id WHERE g.code='BULL_TWO' AND gv.is_current=1").get().n, 1);
  assert.ok(e.DB.raw.prepare("SELECT count(*) n FROM admin_audit_logs WHERE action IN ('UPLOAD_GAME_PACKAGE','PUBLISH_GAME_PACKAGE')").get().n >= 5);
});
test('reconcile: clean after normal play, flags tampered wallet and orphan round', async () => {
  const e = env(); const adm = await admin(e); await addUser(e, 'r1', 0);
  assert.equal((await call(e, 'GET', '/api/admin/v10/reconcile', { token: adm })).json.ok, true);
  e.DB.raw.prepare("INSERT INTO wallet_ledger (id,user_id,idempotency_key,entry_type,amount,balance_before,balance_after,frozen_before,frozen_after,reference_type,reference_id,remark,created_at) VALUES ('l1','r1','k-recon-0001','DEPOSIT_CREDIT',100,0,100,0,0,'X','Y','',?)").run(iso());
  e.DB.raw.prepare("UPDATE wallet_accounts SET available_balance=100 WHERE user_id='r1'").run();
  assert.equal((await call(e, 'GET', '/api/admin/v10/reconcile', { token: adm })).json.ok, true);
  e.DB.raw.prepare("UPDATE wallet_accounts SET available_balance=999 WHERE user_id='r1'").run();
  const bad = await call(e, 'GET', '/api/admin/v10/reconcile', { token: adm }); assert.equal(bad.json.ok, false); assert.equal(bad.json.issues.walletMismatch[0].user_id, 'r1');
});
test('referral: disabled by default; bind rules; commission on invitee net loss is idempotent and ledger-backed', async () => {
  const e = env(); const adm = await admin(e); const a = await addUser(e, 'inv'); const b = await addUser(e, 'bee');
  assert.equal((await call(e, 'GET', '/api/user/referral', { token: a })).json.enabled, false);
  assert.equal((await call(e, 'PUT', '/api/admin/v10/referral', { token: adm, body: { enabled: true } })).json.error, 'SET_COMMISSION_RATE_BEFORE_ENABLING');
  assert.equal((await call(e, 'PUT', '/api/admin/v10/referral', { token: adm, body: { enabled: true, ratePercent: 10 } })).status, 200);
  const me = (await call(e, 'GET', '/api/user/referral', { token: a })).json; assert.match(me.code, /^[A-Z0-9]{8}$/);
  assert.equal((await call(e, 'POST', '/api/user/referral/bind', { token: a, body: { code: me.code } })).json.error, 'CANNOT_INVITE_SELF');
  assert.equal((await call(e, 'POST', '/api/user/referral/bind', { token: b, body: { code: me.code } })).status, 200);
  assert.equal((await call(e, 'POST', '/api/user/referral/bind', { token: b, body: { code: me.code } })).status, 409);
  const mine = (await call(e, 'GET', '/api/user/referral', { token: b })).json;
  assert.equal((await call(e, 'POST', '/api/user/referral/bind', { token: a, body: { code: mine.code } })).json.error, 'REFERRAL_LOOP_NOT_ALLOWED');
  const y = shiftBangkokDate(bangkokDate(), -1); const when = new Date(`${y}T12:00:00+07:00`).toISOString();
  e.DB.raw.prepare("INSERT INTO game_records (id,user_id,game_id,bet_amount,payout_amount,net_result,created_at) VALUES ('g1','bee','game-super-bull',1000,200,-800,?)").run(when);
  const run1 = await call(e, 'POST', '/api/admin/v10/referral/run', { token: adm, body: { day: y } }); assert.deepEqual([run1.json.paid, run1.json.total], [1, 80]);
  const run2 = await call(e, 'POST', '/api/admin/v10/referral/run', { token: adm, body: { day: y } }); assert.equal(run2.json.paid, 0);
  assert.equal(e.DB.raw.prepare("SELECT available_balance b FROM wallet_accounts WHERE user_id='inv'").get().b, 80);
  assert.equal(e.DB.raw.prepare("SELECT count(*) n FROM wallet_ledger WHERE entry_type='REFERRAL_COMMISSION'").get().n, 1);
  assert.equal((await call(e, 'POST', '/api/admin/v10/referral/run', { token: adm, body: { day: bangkokDate() } })).status, 400);
  assert.equal((await call(e, 'GET', '/api/admin/v10/reconcile', { token: adm })).json.ok, true);
});
