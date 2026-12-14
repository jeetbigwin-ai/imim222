import { sha256Hex } from './authService.ts';
import { createCryptoRng, exactRtp, settle as settleLine, validateMath, type LineMathConfig } from '../../../packages/dowin-engine/src/engine.js';

interface SessionRow {
  id: string;
  user_id: string;
  game_id: string;
  game_version: string;
  expires_at: string;
  status: string;
  payout_table_json: string | null;
  game_rtp: number | null;
  category_rtp: number | null;
  global_rtp: string | null;
  is_maintenance: number;
  is_enabled: number;
  is_active: number;
  is_visible: number;
  is_listed: number;
  release_status: string;
  user_status: string;
  boost_is_enabled?: number | null;
  boost_trigger_multiplier?: number | null;
  boost_charge_multiplier?: number | null;
}
interface WalletRow { available_balance: number; frozen_balance: number; version: number; }
interface PaytableOutcome { code: string; weight: number; multiplier: number; result: Record<string, unknown>; }

function secureIndex(total: number): number {
  if (!Number.isSafeInteger(total) || total <= 0 || total > 0xffffffff) throw new Error('INVALID_PAYTABLE_WEIGHT');
  const range = 0x100000000;
  const limit = Math.floor(range / total) * total;
  const buf = new Uint32Array(1);
  let value = 0;
  do { crypto.getRandomValues(buf); value = buf[0]; } while (value >= limit);
  return value % total;
}

function isFreeGameTrigger(item: PaytableOutcome): boolean {
  const result = item.result as Record<string, unknown>;
  return result.freeGameTrigger === true || result.free_game_trigger === true ||
    result.feature === 'FREE_GAME' || result.feature === 'FREE_SPINS' || /FREE[_ -]?(GAME|SPIN)/i.test(item.code);
}

function sanitizePlayerOutcome(raw: string): Record<string, unknown> {
  let value: Record<string, unknown> = {};
  try { const parsed = JSON.parse(raw); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) value = { ...parsed }; } catch { /* corrupted legacy outcome is returned empty */ }
  delete value.effectiveRtp;
  delete value.paytableExpectedRtp;
  delete value.rtp;
  return value;
}

function selectOutcome(raw: string, targetRtp: number, triggerMultiplier = 1): PaytableOutcome & { expectedRtp: number } {
  let outcomes: PaytableOutcome[];
  if (raw.length > 65536) throw new Error('PAYTABLE_SIZE_LIMIT_EXCEEDED');
  try { outcomes = JSON.parse(raw); } catch { throw new Error('INVALID_PAYTABLE_JSON'); }
  if (!Array.isArray(outcomes) || outcomes.length === 0) throw new Error('GAME_PAYTABLE_NOT_CONFIGURED');
  let total = 0;
  for (const item of outcomes) {
    if (!item || typeof item.code !== 'string' || !Number.isSafeInteger(item.weight) || item.weight <= 0 ||
        !Number.isFinite(item.multiplier) || item.multiplier < 0 || item.multiplier > 10000 ||
        typeof item.result !== 'object' || item.result === null || Array.isArray(item.result)) throw new Error('INVALID_PAYTABLE_ENTRY');
    total += item.weight;
    if (!Number.isSafeInteger(total) || total > 0xffffffff) throw new Error('INVALID_PAYTABLE_WEIGHT');
  }
  if (!Number.isFinite(triggerMultiplier) || triggerMultiplier < 1 || triggerMultiplier > 3) throw new Error('INVALID_BOOST_CONFIG');
  if (triggerMultiplier > 1 && !outcomes.some(isFreeGameTrigger)) throw new Error('BOOST_NOT_SUPPORTED_BY_PAYTABLE');
  // Integer-preserving reweighting: x1.5 means trigger weights x3 and other
  // weights x2. Payout multipliers remain untouched and are always based on base bet.
  const weighted = outcomes.map((item) => ({
    ...item,
    weight: item.weight * (triggerMultiplier > 1 ? (isFreeGameTrigger(item) ? 3 : 2) : 1)
  }));
  const weightedTotal = weighted.reduce((sum, item) => sum + item.weight, 0);
  if (!Number.isSafeInteger(weightedTotal) || weightedTotal > 0xffffffff) throw new Error('INVALID_PAYTABLE_WEIGHT');
  const expectedRtp = weighted.reduce((sum, item) => sum + item.weight * item.multiplier, 0) / weightedTotal * 100;
  if (Math.abs(expectedRtp - targetRtp) > 1.0) throw new Error('PAYTABLE_RTP_MISMATCH');
  let cursor = secureIndex(weightedTotal);
  for (const item of weighted) {
    if (cursor < item.weight) return { ...item, expectedRtp };
    cursor -= item.weight;
  }
  throw new Error('RNG_SELECTION_FAILED');
}


/** line-v1 (reel based) games store their declarative math config in payout_table_json. */
function parseLineMath(raw: string | null): LineMathConfig | null {
  if (!raw || raw.length > 65536) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || (parsed as { engine?: string }).engine !== 'line-v1') return null;
  if (validateMath(parsed).length) throw new Error('INVALID_MATH_CONFIG');
  return parsed as LineMathConfig;
}

function selectLineOutcome(math: LineMathConfig, bet: number): PaytableOutcome & { expectedRtp: number } {
  if (!math.bets.includes(bet)) throw new Error('INVALID_BET_AMOUNT');
  const r = settleLine(math, bet, createCryptoRng());
  return { code: r.rule ?? 'NO_WIN', weight: 1, multiplier: r.multiplier, result: { window: r.window, line: r.window.map((reel) => reel[0]), rule: r.rule }, expectedRtp: exactRtp(math) * 100 };
}

export async function createGameSession(db: D1Database, userId: string, gameCode: string) {
  const game = await db.prepare(
    `SELECT g.id, g.code, g.version, g.entry_url, g.release_status, g.is_maintenance
       FROM games g WHERE g.code = ? AND g.is_active = 1 AND g.is_enabled = 1
        AND g.is_visible = 1 AND g.is_listed = 1
        AND EXISTS (SELECT 1 FROM game_versions gv WHERE gv.game_id=g.id AND gv.version=g.version AND gv.is_current=1 AND length(gv.checksum_sha256)=64)
        AND EXISTS (SELECT 1 FROM users u WHERE u.id=? AND u.status='ACTIVE')
       LIMIT 1`
  ).bind(gameCode, userId).first<{ id: string; code: string; version: string; entry_url: string; release_status: string; is_maintenance: number }>();
  if (!game) throw new Error('GAME_NOT_AVAILABLE');
  if (Number(game.is_maintenance) === 1 || game.release_status !== 'PUBLISHED' || !game.entry_url) {
    throw new Error('GAME_NOT_PUBLISHED');
  }
  const token = `gss_${crypto.randomUUID().replace(/-/g, '')}_${crypto.randomUUID().replace(/-/g, '')}`;
  const tokenHash = await sha256Hex(token);
  const id = `gse-${crypto.randomUUID()}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
  await db.prepare(
    `INSERT INTO game_sessions (id,session_token_hash,user_id,game_id,game_version,status,expires_at,created_at)
     VALUES (?,?,?,?,?,'ACTIVE',?,?)`
  ).bind(id, tokenHash, userId, game.id, game.version, expiresAt, now.toISOString()).run();
  return { sessionId: id, sessionToken: token, gameCode: game.code, gameVersion: game.version, entryUrl: game.entry_url, expiresAt };
}

export async function getGameSessionBalance(db: D1Database, sessionId: string, token: string) {
  const tokenHash = await sha256Hex(token);
  const session = await db.prepare(
    `SELECT id,user_id,expires_at,status FROM game_sessions WHERE id=? AND session_token_hash=?`
  ).bind(sessionId, tokenHash).first<{ id: string; user_id: string; expires_at: string; status: string }>();
  if (!session || session.status !== 'ACTIVE' || session.expires_at <= new Date().toISOString()) throw new Error('GAME_SESSION_EXPIRED');
  const wallet = await db.prepare('SELECT available_balance,frozen_balance FROM wallet_accounts WHERE user_id=?')
    .bind(session.user_id).first<{ available_balance: number; frozen_balance: number }>();
  if (!wallet) throw new Error('WALLET_NOT_FOUND');
  return { currency: 'THB' as const, availableBalance: Number(wallet.available_balance), frozenBalance: Number(wallet.frozen_balance) };
}

export async function placeGameRound(db: D1Database, sessionId: string, token: string, amountInput: number, idempotencyKey: string, boostEnabled = false) {
  const amount = Number(amountInput);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000 || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-8) throw new Error('INVALID_BET_AMOUNT');
  if (!/^[A-Za-z0-9:_-]{12,128}$/.test(idempotencyKey)) throw new Error('INVALID_IDEMPOTENCY_KEY');
  const tokenHash = await sha256Hex(token);
  const session = await db.prepare(
    `SELECT s.id,s.user_id,s.game_id,s.game_version,s.expires_at,s.status,gc.payout_table_json,
            gc.configured_rtp AS game_rtp,gc2.configured_rtp AS category_rtp,ps.setting_value AS global_rtp,
            g.is_maintenance,g.is_enabled,g.is_active,g.is_visible,g.is_listed,g.release_status,u.status AS user_status,
            fc.is_enabled AS boost_is_enabled,fc.trigger_probability_multiplier AS boost_trigger_multiplier,fc.bet_charge_multiplier AS boost_charge_multiplier
       FROM game_sessions s JOIN game_configs gc ON gc.game_id=s.game_id
       JOIN games g ON g.id=s.game_id JOIN game_categories gc2 ON gc2.code=g.category_code
       JOIN users u ON u.id=s.user_id
       LEFT JOIN game_feature_configs fc ON fc.game_code=g.code AND fc.feature_key='FREE_GAME_BOOST'
       LEFT JOIN platform_settings ps ON ps.setting_key='global_default_rtp'
      WHERE s.id=? AND s.session_token_hash=?`
  ).bind(sessionId, tokenHash).first<SessionRow & { payout_table_json: string | null }>();
  if (!session || session.status !== 'ACTIVE' || session.expires_at <= new Date().toISOString()) throw new Error('GAME_SESSION_EXPIRED');
  if (session.user_status !== 'ACTIVE') throw new Error('USER_NOT_ACTIVE');
  if (Number(session.is_maintenance) === 1 || Number(session.is_enabled) !== 1 || Number(session.is_active) !== 1 || Number(session.is_visible) !== 1 || Number(session.is_listed) !== 1 || session.release_status !== 'PUBLISHED') throw new Error('GAME_NOT_PUBLISHED');
  const replay = await db.prepare('SELECT id,bet_amount,base_bet_amount,boost_enabled,payout_amount,outcome_json,status FROM game_rounds WHERE idempotency_key=? AND user_id=?')
    .bind(idempotencyKey, session.user_id).first<{ id: string; bet_amount: number; base_bet_amount?: number; boost_enabled?: number; payout_amount: number; outcome_json: string; status: string }>();
  if (replay) {
    if (replay.status !== 'SETTLED') throw new Error('GAME_ROUND_PROCESSING');
    return { idempotentReplay: true, roundId: replay.id, betAmount: replay.bet_amount, baseBetAmount: replay.base_bet_amount ?? replay.bet_amount, boostEnabled: Boolean(replay.boost_enabled), payoutAmount: replay.payout_amount, outcome: sanitizePlayerOutcome(replay.outcome_json), status: replay.status };
  }
  if (!session.payout_table_json) throw new Error('GAME_PAYTABLE_NOT_CONFIGURED');
  const lineMath = parseLineMath(session.payout_table_json);
  // line-v1 RTP is a property of the reel strips + rules (exact enumeration), not an admin dial.
  const effectiveRtp = lineMath ? exactRtp(lineMath) * 100 : Number(session.game_rtp ?? session.category_rtp ?? session.global_rtp ?? 96);
  if (lineMath && boostEnabled) throw new Error('GAME_BOOST_NOT_AVAILABLE');
  if (boostEnabled && Number(session.boost_is_enabled || 0) !== 1) throw new Error('GAME_BOOST_NOT_AVAILABLE');
  const chargeMultiplier = boostEnabled ? Number(session.boost_charge_multiplier || 1.5) : 1;
  const triggerMultiplier = boostEnabled ? Number(session.boost_trigger_multiplier || 1.5) : 1;
  const chargedBet = Number((amount * chargeMultiplier).toFixed(2));
  if (!Number.isFinite(chargedBet) || chargedBet <= 0 || chargedBet > 1000000 || Math.abs(chargedBet * 100 - Math.round(chargedBet * 100)) > 1e-8) throw new Error('INVALID_BET_AMOUNT');
  const outcome = lineMath ? selectLineOutcome(lineMath, amount) : selectOutcome(session.payout_table_json, effectiveRtp, triggerMultiplier);
  const payout = Number((amount * outcome.multiplier).toFixed(2));
  const wallet = await db.prepare('SELECT available_balance,frozen_balance,version FROM wallet_accounts WHERE user_id=?')
    .bind(session.user_id).first<WalletRow>();
  if (!wallet) throw new Error('WALLET_NOT_FOUND');
  if (Number(wallet.available_balance) < chargedBet) throw new Error('INSUFFICIENT_BALANCE');
  const afterBet = Number((Number(wallet.available_balance) - chargedBet).toFixed(2));
  const afterPayout = Number((afterBet + payout).toFixed(2));
  const roundId = `rnd-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const outcomeJson = JSON.stringify({ code: outcome.code, result: outcome.result, multiplier: outcome.multiplier, baseBetAmount: amount, chargedBetAmount: chargedBet, boostEnabled, triggerProbabilityMultiplier: triggerMultiplier, payoutStakeBasis: 'BASE_BET' });
  const roundInsert = db.prepare(
    `INSERT INTO game_rounds (id,session_id,user_id,game_id,idempotency_key,game_version,bet_amount,base_bet_amount,boost_enabled,payout_amount,outcome_json,effective_rtp,paytable_expected_rtp,status,created_at,settled_at)
     SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,'PROCESSING',?,NULL
      WHERE EXISTS (SELECT 1 FROM wallet_accounts WHERE user_id=? AND version=? AND available_balance>=?)`
  ).bind(roundId, session.id, session.user_id, session.game_id, idempotencyKey, session.game_version, chargedBet, amount, boostEnabled ? 1 : 0, payout, outcomeJson, effectiveRtp, outcome.expectedRtp, now, session.user_id, wallet.version, chargedBet);
  const walletUpdate = db.prepare(
    `UPDATE wallet_accounts SET available_balance=?,version=version+1,updated_at=?
      WHERE user_id=? AND version=? AND available_balance>=?
        AND EXISTS (SELECT 1 FROM game_rounds WHERE id=? AND status='PROCESSING')`
  ).bind(afterPayout, now, session.user_id, wallet.version, chargedBet, roundId);
  const betLedger = db.prepare(
    `INSERT INTO wallet_ledger (id,user_id,idempotency_key,entry_type,amount,balance_before,balance_after,frozen_before,frozen_after,reference_type,reference_id,remark,created_at)
     SELECT ?,?,?, 'GAME_BET',?,?,?,?,?,'GAME_ROUND',?,'Game bet',?
      WHERE EXISTS (SELECT 1 FROM wallet_accounts WHERE user_id=? AND version=? AND available_balance=?)`
  ).bind(`ldg-${crypto.randomUUID()}`, session.user_id, `${session.user_id}:${idempotencyKey}:BET`, chargedBet, wallet.available_balance, afterBet, wallet.frozen_balance, wallet.frozen_balance, roundId, now, session.user_id, wallet.version + 1, afterPayout);
  const payoutLedger = db.prepare(
    `INSERT INTO wallet_ledger (id,user_id,idempotency_key,entry_type,amount,balance_before,balance_after,frozen_before,frozen_after,reference_type,reference_id,remark,created_at)
     SELECT ?,?,?, 'GAME_PAYOUT',?,?,?,?,?,'GAME_ROUND',?,'Game payout',?
      WHERE ? > 0 AND EXISTS (SELECT 1 FROM wallet_accounts WHERE user_id=? AND version=? AND available_balance=?)`
  ).bind(`ldg-${crypto.randomUUID()}`, session.user_id, `${session.user_id}:${idempotencyKey}:PAYOUT`, payout, afterBet, afterPayout, wallet.frozen_balance, wallet.frozen_balance, roundId, now, payout, session.user_id, wallet.version + 1, afterPayout);
  const finalizeRound = db.prepare("UPDATE game_rounds SET status='SETTLED',settled_at=? WHERE id=? AND status='PROCESSING' AND EXISTS (SELECT 1 FROM wallet_ledger WHERE reference_id=? AND idempotency_key=?)")
    .bind(now, roundId, roundId, `${session.user_id}:${idempotencyKey}:BET`);
  const record = db.prepare(
    `INSERT INTO game_records (id,user_id,game_id,bet_amount,payout_amount,net_result,created_at,round_id,game_version,idempotency_key,outcome_json)
     SELECT ?,?,?,?, ?, ?, ?,?,?,?,? FROM game_rounds WHERE id=? AND status='SETTLED'`
  ).bind(`gr-${crypto.randomUUID()}`, session.user_id, session.game_id, chargedBet, payout, Number((payout - chargedBet).toFixed(2)), now, roundId, session.game_version, `${session.user_id}:${idempotencyKey}`, outcomeJson, roundId);
  try {
    const results = await db.batch([roundInsert, walletUpdate, betLedger, payoutLedger, finalizeRound, record]);
    const changes = (results || []).map((r) => Number((r as D1Result)?.meta?.changes ?? 0));
    if (changes[0] !== 1 || changes[1] !== 1 || changes[2] !== 1 || (payout > 0 && changes[3] !== 1) || changes[4] !== 1 || changes[5] !== 1) {
      throw new Error('GAME_ROUND_CONFLICT');
    }
  } catch (error) {
    const prior = await db.prepare('SELECT id,bet_amount,base_bet_amount,boost_enabled,payout_amount,outcome_json,status FROM game_rounds WHERE idempotency_key=? AND user_id=?')
      .bind(idempotencyKey, session.user_id).first<{ id: string; bet_amount: number; base_bet_amount?: number; boost_enabled?: number; payout_amount: number; outcome_json: string; status: string }>();
    if (prior?.status === 'SETTLED') return { idempotentReplay: true, roundId: prior.id, betAmount: prior.bet_amount, baseBetAmount: prior.base_bet_amount ?? prior.bet_amount, boostEnabled: Boolean(prior.boost_enabled), payoutAmount: prior.payout_amount, outcome: sanitizePlayerOutcome(prior.outcome_json), status: prior.status };
    throw error;
  }
  return { idempotentReplay: false, roundId, betAmount: chargedBet, baseBetAmount: amount, boostEnabled, payoutAmount: payout, outcome: sanitizePlayerOutcome(outcomeJson), status: 'SETTLED', balanceAfter: afterPayout };
}

export async function getGameSessionHistory(db: D1Database, sessionId: string, token: string, limitInput = 20) {
  const tokenHash = await sha256Hex(token);
  const session = await db.prepare("SELECT id FROM game_sessions WHERE id=? AND session_token_hash=? AND status IN ('ACTIVE','CLOSED','EXPIRED')")
    .bind(sessionId, tokenHash).first<{ id: string }>();
  if (!session) throw new Error('GAME_SESSION_EXPIRED');
  const limit = Math.max(1, Math.min(100, Math.floor(limitInput || 20)));
  const rows = await db.prepare('SELECT id,bet_amount,payout_amount,outcome_json,status,created_at,settled_at FROM game_rounds WHERE session_id=? ORDER BY created_at DESC LIMIT ?')
    .bind(sessionId, limit).all();
  return { rounds: (rows.results || []).map((r: Record<string, unknown>) => ({ ...r, outcome: typeof r.outcome_json === 'string' ? sanitizePlayerOutcome(r.outcome_json) : null })) };
}

export async function closeGameSession(db: D1Database, sessionId: string, token: string) {
  const tokenHash = await sha256Hex(token);
  const result = await db.prepare("UPDATE game_sessions SET status='CLOSED',closed_at=? WHERE id=? AND session_token_hash=? AND status='ACTIVE'")
    .bind(new Date().toISOString(), sessionId, tokenHash).run();
  return { closed: Number(result.meta?.changes || 0) === 1 };
}
