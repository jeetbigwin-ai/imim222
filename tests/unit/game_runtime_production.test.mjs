import test from 'node:test';
import assert from 'node:assert/strict';
import { placeGameRound } from '../../worker/src/services/gameRuntimeService.ts';

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  async first() {
    this.db.queries.push({ sql: this.sql, values: this.values });
    if (this.sql.includes('FROM game_sessions s')) return this.db.session;
    if (this.sql.includes('FROM game_rounds WHERE idempotency_key')) return this.db.replay;
    if (this.sql.includes('FROM wallet_accounts WHERE user_id')) return this.db.wallet;
    return null;
  }
  async run() { return { meta: { changes: 1 } }; }
}
class FakeD1 {
  constructor({ userId = 'usr-a', userStatus = 'ACTIVE', replay = null, boostEnabled = 0, boostRtp = 100 } = {}) {
    this.queries = [];
    this.batches = 0;
    this.batchStatements = [];
    this.replay = replay;
    this.session = {
      id: 'gse-a', user_id: userId, game_id: 'game-a', game_version: '1.0.0',
      expires_at: new Date(Date.now() + 60000).toISOString(), status: 'ACTIVE',
      payout_table_json: JSON.stringify([{ code: 'WIN', weight: 1, multiplier: 1, result: { symbol: 'A' } }]),
      game_rtp: boostRtp, category_rtp: null, global_rtp: String(boostRtp), boost_is_enabled: boostEnabled, boost_trigger_multiplier: 1.5, boost_charge_multiplier: 1.5, is_maintenance: 0,
      is_enabled: 1, is_active: 1, is_visible: 1, is_listed: 1, release_status: 'PUBLISHED', user_status: userStatus
    };
    this.wallet = { available_balance: 20, frozen_balance: 0, version: 1 };
  }
  prepare(sql) { return new Statement(this, sql); }
  async batch(statements) { this.batches++; for (const statement of statements) assert.equal((statement.sql.match(/\?/g)||[]).length, statement.values.length, statement.sql); this.batchStatements.push(...statements); return statements.map(() => ({ meta: { changes: 1 } })); }
}

test('production placeGameRound selects the user and game safety fields and reaches settlement', async () => {
  const db = new FakeD1();
  const result = await placeGameRound(db, 'gse-a', 'session-token', 1, 'round-key-000001');
  assert.equal(result.status, 'SETTLED');
  assert.equal(db.batches, 1);
  const sessionQuery = db.queries.find((q) => q.sql.includes('FROM game_sessions s'));
  assert.match(sessionQuery.sql, /JOIN users u ON u\.id=s\.user_id/);
  assert.match(sessionQuery.sql, /g\.is_maintenance,g\.is_enabled,g\.is_active,g\.is_visible,g\.is_listed,g\.release_status,u\.status AS user_status/);
});

test('production placeGameRound rejects suspended users before any wallet batch', async () => {
  const db = new FakeD1({ userStatus: 'SUSPENDED' });
  await assert.rejects(() => placeGameRound(db, 'gse-a', 'session-token', 1, 'round-key-000002'), /USER_NOT_ACTIVE/);
  assert.equal(db.batches, 0);
});

test('production placeGameRound rejects an unfinished idempotent replay instead of returning PROCESSING as settled', async () => {
  const db = new FakeD1({ replay: { id: 'rnd-old', bet_amount: 1, payout_amount: 0, outcome_json: '{}', status: 'PROCESSING' } });
  await assert.rejects(() => placeGameRound(db, 'gse-a', 'session-token', 1, 'round-key-000003'), /GAME_ROUND_PROCESSING/);
  assert.equal(db.batches, 0);
});


test('free-game boost charges 1.5x while payout remains based on the base bet', async () => {
  const db = new FakeD1({ boostEnabled: 1, boostRtp: 57.14 });
  db.session.payout_table_json = JSON.stringify([
    { code: 'LOSS', weight: 1, multiplier: 0, result: { grid: Array(15).fill('金') } },
    { code: 'WIN', weight: 1, multiplier: 2, result: { grid: Array(15).fill('福') } },
    { code: 'FREE_GAME', weight: 1, multiplier: 0, result: { grid: Array(15).fill('灯'), freeGameTrigger: true, freeSpins: 8 } }
  ]);
  const result = await placeGameRound(db, 'gse-a', 'session-token', 10, 'round-key-boost-001', true);
  assert.equal(result.baseBetAmount, 10);
  assert.equal(result.betAmount, 15);
  assert.equal(result.boostEnabled, true);
  assert.ok([0, 20].includes(result.payoutAmount));
  assert.equal(result.outcome.payoutStakeBasis, 'BASE_BET');
  const insert = db.batchStatements.find((item) => item.sql.includes('INSERT INTO game_rounds'));
  assert.ok(insert);
  assert.equal(insert.values[6], 15);
  assert.equal(insert.values[7], 10);
  assert.equal(insert.values[8], 1);
  const betLedger = db.batchStatements.find((item) => item.sql.includes("'GAME_BET'"));
  assert.equal(betLedger.values[3], 15);
  const sessionQuery = db.queries.find((q) => q.sql.includes('FROM game_sessions s'));
  assert.match(sessionQuery.sql, /LEFT JOIN game_feature_configs/);
});

test('free-game boost cannot be requested when the administrator has not enabled it', async () => {
  const db = new FakeD1({ boostEnabled: 0 });
  await assert.rejects(() => placeGameRound(db, 'gse-a', 'session-token', 1, 'round-key-boost-002', true), /GAME_BOOST_NOT_AVAILABLE/);
  assert.equal(db.batches, 0);
});
