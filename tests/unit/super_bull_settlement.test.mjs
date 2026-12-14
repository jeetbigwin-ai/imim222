import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import crypto from 'node:crypto';
import { createD1 } from '../helpers/d1shim.mjs';
import { createGameSession, placeGameRound, getGameSessionBalance, getGameSessionHistory } from '../../worker/src/services/gameRuntimeService.ts';
import { exactRtp, validateMath, evalLine } from '../../packages/dowin-engine/src/engine.js';
const math = JSON.parse(fs.readFileSync(new URL('../../games/super-bull/math.json', import.meta.url)));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
async function fresh(balance = 100000) {
  const db = createD1(new URL('../../worker/migrations', import.meta.url).pathname);
  const cols = db.raw.prepare('PRAGMA table_info(users)').all().filter((c) => c.notnull && c.dflt_value == null && c.name !== 'id').map((c) => c.name);
  const vals = { id: 'u1', status: 'ACTIVE' }; for (const c of cols) vals[c] ??= `x-${c}`;
  db.raw.prepare(`INSERT INTO users (${Object.keys(vals).join(',')}) VALUES (${Object.keys(vals).map(() => '?').join(',')})`).run(...Object.values(vals));
  const wc = db.raw.prepare('PRAGMA table_info(wallet_accounts)').all().filter((c) => c.notnull && c.dflt_value == null).map((c) => c.name);
  const w = { user_id: 'u1', available_balance: balance, frozen_balance: 0, version: 1, updated_at: new Date().toISOString() }; for (const c of wc) w[c] ??= 'x';
  db.raw.prepare(`INSERT INTO wallet_accounts (${Object.keys(w).join(',')}) VALUES (${Object.keys(w).map(() => '?').join(',')})`).run(...Object.values(w));
  const s = await createGameSession(db, 'u1', 'SUPER_BULL');
  return { db, s };
}
const bal = (db) => db.raw.prepare('SELECT available_balance b FROM wallet_accounts WHERE user_id=?').get('u1').b;
test('migration math == games/super-bull/math.json, validates, RTP exact', async () => {
  const { db } = await fresh();
  const stored = JSON.parse(db.raw.prepare("SELECT payout_table_json j FROM game_configs WHERE game_id='game-super-bull'").get().j);
  assert.deepEqual(stored, math); assert.deepEqual(validateMath(stored), []);
  assert.equal(Math.round(exactRtp(stored) * 100000) / 1000, 94.825);
  assert.equal(db.raw.prepare("SELECT count(*) n FROM games WHERE is_visible=1").get().n, 24);
});
test('1,000 bets: wallet == start - bets + payouts, ledger and records agree, no RTP leak', async () => {
  const { db, s } = await fresh(); let bets = 0, pay = 0;
  for (let i = 0; i < 1000; i++) {
    const bet = math.bets[i % math.bets.length] > 100 ? 10 : math.bets[i % math.bets.length];
    const r = await placeGameRound(db, s.sessionId, s.sessionToken, bet, `k${String(i).padStart(12, "0")}`);
    assert.equal(r.status, 'SETTLED'); assert.equal(r.betAmount, bet); bets += bet; pay += r.payoutAmount;
    assert.equal(r.payoutAmount, Math.round(bet * r.outcome.multiplier * 100) / 100);
    assert.equal(r.outcome.result.window.length, 3); assert.ok(r.outcome.result.window.every((col) => col.length === 1), 'window must be 3x1');
    assert.equal(evalLine(math, r.outcome.result.line).mult, r.outcome.multiplier, 'multiplier must follow reel centre line');
    assert.ok(!JSON.stringify(r).toLowerCase().includes('rtp'));
  }
  assert.ok(Math.abs(bal(db) - (100000 - bets + pay)) < 0.01);
  const L = db.raw.prepare("SELECT entry_type t, round(sum(amount),2) a, count(*) n FROM wallet_ledger GROUP BY entry_type").all();
  const g = Object.fromEntries(L.map((x) => [x.t, x]));
  assert.equal(g.GAME_BET.n, 1000); assert.ok(Math.abs(g.GAME_BET.a - bets) < 0.01); assert.ok(Math.abs((g.GAME_PAYOUT?.a ?? 0) - pay) < 0.01);
  assert.equal(db.raw.prepare("SELECT count(*) n FROM game_records").get().n, 1000);
  assert.equal(db.raw.prepare("SELECT count(*) n FROM game_rounds WHERE status<>'SETTLED'").get().n, 0);
  assert.equal((await getGameSessionHistory(db, s.sessionId, s.sessionToken, 5)).rounds.length, 5);
});
test('idempotent replay never double-charges or re-rolls', async () => {
  const { db, s } = await fresh(); const key = 'idem-key-000001';
  const a = await placeGameRound(db, s.sessionId, s.sessionToken, 10, key); const after = bal(db);
  const b = await placeGameRound(db, s.sessionId, s.sessionToken, 10, key);
  assert.equal(b.idempotentReplay, true); assert.equal(b.roundId, a.roundId); assert.deepEqual(b.outcome, a.outcome); assert.equal(bal(db), after);
});
test('rejects bets outside the 13 configured levels, boost, bad keys and insufficient funds', async () => {
  const { db, s } = await fresh(50);
  for (const bad of [3, 0.5, 7, 3000, -1, NaN]) await assert.rejects(placeGameRound(db, s.sessionId, s.sessionToken, bad, 'bad-bet-key-001'));
  await assert.rejects(placeGameRound(db, s.sessionId, s.sessionToken, 10, 'bad-bet-key-002', true), /GAME_BOOST_NOT_AVAILABLE/);
  await assert.rejects(placeGameRound(db, s.sessionId, s.sessionToken, 10, 'short'), /INVALID_IDEMPOTENCY_KEY/);
  await assert.rejects(placeGameRound(db, s.sessionId, s.sessionToken, 100, 'bad-bet-key-003'), /INSUFFICIENT_BALANCE/);
  await assert.rejects(placeGameRound(db, s.sessionId, 'wrong-token', 10, 'bad-bet-key-004'), /GAME_SESSION_EXPIRED/);
  assert.equal(bal(db), 50); assert.equal(db.raw.prepare('SELECT count(*) n FROM game_rounds').get().n, 0);
});
test('concurrent spins on one wallet stay consistent (no overdraft, no lost update)', async () => {
  const { db, s } = await fresh(100);
  const res = await Promise.allSettled(Array.from({ length: 30 }, (_, i) => placeGameRound(db, s.sessionId, s.sessionToken, 10, `conc-${String(i).padStart(8, '0')}`)));
  const ok = res.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  const bets = ok.reduce((a, r) => a + r.betAmount, 0), pay = ok.reduce((a, r) => a + r.payoutAmount, 0);
  assert.ok(bal(db) >= 0); assert.ok(Math.abs(bal(db) - (100 - bets + pay)) < 0.01);
  assert.equal(db.raw.prepare("SELECT count(*) n FROM game_rounds WHERE status='SETTLED'").get().n, ok.length);
});
test('suspended user cannot play; balance endpoint works', async () => {
  const { db, s } = await fresh();
  assert.equal((await getGameSessionBalance(db, s.sessionId, s.sessionToken)).availableBalance, 100000);
  db.raw.prepare("UPDATE users SET status='SUSPENDED' WHERE id='u1'").run();
  await assert.rejects(placeGameRound(db, s.sessionId, s.sessionToken, 10, 'suspended-key-1'), /USER_NOT_ACTIVE/);
});
