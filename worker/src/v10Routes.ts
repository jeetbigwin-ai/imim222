import type { Hono } from 'hono';
import type { Env } from './index';
import { applyLedgerEntry } from './services/ledgerService';
import { resolveUserSession } from './services/authService';
import { bangkokDate, bangkokDayRange, shiftBangkokDate } from './services/v9Logic';
import { validateGamePackage } from './services/gamePackageService';

type DB = D1Database;
type AppT = Hono<{ Bindings: Env }>;
export interface V10Deps {
  recordAuditLog: (db: DB, adminId: string, action: string, targetType: string, targetId: string, before: string | null, after: string | null, remark?: string) => Promise<void>;
  notifyUser: (db: DB, userId: string, title: string, body: string, category?: string) => Promise<void>;
}
const r2 = (n: number) => Math.round(n * 100) / 100;

/* ------------------------------------------------------------------ reconcile */
export async function reconcile(db: DB) {
  const q = async <T,>(sql: string, ...b: unknown[]) => ((await db.prepare(sql).bind(...b).all<T>()).results || []) as T[];
  const walletMismatch = await q<{ user_id: string; wallet_total: number; ledger_total: number }>(
    `SELECT w.user_id, ROUND(w.available_balance+w.frozen_balance,2) AS wallet_total,
            ROUND(COALESCE((SELECT l.balance_after+l.frozen_after FROM wallet_ledger l WHERE l.user_id=w.user_id ORDER BY l.rowid DESC LIMIT 1),0),2) AS ledger_total
       FROM wallet_accounts w
      WHERE ABS(ROUND(w.available_balance+w.frozen_balance,2) - ROUND(COALESCE((SELECT l.balance_after+l.frozen_after FROM wallet_ledger l WHERE l.user_id=w.user_id ORDER BY l.rowid DESC LIMIT 1),0),2)) > 0.005
      LIMIT 100`);
  const negative = await q<{ user_id: string }>('SELECT user_id FROM wallet_accounts WHERE available_balance < -0.0001 OR frozen_balance < -0.0001 LIMIT 100');
  const frozenMismatch = await q<{ user_id: string; frozen: number; pending: number }>(
    `SELECT w.user_id, ROUND(w.frozen_balance,2) AS frozen,
            ROUND(COALESCE((SELECT SUM(amount) FROM withdrawal_orders o WHERE o.user_id=w.user_id AND o.status IN ('PENDING_REVIEW','REJECTED_NO_REFUND')),0),2) AS pending
       FROM wallet_accounts w
      WHERE ABS(ROUND(w.frozen_balance,2) - ROUND(COALESCE((SELECT SUM(amount) FROM withdrawal_orders o WHERE o.user_id=w.user_id AND o.status IN ('PENDING_REVIEW','REJECTED_NO_REFUND')),0),2)) > 0.005 LIMIT 100`);
  const stuckRounds = await q<{ id: string; user_id: string; created_at: string }>("SELECT id,user_id,created_at FROM game_rounds WHERE status<>'SETTLED' AND created_at < ? LIMIT 100", new Date(Date.now() - 5 * 60000).toISOString());
  const roundsWithoutBet = await q<{ id: string }>("SELECT r.id FROM game_rounds r WHERE r.status='SETTLED' AND NOT EXISTS (SELECT 1 FROM wallet_ledger l WHERE l.reference_type='GAME_ROUND' AND l.reference_id=r.id AND l.entry_type='GAME_BET') LIMIT 100");
  const stuckWithdrawals = await q<{ order_no: string }>("SELECT order_no FROM withdrawal_orders WHERE status='CREATING' AND created_at < ? LIMIT 100", new Date(Date.now() - 10 * 60000).toISOString());
  const approvedDepositNoLedger = await q<{ order_no: string }>("SELECT d.order_no FROM deposit_orders d WHERE d.status='APPROVED' AND NOT EXISTS (SELECT 1 FROM wallet_ledger l WHERE l.entry_type='DEPOSIT_CREDIT' AND l.reference_id=d.id) LIMIT 100");
  const paidWithdrawNoSettle = await q<{ order_no: string }>("SELECT o.order_no FROM withdrawal_orders o WHERE o.status='PAID' AND NOT EXISTS (SELECT 1 FROM wallet_ledger l WHERE l.entry_type='WITHDRAW_SETTLE' AND l.reference_id=o.id) LIMIT 100");
  const totals = (await db.prepare(`SELECT ROUND(COALESCE(SUM(available_balance),0),2) AS available, ROUND(COALESCE(SUM(frozen_balance),0),2) AS frozen, COUNT(*) AS wallets FROM wallet_accounts`).first<Record<string, number>>()) || {};
  const issues = { walletMismatch, negative, frozenMismatch, stuckRounds, roundsWithoutBet, stuckWithdrawals, approvedDepositNoLedger, paidWithdrawNoSettle };
  const count = Object.values(issues).reduce((a, v) => a + v.length, 0);
  return { ok: count === 0, issueCount: count, checkedAt: new Date().toISOString(), totals, issues };
}

/* ------------------------------------------------------------------ referral */
async function setting(db: DB, key: string, fb: string) { return (await db.prepare('SELECT setting_value v FROM platform_settings WHERE setting_key=?').bind(key).first<{ v: string }>())?.v ?? fb; }
async function ensureCode(db: DB, userId: string): Promise<string> {
  const ex = await db.prepare('SELECT code FROM referral_codes WHERE user_id=?').bind(userId).first<{ code: string }>(); if (ex) return ex.code;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 8; i++) {
    const b = crypto.getRandomValues(new Uint8Array(8)); const code = Array.from(b, (x) => alphabet[x % alphabet.length]).join('');
    try { await db.prepare('INSERT INTO referral_codes (user_id,code,created_at) VALUES (?,?,?)').bind(userId, code, new Date().toISOString()).run(); return code; }
    catch { const again = await db.prepare('SELECT code FROM referral_codes WHERE user_id=?').bind(userId).first<{ code: string }>(); if (again) return again.code; }
  }
  throw new Error('REFERRAL_CODE_GENERATION_FAILED');
}
/** Commission = rate% of each invitee's NET LOSS for the Bangkok day (bets - payouts), only if the loss >= the configured minimum. Idempotent per (invitee, day). */
export async function runReferralCommission(db: DB, day: string) {
  if ((await setting(db, 'referral_enabled', '0')) !== '1') return { ok: false as const, error: 'REFERRAL_DISABLED' };
  const rate = Number(await setting(db, 'referral_commission_rate_percent', '0')); const minLoss = Number(await setting(db, 'referral_min_daily_net_loss', '100'));
  if (!(rate > 0 && rate <= 100)) return { ok: false as const, error: 'REFERRAL_RATE_NOT_CONFIGURED' };
  const { startUtc, endUtc } = bangkokDayRange(day);
  const rows = (await db.prepare(`SELECT b.inviter_id, b.invitee_id, ROUND(SUM(r.bet_amount - r.payout_amount),2) AS net_loss
      FROM referral_bindings b JOIN game_records r ON r.user_id=b.invitee_id AND r.created_at>=? AND r.created_at<? GROUP BY b.invitee_id HAVING net_loss >= ?`).bind(startUtc, endUtc, minLoss).all<{ inviter_id: string; invitee_id: string; net_loss: number }>()).results || [];
  let paid = 0, total = 0;
  for (const row of rows) {
    const amount = r2(row.net_loss * rate / 100); if (amount <= 0) continue;
    const id = `rfc-${crypto.randomUUID()}`; const key = `referral:${row.invitee_id}:${day}`;
    const done = await db.prepare('SELECT 1 x FROM referral_commissions WHERE invitee_id=? AND day_bkk=?').bind(row.invitee_id, day).first(); if (done) continue;
    try {
      await applyLedgerEntry({ db, userId: row.inviter_id, idempotencyKey: key, entryType: 'REFERRAL_COMMISSION', amount, referenceType: 'REFERRAL', referenceId: id, remark: `Referral commission ${day}`,
        guardSql: 'NOT EXISTS (SELECT 1 FROM referral_commissions WHERE invitee_id=? AND day_bkk=?)', guardValues: [row.invitee_id, day],
        afterStatements: [db.prepare("INSERT INTO referral_commissions (id,inviter_id,invitee_id,day_bkk,base_amount,rate_percent,amount,status,created_at) VALUES (?,?,?,?,?,?,?,'CREDITED',?)").bind(id, row.inviter_id, row.invitee_id, day, row.net_loss, rate, amount, new Date().toISOString())] });
      paid++; total += amount;
    } catch (e) { if (!/BUSINESS_PRECONDITION_FAILED/.test(String((e as Error).message))) throw e; }
  }
  return { ok: true as const, day, candidates: rows.length, paid, total: r2(total) };
}

export function registerV10Routes(app: AppT, deps: V10Deps) {
  const adminOf = (c: { get: (k: never) => unknown }) => c.get('adminSession' as never) as { adminId: string };

  app.get('/api/admin/v10/reconcile', async (c) => c.json(await reconcile(c.env.DB)));

  /* ---------- game packages ---------- */
  app.post('/api/admin/v10/game-packages', async (c) => {
    const body = await c.req.json<{ zipBase64?: string }>().catch(() => ({} as { zipBase64?: string }));
    if (typeof body.zipBase64 !== 'string' || body.zipBase64.length < 100 || body.zipBase64.length > 22_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.zipBase64)) return c.json({ error: 'ZIP_BASE64_REQUIRED' }, 400);
    const bin = atob(body.zipBase64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const v = await validateGamePackage(bytes);
    if (!v.ok) return c.json({ ok: false, error: 'PACKAGE_REJECTED', issues: v.issues }, 422);
    const { pkg } = v; const admin = adminOf(c);
    const existing = await c.env.DB.prepare('SELECT status FROM game_packages WHERE game_code=? AND version=?').bind(pkg.gameCode, pkg.version).first<{ status: string }>();
    if (existing && existing.status !== 'UPLOADED') return c.json({ error: 'VERSION_ALREADY_PUBLISHED_USE_NEW_VERSION', status: existing.status }, 409);
    const stmts = [
      c.env.DB.prepare('DELETE FROM game_files WHERE game_code=? AND version=?').bind(pkg.gameCode, pkg.version),
      c.env.DB.prepare("DELETE FROM game_packages WHERE game_code=? AND version=? AND status='UPLOADED'").bind(pkg.gameCode, pkg.version),
      c.env.DB.prepare(`INSERT INTO game_packages (id,game_code,version,category_code,entrypoint,sha256,size_bytes,file_count,manifest_json,math_json,status,uploaded_by,uploaded_at) VALUES (?,?,?,?,?,?,?,?,?,?,'UPLOADED',?,?)`)
        .bind(`gpk-${crypto.randomUUID()}`, pkg.gameCode, pkg.version, pkg.categoryCode, pkg.entrypoint, pkg.zipSha256, pkg.zipSize, pkg.files.length, JSON.stringify(pkg.manifest), pkg.mathJson, admin.adminId, new Date().toISOString())
    ];
    for (const f of pkg.files) stmts.push(c.env.DB.prepare('INSERT INTO game_files (game_code,version,path,mime,size,sha256,content) VALUES (?,?,?,?,?,?,?)').bind(pkg.gameCode, pkg.version, f.path, f.mime, f.size, f.sha256, f.content));
    for (let i = 0; i < stmts.length; i += 90) await c.env.DB.batch(stmts.slice(i, i + 90));
    await deps.recordAuditLog(c.env.DB, admin.adminId, 'UPLOAD_GAME_PACKAGE', 'GAME_PACKAGE', `${pkg.gameCode}@${pkg.version}`, null, pkg.zipSha256);
    return c.json({ ok: true, gameCode: pkg.gameCode, version: pkg.version, files: pkg.files.length, sha256: pkg.zipSha256, rtpPercent: pkg.rtpPercent, status: 'UPLOADED' });
  });
  app.get('/api/admin/v10/game-packages', async (c) => c.json({ packages: (await c.env.DB.prepare('SELECT id,game_code,version,category_code,entrypoint,sha256,size_bytes,file_count,status,uploaded_by,uploaded_at,published_at FROM game_packages ORDER BY uploaded_at DESC LIMIT 100').all()).results || [] }));
  app.post('/api/admin/v10/game-packages/:code/:version/publish', async (c) => {
    const code = c.req.param('code'), version = c.req.param('version'); const admin = adminOf(c);
    const pkg = await c.env.DB.prepare('SELECT * FROM game_packages WHERE game_code=? AND version=?').bind(code, version).first<Record<string, string | number | null>>();
    if (!pkg) return c.json({ error: 'PACKAGE_NOT_FOUND' }, 404);
    if (!pkg.math_json) return c.json({ error: 'MATH_JSON_REQUIRED' }, 409);
    const manifest = JSON.parse(String(pkg.manifest_json)) as Record<string, unknown>; const now = new Date().toISOString();
    const entryUrl = `/gamepkg/${code}/${version}/${pkg.entrypoint}`; const cover = typeof manifest.cover === 'string' ? `/gamepkg/${code}/${version}/${manifest.cover}` : null; const providerCode = typeof manifest.providerCode === 'string' ? manifest.providerCode : null; const isSelfOwned = manifest.selfOwned === true ? 1 : 0; const multiplier = Number.isInteger(manifest.multiplier) ? Number(manifest.multiplier) : null; const providerMeta = providerCode ? await c.env.DB.prepare('SELECT style_key,logo_url,display_name FROM game_providers WHERE provider_code=?').bind(providerCode).first<{ style_key: string; logo_url: string; display_name: string }>() : null; const providerStyle = providerCode ? (providerMeta?.style_key || providerCode.toLowerCase()) : (isSelfOwned ? 'bwin999-owned' : null);
    const nm = manifest.name as Record<string, string> | string | undefined; const nameTh = (typeof nm === 'object' && nm?.th) || (typeof manifest.nameTh === 'string' ? manifest.nameTh : code);
    const nameEn = (typeof manifest.nameEn === 'string' && manifest.nameEn) || (typeof nm === 'string' ? nm : code);
    const game = await c.env.DB.prepare('SELECT id FROM games WHERE code=?').bind(code).first<{ id: string }>();
    const gameId = game?.id || `game-${crypto.randomUUID()}`; const stmts: D1PreparedStatement[] = [];
    if (!game) stmts.push(c.env.DB.prepare(`INSERT INTO games (id,code,name,name_en,name_th,category_code,integration_type,icon_url,cover_url,thumbnail_url,description,version,entry_url,bundle_ref,is_maintenance,is_listed,is_recommended,is_active,sort_order,updated_by,created_at,updated_at,is_enabled,is_visible,release_status)
      VALUES (?,?,?,?,?,?, 'PLATFORM_MANAGED', '/assets/icons/maintenance-gear.svg', ?, ?, '', ?, ?, ?, 0,1,0,1,90,?,?,?,1,1,'PUBLISHED')`).bind(gameId, code, nameTh, nameEn, nameTh, pkg.category_code, cover || '/assets/games/game-placeholder.svg', cover || '/assets/games/game-placeholder.svg', version, entryUrl, `d1:${code}@${version}`, admin.adminId, now, now));
    else stmts.push(c.env.DB.prepare("UPDATE games SET version=?,entry_url=?,bundle_ref=?,release_status='PUBLISHED',is_maintenance=0,updated_by=?,updated_at=? WHERE id=?").bind(version, entryUrl, `d1:${code}@${version}`, admin.adminId, now, gameId));
    if (cover) stmts.push(c.env.DB.prepare('UPDATE games SET cover_url=?,thumbnail_url=? WHERE id=?').bind(cover, cover, gameId));
    if (providerCode) stmts.push(c.env.DB.prepare('INSERT OR IGNORE INTO game_providers(provider_code,display_name,logo_url,style_key,multiplier_visible,sort_order) VALUES(?,?,?,?,?,99)').bind(providerCode, providerMeta?.display_name || providerCode.replaceAll('_',' '), providerMeta?.logo_url || `/assets/providers/${providerCode.toLowerCase()}.svg`, providerStyle || providerCode.toLowerCase(), multiplier === null ? 0 : 1));
    stmts.push(c.env.DB.prepare('UPDATE games SET provider_code=?,is_self_owned=?,multiplier_visible=?,provider_style_key=?,package_protocol=? WHERE id=?').bind(providerCode, isSelfOwned, multiplier === null ? 0 : 1, providerStyle, 'bwin999-game-v1', gameId));
    stmts.push(c.env.DB.prepare('UPDATE games SET max_multiplier=? WHERE id=?').bind(multiplier, gameId));
    stmts.push(
      c.env.DB.prepare('UPDATE game_versions SET is_current=0 WHERE game_id=?').bind(gameId),
      c.env.DB.prepare('INSERT OR REPLACE INTO game_versions (id,game_id,version,bundle_ref,checksum_sha256,is_current,uploaded_at,manifest_json,entrypoint_path) VALUES (?,?,?,?,?,1,?,?,?)').bind(`gv-${code}-${version}`, gameId, version, `d1:${code}@${version}`, pkg.sha256, now, pkg.manifest_json, pkg.entrypoint),
      c.env.DB.prepare(`INSERT INTO game_configs (game_id,theoretical_rtp,configured_rtp,supports_platform_rtp_edit,provider_endpoint,rtp_updated_at,payout_table_json) VALUES (?,?,NULL,0,NULL,?,?)
        ON CONFLICT(game_id) DO UPDATE SET payout_table_json=excluded.payout_table_json,rtp_updated_at=excluded.rtp_updated_at`).bind(gameId, 96, now, pkg.math_json),
      c.env.DB.prepare("UPDATE game_packages SET status='ARCHIVED' WHERE game_code=? AND status='PUBLISHED' AND version<>?").bind(code, version),
      c.env.DB.prepare("UPDATE game_packages SET status='PUBLISHED',published_at=? WHERE game_code=? AND version=?").bind(now, code, version)
    );
    await c.env.DB.batch(stmts);
    await deps.recordAuditLog(c.env.DB, admin.adminId, 'PUBLISH_GAME_PACKAGE', 'GAME_PACKAGE', `${code}@${version}`, null, String(pkg.sha256));
    return c.json({ ok: true, gameCode: code, version, entryUrl });
  });
  app.delete('/api/admin/v10/game-packages/:code/:version', async (c) => {
    const code = c.req.param('code'), version = c.req.param('version');
    const pkg = await c.env.DB.prepare('SELECT status FROM game_packages WHERE game_code=? AND version=?').bind(code, version).first<{ status: string }>();
    if (!pkg) return c.json({ error: 'PACKAGE_NOT_FOUND' }, 404);
    if (pkg.status !== 'UPLOADED') return c.json({ error: 'ONLY_UNPUBLISHED_PACKAGE_CAN_BE_DELETED' }, 409);
    await c.env.DB.batch([c.env.DB.prepare('DELETE FROM game_files WHERE game_code=? AND version=?').bind(code, version), c.env.DB.prepare('DELETE FROM game_packages WHERE game_code=? AND version=?').bind(code, version)]);
    await deps.recordAuditLog(c.env.DB, adminOf(c).adminId, 'DELETE_GAME_PACKAGE', 'GAME_PACKAGE', `${code}@${version}`, pkg.status, null);
    return c.json({ ok: true });
  });
  // Static serving of stored game files (only PUBLISHED / ARCHIVED-but-referenced versions; never the raw upload).
  app.get('/gamepkg/:code/:version/*', async (c) => {
    const code = c.req.param('code'), version = c.req.param('version'); const prefix = `/gamepkg/${code}/${version}/`;
    const path = decodeURIComponent(new URL(c.req.url).pathname.slice(prefix.length));
    if (!path || path.includes('..')) return c.text('Not found', 404);
    const row = await c.env.DB.prepare(`SELECT f.mime,f.sha256,f.content FROM game_files f JOIN game_packages p ON p.game_code=f.game_code AND p.version=f.version WHERE f.game_code=? AND f.version=? AND f.path=? AND p.status IN ('PUBLISHED','ARCHIVED')`).bind(code, version, path).first<{ mime: string; sha256: string; content: ArrayBuffer | number[] }>();
    if (!row) return c.text('Not found', 404);
    if (c.req.header('if-none-match') === `"${row.sha256}"`) return new Response(null, { status: 304 });
    const body = row.content instanceof ArrayBuffer ? row.content : new Uint8Array(row.content as number[]);
    return new Response(body, { headers: { 'content-type': row.mime, etag: `"${row.sha256}"`, 'cache-control': 'public, max-age=300, must-revalidate', 'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'none'; frame-ancestors 'self'; sandbox allow-scripts" } });
  });

  /* ---------- referral ---------- */
  app.get('/api/user/referral', async (c) => {
    const s = await resolveUserSession(c.env.DB, c.req.header('authorization')); if (!s) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
    const enabled = (await setting(c.env.DB, 'referral_enabled', '0')) === '1'; if (!enabled) return c.json({ enabled: false });
    const code = await ensureCode(c.env.DB, s.userId);
    const [inv, com, bound] = await Promise.all([
      c.env.DB.prepare('SELECT COUNT(*) n FROM referral_bindings WHERE inviter_id=?').bind(s.userId).first<{ n: number }>(),
      c.env.DB.prepare("SELECT COALESCE(SUM(amount),0) t, COUNT(*) n FROM referral_commissions WHERE inviter_id=?").bind(s.userId).first<{ t: number; n: number }>(),
      c.env.DB.prepare('SELECT inviter_id FROM referral_bindings WHERE invitee_id=?').bind(s.userId).first()
    ]);
    const recent = (await c.env.DB.prepare('SELECT day_bkk,amount FROM referral_commissions WHERE inviter_id=? ORDER BY day_bkk DESC LIMIT 14').bind(s.userId).all()).results || [];
    return c.json({ enabled: true, code, invitees: Number(inv?.n || 0), commissionTotal: r2(Number(com?.t || 0)), commissionCount: Number(com?.n || 0), hasInviter: Boolean(bound), recent });
  });
  app.post('/api/user/referral/bind', async (c) => {
    const s = await resolveUserSession(c.env.DB, c.req.header('authorization')); if (!s) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
    if ((await setting(c.env.DB, 'referral_enabled', '0')) !== '1') return c.json({ error: 'REFERRAL_DISABLED' }, 409);
    const body = await c.req.json<{ code?: string }>().catch(() => ({} as { code?: string })); const code = String(body.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{8}$/.test(code)) return c.json({ error: 'INVALID_INVITE_CODE' }, 400);
    const owner = await c.env.DB.prepare('SELECT user_id FROM referral_codes WHERE code=?').bind(code).first<{ user_id: string }>();
    if (!owner) return c.json({ error: 'INVITE_CODE_NOT_FOUND' }, 404);
    if (owner.user_id === s.userId) return c.json({ error: 'CANNOT_INVITE_SELF' }, 400);
    // anti-loop: the inviter must not already be an invitee of this user
    const loop = await c.env.DB.prepare('SELECT 1 x FROM referral_bindings WHERE invitee_id=? AND inviter_id=?').bind(owner.user_id, s.userId).first(); if (loop) return c.json({ error: 'REFERRAL_LOOP_NOT_ALLOWED' }, 409);
    const dep = await c.env.DB.prepare("SELECT 1 x FROM deposit_orders WHERE user_id=? AND status='APPROVED' LIMIT 1").bind(s.userId).first(); if (dep) return c.json({ error: 'INVITE_CODE_MUST_BE_BOUND_BEFORE_FIRST_DEPOSIT' }, 409);
    try { await c.env.DB.prepare('INSERT INTO referral_bindings (invitee_id,inviter_id,bound_at) VALUES (?,?,?)').bind(s.userId, owner.user_id, new Date().toISOString()).run(); }
    catch { return c.json({ error: 'ALREADY_BOUND' }, 409); }
    return c.json({ ok: true });
  });
  app.get('/api/admin/v10/referral', async (c) => {
    const db = c.env.DB;
    const [settings, top, totals] = await Promise.all([
      db.prepare("SELECT setting_key k,setting_value v FROM platform_settings WHERE setting_key LIKE 'referral_%'").all(),
      db.prepare(`SELECT b.inviter_id, u.username, COUNT(*) invitees, ROUND(COALESCE((SELECT SUM(amount) FROM referral_commissions x WHERE x.inviter_id=b.inviter_id),0),2) commission FROM referral_bindings b JOIN users u ON u.id=b.inviter_id GROUP BY b.inviter_id ORDER BY invitees DESC LIMIT 50`).all(),
      db.prepare("SELECT (SELECT COUNT(*) FROM referral_bindings) bindings, ROUND(COALESCE((SELECT SUM(amount) FROM referral_commissions),0),2) paid").first()
    ]);
    return c.json({ settings: Object.fromEntries(((settings.results || []) as Array<{ k: string; v: string }>).map((r) => [r.k, r.v])), top: top.results || [], totals });
  });
  app.put('/api/admin/v10/referral', async (c) => {
    const admin = adminOf(c); const b = await c.req.json<{ enabled?: boolean; ratePercent?: number; minDailyNetLoss?: number }>().catch(() => ({} as { enabled?: boolean; ratePercent?: number; minDailyNetLoss?: number }));
    const upd: Array<[string, string]> = [];
    if (b.ratePercent !== undefined) { const v = Number(b.ratePercent); if (!(v >= 0 && v <= 100) || Math.abs(v * 100 - Math.round(v * 100)) > 1e-8) return c.json({ error: 'INVALID_RATE' }, 400); upd.push(['referral_commission_rate_percent', String(v)]); }
    if (b.minDailyNetLoss !== undefined) { const v = Number(b.minDailyNetLoss); if (!(v >= 1 && v <= 1_000_000)) return c.json({ error: 'INVALID_MIN_LOSS' }, 400); upd.push(['referral_min_daily_net_loss', String(v)]); }
    if (b.enabled !== undefined) {
      const rate = Number(b.ratePercent ?? await setting(c.env.DB, 'referral_commission_rate_percent', '0'));
      if (b.enabled && !(rate > 0)) return c.json({ error: 'SET_COMMISSION_RATE_BEFORE_ENABLING' }, 409);
      upd.push(['referral_enabled', b.enabled ? '1' : '0']);
    }
    const now = new Date().toISOString();
    for (const [k, v] of upd) { await c.env.DB.prepare(`INSERT INTO platform_settings (setting_key,setting_value,updated_at,updated_by) VALUES (?,?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at,updated_by=excluded.updated_by`).bind(k, v, now, admin.adminId).run(); await deps.recordAuditLog(c.env.DB, admin.adminId, 'REFERRAL_SETTING', 'PLATFORM_SETTING', k, null, v); }
    return c.json({ ok: true });
  });
  app.post('/api/admin/v10/referral/run', async (c) => {
    const admin = adminOf(c); const b = await c.req.json<{ day?: string }>().catch(() => ({} as { day?: string }));
    const day = b.day || shiftBangkokDate(bangkokDate(), -1);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day >= bangkokDate()) return c.json({ error: 'INVALID_OR_UNFINISHED_CYCLE_DATE' }, 400);
    const r = await runReferralCommission(c.env.DB, day); await deps.recordAuditLog(c.env.DB, admin.adminId, 'RUN_REFERRAL_COMMISSION', 'REFERRAL', day, null, JSON.stringify(r));
    return c.json(r, r.ok ? 200 : 409);
  });
}
