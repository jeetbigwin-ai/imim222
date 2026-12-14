import test from 'node:test';
import assert from 'node:assert/strict';
import { computeExactPayableAmount, getBangkokDateString } from '../../packages/shared/src/index.ts';
import { applyLedgerEntry } from '../../worker/src/services/ledgerService.ts';

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  async first() {
    this.db.queries.push({ sql: this.sql, values: this.values });
    if (this.sql.includes('SELECT id,balance_after,frozen_after FROM wallet_ledger')) return this.db.existingLedger;
    if (this.sql.includes('SELECT available_balance,frozen_balance,version FROM wallet_accounts')) return this.db.wallet;
    if (this.sql.includes('SELECT available_balance FROM wallet_accounts')) return { available_balance: this.db.wallet.available_balance };
    return null;
  }
}
class FakeD1 {
  constructor({ wallet = { available_balance: 100, frozen_balance: 0, version: 1 }, batchChanges = [1, 1] } = {}) {
    this.wallet = wallet;
    this.batchChanges = batchChanges;
    this.existingLedger = null;
    this.queries = [];
    this.batches = [];
  }
  prepare(sql) { return new Statement(this, sql); }
  async batch(statements) {
    this.batches.push(statements);
    return this.batchChanges.map((changes) => ({ meta: { changes } }));
  }
}

test('production exact payable amount uses a unique 0.01-0.99 suffix', () => {
  assert.equal(computeExactPayableAmount(500, 0), '500.01');
  assert.equal(computeExactPayableAmount(500, 98), '500.99');
  assert.equal(computeExactPayableAmount(1000, 12345), '1000.70');
});

test('production Bangkok date helper changes date at 17:00 UTC', () => {
  assert.equal(getBangkokDateString(new Date('2026-12-09T16:59:59Z')), '2026-12-09');
  assert.equal(getBangkokDateString(new Date('2026-12-09T17:00:01Z')), '2026-12-10');
});

test('production ledger service sends optimistic version and balance predicates in the wallet update', async () => {
  const db = new FakeD1();
  const result = await applyLedgerEntry({
    db, userId: 'user-1', idempotencyKey: 'deposit:order-1', entryType: 'DEPOSIT_CREDIT',
    amount: 25, referenceType: 'DEPOSIT', referenceId: 'order-1'
  });
  assert.equal(result.idempotentReplay, false);
  assert.equal(db.batches.length, 1);
  const statements = db.batches[0];
  assert.equal(statements.length, 2);
  assert.match(statements[0].sql, /WHERE user_id=\? AND version=\? AND available_balance=\? AND frozen_balance=\?/);
  assert.match(statements[1].sql, /INSERT INTO wallet_ledger/);
  assert.deepEqual(statements[0].values.slice(3, 7), ['user-1', 1, 100, 0]);
});

test('production ledger service rejects a failed optimistic wallet update', async () => {
  const db = new FakeD1({ batchChanges: [0, 0] });
  await assert.rejects(() => applyLedgerEntry({
    db, userId: 'user-1', idempotencyKey: 'withdraw:order-1', entryType: 'WITHDRAW_FREEZE',
    amount: 25, referenceType: 'WITHDRAWAL', referenceId: 'order-1'
  }), /WALLET_VERSION_CONFLICT/);
});
