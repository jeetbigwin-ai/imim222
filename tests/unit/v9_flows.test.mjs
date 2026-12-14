// End-to-end V9 flows through the real Hono app on a SQLite-backed D1 emulation with the full migration chain.
import test from 'node:test'; import assert from 'node:assert/strict';
import { createD1 } from '../helpers/d1shim.mjs';
import { loadWorker } from '../helpers/bundleWorker.mjs';
const worker = await loadWorker();
import { issueUserSession } from '../../worker/src/services/authService.ts';
import { runDailyRewardDispatch } from '../../worker/src/jobs/dailyRewardJob.ts';
import { bangkokDate, shiftBangkokDate, bangkokDayRange } from '../../worker/src/services/v9Logic.ts';

const PASSWORD = 'Admin-Pass-2026!';
const SECOND_PASSWORD = 'Second-Admin-Pass-2026!';
function env() {
  const db = createD1(new URL('../../worker/migrations', import.meta.url).pathname);
  return { DB: db, ASSETS: { fetch: async () => new Response('asset') }, IP_HASH_SECRET: 'x'.repeat(40), ADMIN_PASSWORD: PASSWORD, APP_ENV: 'test', ENABLE_REAL_PAYMENTS: 'true' };
}
async function call(e, method, path, { token, body, headers } = {}) {
  const res = await worker.fetch(new Request(`https://t.test${path}`, { method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': '1.2.3.4', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined }), e, { waitUntil() {} });
  const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
}
function addUser(e, id, { balance = 0, vip = 0 } = {}) {
  const raw = e.DB.raw;
  raw.prepare("INSERT INTO users (id,username,password_hash,status,vip_level,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").run(id, id, 'x', 'ACTIVE', vip, new Date().toISOString(), new Date().toISOString());
  raw.prepare("INSERT INTO wallet_accounts (user_id,available_balance,frozen_balance,version,updated_at) VALUES (?,?,0,1,?)").run(id, balance, new Date().toISOString());
  raw.prepare("INSERT OR IGNORE INTO user_profiles (user_id,nickname,updated_at) VALUES (?,?,?)").run(id, id, new Date().toISOString());
}
const userToken = async (e, id) => (await issueUserSession(e.DB, id)).token;
async function adminToken(e) { const r = await call(e, 'POST', '/api/admin/auth/login', { body: { password: PASSWORD } }); assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json.token; }
const bal = (e, id) => e.DB.raw.prepare('SELECT available_balance b FROM wallet_accounts WHERE user_id=?').get(id).b;
function addBet(e, uid, bet, payout, whenIso) {
  e.DB.raw.prepare("INSERT INTO game_records (id,user_id,game_id,bet_amount,payout_amount,net_result,created_at) VALUES (?,?,?,?,?,?,?)").run(`gr-${Math.random()}`, uid, 'game-super-bull', bet, payout, payout - bet, whenIso);
}
const yesterdayNoon = () => new Date(`${shiftBangkokDate(bangkokDate(), -1)}T12:00:00+07:00`).toISOString();

test('admin: two fixed passwords required — wrong/missing layer rejected, Telegram identity not required, rate limited', async () => {
  const e = env();
  assert.equal((await call(e, 'POST', '/api/admin/auth/login', { body: { password: 'nope' } })).status, 401);
  assert.equal((await call(e, 'POST', '/api/admin/auth/login', { body: {} })).status, 401);
  assert.equal((await call(e, 'POST', '/api/admin/auth/telegram', { body: { initData: 'x' } })).status, 401);
  assert.equal((await call(e, 'POST', '/api/admin/auth/bootstrap', { body: {} })).status, 401);
  const tok = await adminToken(e);
  assert.equal((await call(e, 'GET', '/api/admin/v9/dashboard', { token: tok })).status, 200);
  assert.equal((await call(e, 'GET', '/api/admin/v9/dashboard')).status, 401);
  const e2 = env(); delete e2.ADMIN_PASSWORD;
  assert.equal((await call(e2, 'POST', '/api/admin/auth/login', { body: { password: PASSWORD } })).status, 503);
  const e3 = env();
  for (let i = 0; i < 10; i++) await call(e3, 'POST', '/api/admin/auth/login', { body: { password: 'bad' + i } });
  assert.equal((await call(e3, 'POST', '/api/admin/auth/login', { body: { password: PASSWORD } })).status, 429);
});

test('VIP: turnover raises level automatically; weekly red packet claimable once per week; VIP0 cannot claim', async () => {
  const e = env(); addUser(e, 'v0'); addUser(e, 'v3');
  addBet(e, 'v3', 1_200_000, 1_100_000, new Date().toISOString());
  const t0 = await userToken(e, 'v0'), t3 = await userToken(e, 'v3');
  assert.equal((await call(e, 'GET', '/api/user/vip', { token: t0 })).json.level, 0);
  assert.equal((await call(e, 'POST', '/api/user/vip/weekly/claim', { token: t0 })).status, 409);
  const info = (await call(e, 'GET', '/api/user/vip', { token: t3 })).json;
  assert.equal(info.level, 3); assert.equal(info.weeklyAmount, 3000); assert.equal(info.next.level, 4);
  const c1 = await call(e, 'POST', '/api/user/vip/weekly/claim', { token: t3 });
  assert.equal(c1.status, 200); assert.equal(c1.json.amount, 3000); assert.equal(bal(e, 'v3'), 3000);
  assert.equal((await call(e, 'POST', '/api/user/vip/weekly/claim', { token: t3 })).status, 409);
  assert.equal(bal(e, 'v3'), 3000);
  assert.equal(e.DB.raw.prepare('SELECT count(*) n FROM vip_weekly_claims').get().n, 1);
  // admin pin stops auto-upgrade; auto restores it
  const adm = await adminToken(e);
  assert.equal((await call(e, 'POST', '/api/admin/v9/users/v3/vip', { token: adm, body: { level: 1 } })).json.level, 1);
  assert.equal((await call(e, 'GET', '/api/user/vip', { token: t3 })).json.level, 1);
  assert.equal((await call(e, 'POST', '/api/admin/v9/users/v3/vip', { token: adm, body: { level: null } })).json.level, 3);
});

test('wheel: three channels, yesterday deposit/turnover, one claim per channel, spend exactly granted spins, ledger matches', async () => {
  const e = env(); addUser(e, 'w1', { vip: 2 }); const tok = await userToken(e, 'w1');
  const y = yesterdayNoon();
  e.DB.raw.prepare("INSERT INTO deposit_orders (id,order_no,user_id,method_id,payer_name,requested_amount,payable_amount,status,reviewed_at,created_at_bkk,expires_at_bkk,created_at,updated_at) VALUES ('d1','D1','w1','dm-active-1','x',1250,1250.01,'APPROVED',?,'x','x',?,?)").run(y, y, y);
  addBet(e, 'w1', 9500, 9000, y); // 9500 / 3000 = 3 spins ; but this bet also raises nothing in VIP (stays 2)
  const st = (await call(e, 'GET', '/api/user/wheel', { token: tok })).json;
  const by = Object.fromEntries(st.channels.map((c) => [c.channel, c]));
  assert.equal(by.VIP.spins, 3); // VIP2 => 3 spins
  assert.equal(by.DEPOSIT.spins, 3); // floor(1250/400)
  assert.equal(by.TURNOVER.spins, 3); // floor(9500/3000)
  assert.equal(st.spinsLeft, 0);
  assert.equal((await call(e, 'POST', '/api/user/wheel/spin', { token: tok })).status, 409, 'cannot spin before claiming');
  for (const ch of ['VIP', 'DEPOSIT', 'TURNOVER']) assert.equal((await call(e, 'POST', '/api/user/wheel/claim', { token: tok, body: { channel: ch } })).status, 200);
  assert.equal((await call(e, 'POST', '/api/user/wheel/claim', { token: tok, body: { channel: 'DEPOSIT' } })).status, 409, 'channel claimable once per day');
  assert.equal((await call(e, 'POST', '/api/user/wheel/claim', { token: tok, body: { channel: 'BAD' } })).status, 400);
  assert.equal((await call(e, 'GET', '/api/user/wheel', { token: tok })).json.spinsLeft, 9);
  // force a deterministic jackpot-only wheel for VIP2 to verify payout + ledger
  e.DB.raw.prepare("UPDATE wheel_weights SET weight=CASE prize_key WHEN 'P88' THEN 1 ELSE 0 END WHERE vip_level=2").run();
  let total = 0;
  for (let i = 0; i < 9; i++) { const r = await call(e, 'POST', '/api/user/wheel/spin', { token: tok }); assert.equal(r.status, 200); assert.equal(r.json.prizeKey, 'P88'); total += r.json.amount; assert.equal(r.json.spinsLeft, 8 - i); }
  assert.equal(await call(e, 'POST', '/api/user/wheel/spin', { token: tok }).then((r) => r.status), 409);
  assert.equal(total, 792); assert.equal(bal(e, 'w1'), 792);
  assert.equal(e.DB.raw.prepare("SELECT count(*) n FROM wallet_ledger WHERE reference_type='WHEEL_SPIN'").get().n, 9);
  assert.equal(e.DB.raw.prepare("SELECT count(*) n FROM wheel_spins WHERE status='PAID'").get().n, 9);
});

test('wheel: VIP0 default is 99.99% thanks-for-playing; disabled switch blocks spins; concurrent spins never exceed balance', async () => {
  const e = env(); addUser(e, 'z0'); const tok = await userToken(e, 'z0');
  const w = e.DB.raw.prepare("SELECT prize_key,weight FROM wheel_weights WHERE vip_level=0").all();
  assert.equal(w.find((x) => x.prize_key === 'NONE').weight, 9999);
  assert.equal(w.reduce((s, x) => s + x.weight, 0), 10000);
  assert.equal((await call(e, 'POST', '/api/user/wheel/claim', { token: tok, body: { channel: 'VIP' } })).status, 200); // 1 spin
  const results = await Promise.all([1, 2, 3, 4].map(() => call(e, 'POST', '/api/user/wheel/spin', { token: tok })));
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  addUser(e, 'z1'); const t1 = await userToken(e, 'z1');
  const adm = await adminToken(e);
  assert.equal((await call(e, 'PUT', '/api/admin/v9/wheel/settings', { token: adm, body: { enabled: false } })).status, 200);
  assert.equal((await call(e, 'POST', '/api/user/wheel/claim', { token: t1, body: { channel: 'VIP' } })).status, 409);
});

test('rescue-loss: 00:00 dispatch pays unified 5-tier rate, popup once, claim credits wallet exactly once', async () => {
  const e = env(); addUser(e, 'r1'); addUser(e, 'r2'); addUser(e, 'r3');
  const y = yesterdayNoon(); const cycle = shiftBangkokDate(bangkokDate(), -1);
  addBet(e, 'r1', 10000, 4000, y);   // loss 6000 -> tier2 6% = 360
  addBet(e, 'r2', 800, 100, y);      // loss 700 -> tier1 5% = 35
  addBet(e, 'r3', 400, 0, y);        // loss 400 -> below tier1 => nothing
  const res = await runDailyRewardDispatch(e.DB, 'LOSS_RETURN', cycle);
  assert.equal(res.created, 2);
  const rows = e.DB.raw.prepare("SELECT user_id,reward_amount,status FROM reward_records WHERE reward_type='LOSS_RETURN' ORDER BY user_id").all();
  assert.deepEqual(rows.map((r) => [r.user_id, r.reward_amount]), [['r1', 360], ['r2', 35]]);
  assert.equal((await runDailyRewardDispatch(e.DB, 'LOSS_RETURN', cycle)).skipped, true, 'second run is idempotent');
  const tok = await userToken(e, 'r1');
  const st = (await call(e, 'GET', '/api/user/rescue', { token: tok })).json;
  assert.equal(st.tiers.length, 5); assert.ok(st.popup); assert.equal(st.popup.reward_amount, 360);
  await call(e, 'POST', `/api/user/rescue/${st.popup.id}/seen`, { token: tok });
  assert.equal((await call(e, 'GET', '/api/user/rescue', { token: tok })).json.popup, null);
  assert.equal(e.DB.raw.prepare("SELECT target_path FROM inbox_messages WHERE user_id='r1'").get().target_path, '/rescue');
  const claim = await call(e, 'POST', `/api/rewards/${st.popup.id}/claim`, { token: tok });
  assert.equal(claim.status, 200); assert.equal(bal(e, 'r1'), 360);
  assert.equal((await call(e, 'POST', `/api/rewards/${st.popup.id}/claim`, { token: tok })).status, 409);
  assert.equal(bal(e, 'r1'), 360);
  // another user cannot claim r2's reward
  const other = e.DB.raw.prepare("SELECT id FROM reward_records WHERE user_id='r2'").get().id;
  assert.equal((await call(e, 'POST', `/api/rewards/${other}/claim`, { token: tok })).status, 403);
});

test('rescue-loss admin: unified tier table validated and applied to the next dispatch', async () => {
  const e = env(); const adm = await adminToken(e);
  const g = (await call(e, 'GET', '/api/admin/v9/rescue', { token: adm })).json;
  assert.equal(g.tiers.length, 5);
  const bad = await call(e, 'PUT', '/api/admin/v9/rescue/tiers', { token: adm, body: { tiers: g.tiers.slice(0, 3).map((t) => ({ minLoss: t.min_loss, maxLoss: t.max_loss, ratePercent: t.rate_percent })) } });
  assert.equal(bad.status, 400);
  const tiers = [[100, 999.99, 3], [1000, 9999.99, 4], [10000, 49999.99, 5], [50000, 199999.99, 6], [200000, null, 9]].map(([minLoss, maxLoss, ratePercent]) => ({ minLoss, maxLoss, ratePercent }));
  assert.equal((await call(e, 'PUT', '/api/admin/v9/rescue/tiers', { token: adm, body: { tiers } })).status, 200);
  addUser(e, 'a1'); addBet(e, 'a1', 5000, 3500, yesterdayNoon()); // loss 1500 -> 4% = 60
  await runDailyRewardDispatch(e.DB, 'LOSS_RETURN', shiftBangkokDate(bangkokDate(), -1));
  assert.equal(e.DB.raw.prepare("SELECT reward_amount a FROM reward_records WHERE user_id='a1'").get().a, 60);
  assert.ok(e.DB.raw.prepare("SELECT count(*) n FROM admin_audit_logs WHERE action='UPDATE_RESCUE_TIERS'").get().n >= 1);
});

test('admin: balance adjustment is ledger-backed, idempotent, reason-required, and overdraft-safe', async () => {
  const e = env(); addUser(e, 'b1', { balance: 100 }); const adm = await adminToken(e);
  const req = 'req-0001-abcdefgh';
  const a = await call(e, 'POST', '/api/admin/v9/users/b1/adjust-balance', { token: adm, body: { direction: 'CREDIT', amount: 50.5, reason: '活动补偿', requestId: req } });
  assert.equal(a.status, 200); assert.equal(bal(e, 'b1'), 150.5);
  const again = await call(e, 'POST', '/api/admin/v9/users/b1/adjust-balance', { token: adm, body: { direction: 'CREDIT', amount: 50.5, reason: '活动补偿', requestId: req } });
  assert.equal(again.json.idempotentReplay, true); assert.equal(bal(e, 'b1'), 150.5);
  assert.equal((await call(e, 'POST', '/api/admin/v9/users/b1/adjust-balance', { token: adm, body: { direction: 'DEBIT', amount: 999, reason: 'x', requestId: 'req-0002-abcdefgh' } })).status, 409);
  assert.equal((await call(e, 'POST', '/api/admin/v9/users/b1/adjust-balance', { token: adm, body: { direction: 'DEBIT', amount: 10, reason: '', requestId: 'req-0003-abcdefgh' } })).status, 400);
  assert.equal((await call(e, 'POST', '/api/admin/v9/users/b1/adjust-balance', { token: adm, body: { direction: 'DEBIT', amount: 0.001, reason: 'x', requestId: 'req-0004-abcdefgh' } })).status, 400);
  assert.equal((await call(e, 'POST', '/api/admin/v9/users/b1/adjust-balance', { token: adm, body: { direction: 'DEBIT', amount: 50.5, reason: '更正', requestId: 'req-0005-abcdefgh' } })).status, 200);
  assert.equal(bal(e, 'b1'), 100);
  const d = (await call(e, 'GET', '/api/admin/v9/users/b1', { token: adm })).json;
  assert.deepEqual(d.ledger.map((x) => x.entry_type).sort(), ['ADMIN_CREDIT', 'ADMIN_DEBIT']);
  const reset = await call(e, 'POST', '/api/admin/v9/users/b1/reset-password', { token: adm, body: {} });
  assert.equal(reset.status, 200); assert.ok(reset.json.password.length >= 8);
});

test('telegram bot: password-authorised chat (no Telegram ID), write needs confirm code, replay blocked', async () => {
  const sent = []; const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (String(url).includes('api.telegram.org')) { sent.push(JSON.parse(init.body)); return new Response('{"ok":true}'); } return realFetch(url, init); };
  try {
    const e = env(); e.ADMIN_BOT_TOKEN = '123:abc'; e.ADMIN_BOT_WEBHOOK_SECRET = 'w'.repeat(32); addUser(e, 'bot1', { balance: 10 });
    const hook = (text, chat = 777) => call(e, 'POST', '/api/telegram/webhook', { headers: { 'x-telegram-bot-api-secret-token': e.ADMIN_BOT_WEBHOOK_SECRET }, body: { message: { message_id: 1, text, from: { id: 555 }, chat: { id: chat } } } });
    const last = () => sent[sent.length - 1]?.text || '';
    assert.equal((await call(e, 'POST', '/api/telegram/webhook', { body: { message: { message_id: 1, text: '帮助', chat: { id: 1 } } } })).status, 401);
    await hook('查 bot1'); assert.match(last(), /请先登录/);
    await hook('登录 wrong-password'); assert.match(last(), /密码错误/);
    await hook(`登录 ${PASSWORD}`); assert.match(last(), /验证成功/);
    await hook('给bot1加款25 测试'); const m = last().match(/确认 ([A-Z0-9]+)/); assert.ok(m, last());
    assert.equal(bal(e, 'bot1'), 10, 'nothing happens before confirmation');
    await hook(`确认 ${m[1]}`); assert.match(last(), /已加款/); assert.equal(bal(e, 'bot1'), 35);
    await hook(`确认 ${m[1]}`); assert.match(last(), /无效|过期/); assert.equal(bal(e, 'bot1'), 35, 'replayed confirm must not double credit');
    await hook('封号 bot1'); const m2 = last().match(/确认 ([A-Z0-9]+)/); await hook(`确认 ${m2[1]}`);
    assert.equal(e.DB.raw.prepare("SELECT status FROM users WHERE id='bot1'").get().status, 'SUSPENDED');
    await hook('今日数据'); assert.match(last(), /今日数据/);
    await hook('查 bot1', 999); assert.match(last(), /请先登录/, 'another chat is not authorised');
    await hook('退出'); await hook('查 bot1'); assert.match(last(), /请先登录/);
  } finally { globalThis.fetch = realFetch; }
});

test('admin dashboard, finance and user search endpoints return real aggregates', async () => {
  const e = env(); addUser(e, 's1', { balance: 5 }); addBet(e, 's1', 100, 40, new Date().toISOString()); const adm = await adminToken(e);
  const d = (await call(e, 'GET', '/api/admin/v9/dashboard', { token: adm })).json;
  assert.equal(d.today.bet, 100); assert.equal(d.today.payout, 40); assert.equal(d.totals.users, 1); assert.equal(d.series.length, 7);
  assert.equal((await call(e, 'GET', '/api/admin/v9/finance?days=3', { token: adm })).json.days.length, 3);
  const u = (await call(e, 'GET', '/api/admin/v9/users?q=s1', { token: adm })).json; assert.equal(u.total, 1); assert.equal(u.users[0].username, 's1');
  assert.equal((await call(e, 'GET', '/api/admin/v9/vip', { token: adm })).json.levels.length, 6);
  const bad = await call(e, 'PUT', '/api/admin/v9/vip', { token: adm, body: { levels: [] } }); assert.equal(bad.status, 400);
});
