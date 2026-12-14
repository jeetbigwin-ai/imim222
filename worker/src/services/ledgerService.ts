export interface LedgerMutationInput {
  db: D1Database;
  userId: string;
  idempotencyKey: string;
  entryType: 'DEPOSIT_CREDIT' | 'WITHDRAW_FREEZE' | 'WITHDRAW_SETTLE' | 'WITHDRAW_REFUND' | 'REWARD_CLAIM' | 'GAME_BET' | 'GAME_PAYOUT' | 'ADMIN_CREDIT' | 'ADMIN_DEBIT' | 'REFERRAL_COMMISSION';
  amount: number;
  referenceType: string;
  referenceId: string;
  remark?: string;
  /** Internal-only SQL guard tied to a business record. Never pass user input here. */
  guardSql?: string;
  guardValues?: Array<string | number>;
  beforeStatements?: D1PreparedStatement[];
  afterStatements?: D1PreparedStatement[];
}
interface WalletRow { available_balance: number; frozen_balance: number; version: number; }
interface ExistingLedgerRow { id: string; balance_after: number; frozen_after: number; }

/**
 * Wallet+ledger changes execute in one D1 batch. Optional guarded business
 * statements can be included in that same batch so an order-state predicate
 * controls whether the wallet mutation is allowed.
 */
export async function applyLedgerEntry(input: LedgerMutationInput) {
  if (!Number.isFinite(input.amount) || input.amount <= 0 || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 1e-8) throw new Error('INVALID_LEDGER_AMOUNT');
  const amount = Number(input.amount);
  const existing = await input.db.prepare('SELECT id,balance_after,frozen_after FROM wallet_ledger WHERE idempotency_key=?')
    .bind(input.idempotencyKey).first<ExistingLedgerRow>();
  if (existing) {
    if (input.afterStatements?.length) await input.db.batch(input.afterStatements);
    return { idempotentReplay: true, ledgerId: existing.id, balanceAfter: existing.balance_after, frozenAfter: existing.frozen_after };
  }

  const wallet = await input.db.prepare('SELECT available_balance,frozen_balance,version FROM wallet_accounts WHERE user_id=?')
    .bind(input.userId).first<WalletRow>();
  if (!wallet) throw new Error('WALLET_NOT_FOUND');

  let nextAvailable = Number(wallet.available_balance);
  let nextFrozen = Number(wallet.frozen_balance);
  if (input.entryType === 'DEPOSIT_CREDIT' || input.entryType === 'REWARD_CLAIM' || input.entryType === 'GAME_PAYOUT' || input.entryType === 'ADMIN_CREDIT' || input.entryType === 'REFERRAL_COMMISSION') {
    nextAvailable = Number((nextAvailable + amount).toFixed(2));
  } else if (input.entryType === 'WITHDRAW_FREEZE' || input.entryType === 'GAME_BET' || input.entryType === 'ADMIN_DEBIT') {
    if (nextAvailable < amount) throw new Error('INSUFFICIENT_BALANCE');
    nextAvailable = Number((nextAvailable - amount).toFixed(2));
    if (input.entryType === 'WITHDRAW_FREEZE') nextFrozen = Number((nextFrozen + amount).toFixed(2));
  } else if (input.entryType === 'WITHDRAW_REFUND') {
    if (nextFrozen < amount) throw new Error('INSUFFICIENT_FROZEN_BALANCE');
    nextFrozen = Number((nextFrozen - amount).toFixed(2));
    nextAvailable = Number((nextAvailable + amount).toFixed(2));
  } else if (input.entryType === 'WITHDRAW_SETTLE') {
    if (nextFrozen < amount) throw new Error('INSUFFICIENT_FROZEN_BALANCE');
    nextFrozen = Number((nextFrozen - amount).toFixed(2));
  }

  const now = new Date().toISOString();
  const ledgerId = `ldg-${crypto.randomUUID()}`;
  const guard = input.guardSql ? ` AND (${input.guardSql})` : '';
  const guardValues = input.guardValues || [];
  const update = input.db.prepare(
    `UPDATE wallet_accounts SET available_balance=?,frozen_balance=?,version=version+1,updated_at=?
      WHERE user_id=? AND version=? AND available_balance=? AND frozen_balance=?${guard}`
  ).bind(nextAvailable, nextFrozen, now, input.userId, wallet.version, wallet.available_balance, wallet.frozen_balance, ...guardValues);
  const insert = input.db.prepare(
    `INSERT INTO wallet_ledger
      (id,user_id,idempotency_key,entry_type,amount,balance_before,balance_after,frozen_before,frozen_after,reference_type,reference_id,remark,created_at)
     SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?
      WHERE EXISTS (SELECT 1 FROM wallet_accounts WHERE user_id=? AND version=?+1 AND available_balance=? AND frozen_balance=?)${guard}`
  ).bind(
    ledgerId, input.userId, input.idempotencyKey, input.entryType, amount,
    wallet.available_balance, nextAvailable, wallet.frozen_balance, nextFrozen,
    input.referenceType, input.referenceId, input.remark || '', now,
    input.userId, wallet.version, nextAvailable, nextFrozen, ...guardValues
  );

  try {
    const before = input.beforeStatements || [];
    const after = input.afterStatements || [];
    const results = await input.db.batch([...before, update, insert, ...after]);
    const updateIndex = before.length;
    const insertIndex = updateIndex + 1;
    const updateChanges = Number((results[updateIndex] as D1Result)?.meta?.changes ?? 0);
    const insertChanges = Number((results[insertIndex] as D1Result)?.meta?.changes ?? 0);
    const afterChanges = after.map((_, i) => Number((results[insertIndex + 1 + i] as D1Result)?.meta?.changes ?? 0));
    if (updateChanges !== 1 || insertChanges !== 1 || afterChanges.some((n) => n !== 1)) {
      const replay = await input.db.prepare('SELECT id,balance_after,frozen_after FROM wallet_ledger WHERE idempotency_key=?')
        .bind(input.idempotencyKey).first<ExistingLedgerRow>();
      if (replay) {
        if (input.afterStatements?.length) await input.db.batch(input.afterStatements);
        return { idempotentReplay: true, ledgerId: replay.id, balanceAfter: replay.balance_after, frozenAfter: replay.frozen_after };
      }
      const current = await input.db.prepare('SELECT available_balance FROM wallet_accounts WHERE user_id=?')
        .bind(input.userId).first<{ available_balance: number }>();
      if (current && Number(current.available_balance) < amount) throw new Error('INSUFFICIENT_BALANCE');
      throw new Error(input.guardSql ? 'BUSINESS_PRECONDITION_FAILED' : 'WALLET_VERSION_CONFLICT');
    }
  } catch (error) {
    const replay = await input.db.prepare('SELECT id,balance_after,frozen_after FROM wallet_ledger WHERE idempotency_key=?')
      .bind(input.idempotencyKey).first<ExistingLedgerRow>();
    if (replay) {
      if (input.afterStatements?.length) await input.db.batch(input.afterStatements);
      return { idempotentReplay: true, ledgerId: replay.id, balanceAfter: replay.balance_after, frozenAfter: replay.frozen_after };
    }
    throw error;
  }
  return { idempotentReplay: false, ledgerId, balanceAfter: nextAvailable, frozenAfter: nextFrozen };
}
