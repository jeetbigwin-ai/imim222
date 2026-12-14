// V10 P0: full money lifecycle through the real HTTP routes with REAL settlement flags ON.
import test from 'node:test'; import assert from 'node:assert/strict';
import { createD1 } from '../helpers/d1shim.mjs';
import { loadWorker } from '../helpers/bundleWorker.mjs';
import { issueUserSession, hashSecretForStorage } from '../../worker/src/services/authService.ts';
const worker = await loadWorker();
const PASSWORD = 'Admin-Pass-2026!'; const SECOND_PASSWORD = 'Second-Admin-Pass-2026!';
const iso = () => new Date().toISOString();
function env() {
  const db = createD1(new URL('../../worker/migrations', import.meta.url).pathname);
  return { DB: db, ASSETS: { fetch: async () => new Response('asset') }, IP_HASH_SECRET: 'x'.repeat(40), ADMIN_PASSWORD: PASSWORD, APP_ENV: 'test', ENABLE_REAL_PAYMENTS: 'true', ENABLE_REAL_GAME_SETTLEMENT: 'true' };
}
let ip = 10;
async function call(e, method, path, { token, body, gameToken } = {}) {
  const res = await worker.fetch(new Request(`https://t.test${path}`, { method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': `1.2.3.${(ip++ % 250) + 1}`, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(gameToken ? { 'x-game-session-token': gameToken } : {}) }, body: body ? JSON.stringify(body) : undefined }), e);
  const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = text; } return { status: res.status, json };
}
async function addUser(e, id) {
  const r = e.DB.raw;
  r.prepare('INSERT INTO users (id,username,password_hash,status,vip_level,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(id, id, 'x', 'ACTIVE', 1, iso(), iso());
  r.prepare('INSERT INTO wallet_accounts (user_id,available_balance,frozen_balance,version,updated_at) VALUES (?,0,0,1,?)').run(id, iso());
  r.prepare('INSERT OR IGNORE INTO user_profiles (user_id,nickname,bound_name,updated_at) VALUES (?,?,?,?)').run(id, id, 'Somchai Test', iso());
  r.prepare('INSERT OR REPLACE INTO user_security (user_id,trade_password_hash,updated_at) VALUES (?,?,?)').run(id, await hashSecretForStorage('123456'), iso());
  r.prepare('INSERT INTO user_payment_accounts (id,user_id,account_holder_name,bank_or_wallet_name,account_number,is_default,created_at) VALUES (?,?,?,?,?,1,?)').run('acc-' + id, id, 'Somchai Test', 'KBank', '1234567890', iso());
  try { r.prepare("UPDATE user_payment_accounts SET available_for_withdraw_at=NULL WHERE id=?").run('acc-' + id); } catch { /* column may not exist */ }
  return (await issueUserSession(e.DB, id)).token;
}
async function admin(e) { const r = await call(e, 'POST', '/api/admin/auth/login', { body: { password: PASSWORD } }); assert.equal(r.status, 200); return r.json.token; }
const W = (e, id) => e.DB.raw.prepare('SELECT available_balance a, frozen_balance f FROM wallet_accounts WHERE user_id=?').get(id);
/** Core accounting invariant: wallet == sum of signed ledger entries, for every user. */
/** Per-user ledger chain: each entry starts where the previous one ended; the last entry equals the live wallet; sum of deltas == wallet. */
function ledgerNet(e, id) {
  const rows = e.DB.raw.prepare('SELECT balance_before bb, balance_after ba, frozen_before fb, frozen_after fa, entry_type t, amount a FROM wallet_ledger WHERE user_id=? ORDER BY rowid').all(id);
  let prev = 0, net = 0;
  for (const r of rows) {
    assert.ok(Math.abs(r.bb + r.fb - prev) < 0.005, `ledger chain broken before ${r.t}: ${r.bb + r.fb} vs ${prev}`);
    assert.ok(r.ba >= -1e-9 && r.fa >= -1e-9, 'negative balance in ledger');
    prev = r.ba + r.fa; net += r.ba + r.fa - r.bb - r.fb;
  }
  const w = W(e, id); assert.ok(Math.abs(prev - (w.a + w.f)) < 0.005 || rows.length === 0, `last ledger total ${prev} != wallet ${w.a + w.f}`);
  return Math.round(net * 100) / 100;
}
async function deposit(e, tok, adm, amount) {
  e.DB.raw.prepare("INSERT OR IGNORE INTO deposit_methods (id,title,channel_type,account_name,account_no,payment_instructions,is_active,updated_at) VALUES ('m1','PromptPay','PROMPTPAY','Co','0000000000','pay',1,?)").run(iso());
  const o = await call(e, 'POST', '/api/deposits/orders', { token: tok, body: { payerName: 'Somchai Test', amount } }); assert.equal(o.status, 200, JSON.stringify(o.json));
  const p = await call(e, 'POST', `/api/deposits/orders/${o.json.order.orderNo}/proof`, { token: tok, body: { confirmPhrase: 'ฉันยืนยันว่าโอนเงินสำเร็จแล้ว', txHashOrRef: 'REF' + Math.random(), proofImageUrl: '/assets/x.png' } }); assert.equal(p.status, 200, JSON.stringify(p.json));
  return o.json.order.orderNo;
}

test('deposit: limits enforced, approval credits exactly once, double/parallel approval is idempotent', async () => {
  const e = env(); const tok = await addUser(e, 'u1'); const adm = await admin(e);
  assert.equal((await call(e, 'POST', '/api/deposits/orders', { token: tok, body: { payerName: 'Somchai Test', amount: 50 } })).json.error, 'DEPOSIT_BELOW_MINIMUM');
  const no = await deposit(e, tok, adm, 1000);
  const res = await Promise.all([1, 2, 3, 4].map(() => call(e, 'POST', `/api/admin/deposits/${no}/review`, { token: adm, body: { decision: 'APPROVE' } })));
  assert.equal(res.filter((r) => r.status === 200).length, 1, JSON.stringify(res.map((r) => r.status)));
  assert.equal(W(e, 'u1').a, 1000);
  assert.equal((await call(e, 'POST', `/api/admin/deposits/${no}/review`, { token: adm, body: { decision: 'REJECT' } })).status, 409);
  assert.equal(W(e, 'u1').a, 1000); assert.equal(ledgerNet(e, 'u1'), 1000);
  assert.ok(e.DB.raw.prepare("SELECT count(*) n FROM admin_audit_logs WHERE action='APPROVE_DEPOSIT'").get().n >= 1, 'admin deposit approval must be audited');
});

test('full lifecycle with real game settlement: deposit -> play via HTTP -> withdraw -> admin pays; ledger reconciles to the cent', async () => {
  const e = env(); const tok = await addUser(e, 'u2'); const adm = await admin(e);
  await call(e, 'POST', `/api/admin/deposits/${await deposit(e, tok, adm, 2000)}/review`, { token: adm, body: { decision: 'APPROVE' } });
  e.DB.raw.prepare("UPDATE games SET release_status='PUBLISHED',is_enabled=1,is_active=1,is_visible=1,is_listed=1,is_maintenance=0 WHERE code='SUPER_BULL'").run();
  const s = await call(e, 'POST', '/api/games/SUPER_BULL/sessions', { token: tok }); assert.equal(s.status, 200, JSON.stringify(s.json));
  const { sessionId, sessionToken } = s.json; let bets = 0, pay = 0;
  for (let i = 0; i < 60; i++) {
    const r = await call(e, 'POST', `/api/game/sessions/${sessionId}/rounds`, { token: tok, gameToken: sessionToken, body: { betAmount: 10, idempotencyKey: `life-${String(i).padStart(10, '0')}` } });
    assert.equal(r.status, 200, JSON.stringify(r.json)); bets += r.json.betAmount; pay += r.json.payoutAmount;
  }
  const expected = Math.round((2000 - bets + pay) * 100) / 100;
  assert.equal(W(e, 'u2').a, expected); assert.equal(ledgerNet(e, 'u2'), expected);
  // turnover rule: wagered 600 < deposited 2000 -> withdrawal blocked until turnover is met
  const blocked = await call(e, 'POST', '/api/withdrawals/orders', { token: tok, body: { paymentAccountId: 'acc-u2', amount: 100, tradePassword: '123456' } });
  assert.equal(blocked.json.error, 'WITHDRAWAL_TURNOVER_NOT_MET');
  e.DB.raw.prepare("INSERT OR REPLACE INTO risk_settings (setting_key,setting_value,updated_at,updated_by) VALUES ('withdraw_turnover_multiplier','0',?,'t')").run(iso());
  assert.equal((await call(e, 'POST', '/api/withdrawals/orders', { token: tok, body: { paymentAccountId: 'acc-u2', amount: 50, tradePassword: '123456' } })).json.error, 'WITHDRAWAL_BELOW_MINIMUM');
  assert.equal((await call(e, 'POST', '/api/withdrawals/orders', { token: tok, body: { paymentAccountId: 'acc-u2', amount: 100, tradePassword: 'wrong1' } })).status, 401);
  const w1 = await call(e, 'POST', '/api/withdrawals/orders', { token: tok, body: { paymentAccountId: 'acc-u2', amount: 100, tradePassword: '123456' } }); assert.equal(w1.status, 200, JSON.stringify(w1.json));
  assert.equal(W(e, 'u2').f, 100);
  // one pending withdrawal at a time
  assert.equal((await call(e, 'POST', '/api/withdrawals/orders', { token: tok, body: { paymentAccountId: 'acc-u2', amount: 100, tradePassword: '123456' } })).json.error, 'WITHDRAWAL_ALREADY_PENDING');
  const approve = await Promise.all([1, 2, 3].map(() => call(e, 'POST', `/api/admin/withdrawals/${w1.json.orderNo}/review`, { token: adm, body: { decision: 'APPROVE' } })));
  assert.equal(approve.filter((r) => r.status === 200).length, 1);
  assert.equal(W(e, 'u2').f, 0); assert.equal(W(e, 'u2').a, Math.round((expected - 100) * 100) / 100);
  // after confirmation the user may withdraw again; reject refunds
  const w2 = await call(e, 'POST', '/api/withdrawals/orders', { token: tok, body: { paymentAccountId: 'acc-u2', amount: 100, tradePassword: '123456' } }); assert.equal(w2.status, 200);
  assert.equal((await call(e, 'POST', `/api/admin/withdrawals/${w2.json.orderNo}/review`, { token: adm, body: { decision: 'REJECT', reason: 'test' } })).status, 200);
  assert.equal(W(e, 'u2').f, 0); assert.equal(W(e, 'u2').a, Math.round((expected - 100) * 100) / 100);
  assert.equal(ledgerNet(e, 'u2'), Math.round((expected - 100) * 100) / 100); /* frozen+available total after one paid withdrawal */
  assert.ok(e.DB.raw.prepare("SELECT count(*) n FROM admin_audit_logs WHERE action='APPROVE_WITHDRAWAL'").get().n === 1);
  assert.equal(e.DB.raw.prepare("SELECT count(*) n FROM game_rounds WHERE status<>'SETTLED'").get().n, 0);
  assert.equal(e.DB.raw.prepare('SELECT count(*) n FROM game_records').get().n, 60);
});

test('concurrent withdrawals: only one order, balance frozen once; game kill switch returns 503 when disabled', async () => {
  const e = env(); const tok = await addUser(e, 'u3'); const adm = await admin(e);
  e.DB.raw.prepare("INSERT OR REPLACE INTO risk_settings (setting_key,setting_value,updated_at,updated_by) VALUES ('withdraw_turnover_multiplier','0',?,'t')").run(iso());
  await call(e, 'POST', `/api/admin/deposits/${await deposit(e, tok, adm, 1000)}/review`, { token: adm, body: { decision: 'APPROVE' } });
  const rs = await Promise.all(Array.from({ length: 8 }, () => call(e, 'POST', '/api/withdrawals/orders', { token: tok, body: { paymentAccountId: 'acc-u3', amount: 600, tradePassword: '123456' } })));
  assert.equal(rs.filter((r) => r.status === 200).length, 1, JSON.stringify(rs.map((r) => r.json.error || 'ok')));
  assert.equal(W(e, 'u3').f, 600); assert.equal(W(e, 'u3').a, 400);
  const off = { ...e, ENABLE_REAL_GAME_SETTLEMENT: 'false' };
  const s = await call(off, 'POST', '/api/games/SUPER_BULL/sessions', { token: tok }); assert.equal(s.status, 503);
});
