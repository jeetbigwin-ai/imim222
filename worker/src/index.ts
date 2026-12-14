import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { formatBangkokTime, getBangkokDateString } from '../../packages/shared/src';
import { applyLedgerEntry } from './services/ledgerService';
import {
hashSecretForStorage,
calculateAccountLockUntil,
issueAdminSession,
issueUserSession,
resolveAdminSession,
resolveUserSession,
sha256Hex,
verifyPasswordOrPin,
constantTimeEqual
} from './services/authService';
import { answerTelegramCallback, sendTelegramAdminNotice } from './bot/telegramBotService';
import { getBangkokCycleDate, runDailyRewardDispatch } from './jobs/dailyRewardJob';
import { closeGameSession, createGameSession, getGameSessionBalance, getGameSessionHistory, placeGameRound } from './services/gameRuntimeService';
import { handleBotMessage, listAdminChatIds, registerV9Routes, syncVipLevel } from './v9Routes';
import { bangkokDate, bangkokDayRange } from './services/v9Logic';
import { registerV10Routes, runReferralCommission } from './v10Routes';
import { registerV104AffiliateRoutes } from './v104AffiliateRoutes';
import { verifyTelegramWebAppInitData } from './services/telegramAuth';
export interface Env {
DB: D1Database;
ASSETS: Fetcher;
APP_ENV?: string;
ENABLE_REAL_PAYMENTS?: string;
ENABLE_REAL_GAME_SETTLEMENT?: string;
ADMIN_API_KEY?: string;
ADMIN_PASSWORD?: string;
FRONTEND_BOT_TOKEN?: string;
FRONTEND_BOT_WEBHOOK_SECRET?: string;
FRONTEND_BOT_USERNAME?: string;
FRONTEND_BOT_CHANNEL_URL?: string;
FRONTEND_BOT_VIP_CHAT_URL?: string;
FRONTEND_MINIAPP_URL?: string;
ADMIN_BOT_WEBHOOK_SECRET?: string;
ADMIN_BOT_TOKEN?: string;
IP_HASH_SECRET?: string;
MAIL_API_URL?: string;
MAIL_API_TOKEN?: string;
EMAIL_ENCRYPTION_KEY?: string;
THAIPAY_CONFIG_ENCRYPTION_KEY?: string;
THAIPAY_INTEGRATION_SECRET?: string;
THAIPAY_INTEGRATION_KEY_ID?: string;
ALLOWED_ORIGINS?: string;
}
const app = new Hono<{ Bindings: Env }>();
app.use('*', async (c, next) => {
  const t0 = Date.now();
  await next();
  const ms = Date.now() - t0;
  if (ms >= 1500 || c.res.status >= 500) console.warn(JSON.stringify({ evt: ms >= 1500 ? 'slow_request' : 'server_error', method: c.req.method, path: new URL(c.req.url).pathname, status: c.res.status, ms }));
});
app.use('/api/*', cors({
  origin: (origin, c) => {
    if (!origin) return '';
    const allowed = (c.env.ALLOWED_ORIGINS || '').split(',').map((x: string) => x.trim()).filter(Boolean);
    return allowed.includes(origin) ? origin : '';
  },
  allowHeaders: ['Content-Type', 'Authorization', 'X-Telegram-Bot-Api-Secret-Token', 'X-Game-Session-Token', 'X-Device-Id'],
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  maxAge: 600
}));
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  c.header('X-DNS-Prefetch-Control', 'off');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  if (!c.req.path.startsWith('/gamepkg/')) c.header('Content-Security-Policy', "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'");
});
app.use('/api/*', async (c, next) => {
  if (c.req.method === 'OPTIONS') return next();
  const ip = c.req.header('cf-connecting-ip') || 'unknown';
  const ipHash = await hashPrivateIdentifier(c.env.IP_HASH_SECRET, ip);
  const minute = new Date(Math.floor(Date.now() / 60000) * 60000).toISOString();
  await c.env.DB.prepare(`INSERT INTO api_rate_limits (ip_hash,window_start,request_count) VALUES (?,?,1)
    ON CONFLICT(ip_hash,window_start) DO UPDATE SET request_count=request_count+1`).bind(ipHash,minute).run();
  const current = await c.env.DB.prepare('SELECT request_count FROM api_rate_limits WHERE ip_hash=? AND window_start=?')
    .bind(ipHash,minute).first<{request_count:number}>();
  const limit = Math.max(30,Math.min(600,await getRiskSetting(c.env.DB,'global_rate_limit_per_minute',120)));
  if (Number(current?.request_count || 0) > limit) return c.json({error:'API_RATE_LIMITED',retryAfterSeconds:60},429);
  await next();
});
app.onError((error, c) => {
  if (error instanceof SyntaxError) return c.json({ error: 'INVALID_JSON_BODY' }, 400);
  const known: Record<string, number> = {
    INVALID_LEDGER_AMOUNT: 400,
    WALLET_NOT_FOUND: 404,
    INSUFFICIENT_BALANCE: 409,
    INSUFFICIENT_FROZEN_BALANCE: 409,
    WALLET_VERSION_CONFLICT: 409,
    BUSINESS_PRECONDITION_FAILED: 409,
    NO_UNIQUE_PAYMENT_AMOUNT_AVAILABLE: 409,
    USER_NOT_ACTIVE: 403,
    GAME_NOT_AVAILABLE: 404,
    GAME_NOT_PUBLISHED: 409,
    GAME_SESSION_EXPIRED: 401,
    INVALID_BET_AMOUNT: 400,
    GAME_BOOST_NOT_AVAILABLE: 409,
    BOOST_NOT_SUPPORTED_BY_PAYTABLE: 409,
    INVALID_BOOST_CONFIG: 409,
    INVALID_IDEMPOTENCY_KEY: 400,
    GAME_PAYTABLE_NOT_CONFIGURED: 409,
    INVALID_PAYTABLE_JSON: 409,
    INVALID_PAYTABLE_ENTRY: 409,
    INVALID_PAYTABLE_WEIGHT: 409,
    GAME_ROUND_CONFLICT: 409,
    GAME_ROUND_PROCESSING: 409,
    PAYTABLE_RTP_MISMATCH: 409
  };
  const code = error instanceof Error ? error.message : 'INTERNAL_ERROR';
  const status = known[code] || 500;
  return c.json({ error: status === 500 ? 'INTERNAL_ERROR' : code, code, message: status === 500 ? 'An unexpected server error occurred.' : code }, status as 400 | 401 | 403 | 404 | 409 | 500);
});
async function notifyAdmins(env: Env, message: string, keyboard?: Array<Array<{ text: string; callback_data: string }>>) {
  await sendTelegramAdminNotice(env, await listAdminChatIds(env.DB), message, keyboard);
}
async function computeUniquePayableAmount(db: D1Database, baseAmount: number): Promise<string> {
  const rows = await db.prepare("SELECT payable_amount FROM deposit_orders WHERE status IN ('PENDING_PAYMENT','PENDING_MANUAL_REVIEW')")
    .all<{ payable_amount: number }>();
  const occupied = new Set((rows.results || []).map((r) => Number(r.payable_amount).toFixed(2)));
  const random = new Uint32Array(1);
  crypto.getRandomValues(random);
  const start = (random[0] % 99) + 1;
  for (let offset = 0; offset < 99; offset++) {
    const suffix = ((start - 1 + offset) % 99) + 1;
    const candidate = (Number(baseAmount) + suffix / 100).toFixed(2);
    if (!occupied.has(candidate)) return candidate;
  }
  throw new Error('NO_UNIQUE_PAYMENT_AMOUNT_AVAILABLE');
}

async function getRiskSetting(db: D1Database, key: string, fallback: number): Promise<number> {
  const row = await db.prepare('SELECT setting_value FROM risk_settings WHERE setting_key=?').bind(key).first<{ setting_value: string }>();
  const value = Number(row?.setting_value);
  return Number.isFinite(value) ? value : fallback;
}

function isSafePublicAssetPath(value: string): boolean {
  return /^\/assets\/[A-Za-z0-9_./-]+$/.test(value) && !value.includes('..');
}

async function hashPrivateIdentifier(secret: string | undefined, value: string): Promise<string> {
  if (!secret || secret.length < 24) throw new Error('IP_HASH_SECRET_NOT_CONFIGURED');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value)));
  return Array.from(signature).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function encryptConfigSecret(value: string, secret: string): Promise<string> {
  const keyBytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret));
  const key = await crypto.subtle.importKey('raw',keyBytes,{name:'AES-GCM'},false,['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(value)));
  const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes).map((b)=>String.fromCharCode(b)).join(''));
  return `v1.${toBase64(iv)}.${toBase64(encrypted)}`;
}

async function generateReferralCode(db: D1Database): Promise<string | null> {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt=0;attempt<20;attempt++) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    const code = Array.from(bytes).map((b)=>alphabet[b%alphabet.length]).join('');
    if (!await db.prepare('SELECT user_id FROM referral_codes WHERE code=?').bind(code).first()) return code;
  }
  return null;
}

async function consumeCaptcha(db: D1Database, captchaId: string, captchaCode: string): Promise<boolean> {
  if (!captchaId) return false;
  const challenge = await db.prepare('SELECT answer_hash,expires_at,consumed_at,failed_attempts FROM captcha_challenges WHERE id=?')
    .bind(captchaId).first<{ answer_hash: string; expires_at: string; consumed_at: string | null; failed_attempts: number }>();
  if (!challenge || challenge.consumed_at || challenge.expires_at <= new Date().toISOString() || Number(challenge.failed_attempts || 0) >= 5) return false;
  if (!/^\d{4}$/.test(captchaCode || '') || !constantTimeEqual(await sha256Hex(captchaCode), challenge.answer_hash)) {
    await db.prepare('UPDATE captcha_challenges SET failed_attempts=failed_attempts+1 WHERE id=? AND consumed_at IS NULL AND failed_attempts<5').bind(captchaId).run();
    return false;
  }
  const result = await db.prepare('UPDATE captcha_challenges SET consumed_at=? WHERE id=? AND consumed_at IS NULL AND expires_at>? AND failed_attempts<5')
    .bind(new Date().toISOString(), captchaId, new Date().toISOString()).run();
  return Number(result.meta?.changes || 0) === 1;
}

async function notifyUser(db: D1Database, userId: string, title: string, body: string, category = 'SECURITY') {
  await db.prepare('INSERT INTO user_notifications (id,user_id,title,body,category,is_read,created_at) VALUES (?,?,?,?,?,0,?)')
    .bind(`ntf-${crypto.randomUUID()}`, userId, title, body, category, new Date().toISOString()).run();
}

async function sendFrontendTelegramText(env: Env, chatId: number | string, text: string) {
  const token = env.FRONTEND_BOT_TOKEN;
  if (!token) return false;
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({chat_id:chatId,text,disable_web_page_preview:true}) });
    return response.ok;
  } catch { return false; }
}

async function sendFrontendRegistrationGuide(env: Env, chatId: number | string, username: string, origin: string) {
  const token = env.FRONTEND_BOT_TOKEN;
  if (!token) return;
  const sendPhoto = async (asset: string, keyboard?: Record<string, unknown>) => {
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({chat_id:chatId,photo:`${origin}/assets/telegram/${asset}`,...(keyboard?{reply_markup:keyboard}:{})}) });
      return await response.json() as {ok?:boolean;result?:{message_id?:number}};
    } catch { return null; }
  };
  const channelKeyboard = env.FRONTEND_BOT_CHANNEL_URL ? {inline_keyboard:[[{text:'ติดตามช่อง CHANAD',url:env.FRONTEND_BOT_CHANNEL_URL}]]} : undefined;
  const vipKeyboard = env.FRONTEND_BOT_VIP_CHAT_URL ? {inline_keyboard:[[{text:'เข้าร่วม VIP Chat',url:env.FRONTEND_BOT_VIP_CHAT_URL}]]} : undefined;
  let securityUrl = '';
  try { if (env.FRONTEND_MINIAPP_URL) { const parsed = new URL(env.FRONTEND_MINIAPP_URL); parsed.searchParams.set('tgWebAppStartParam','security'); securityUrl = parsed.toString(); } } catch { securityUrl = ''; }
  const securityKeyboard = securityUrl ? {inline_keyboard:[[{text:'เปิดศูนย์ความปลอดภัย',web_app:{url:securityUrl}}]]} : undefined;
  await sendPhoto('registration-success.png');
  await sendPhoto('channel-guide.png',channelKeyboard);
  await sendPhoto('vip-chat-guide.png',vipKeyboard);
  await sendPhoto('surprise-guide.png');
  await sendPhoto('security-guide.png',securityKeyboard);
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({chat_id:chatId,text:`ชื่อผู้ใช้: ${username}`}) });
    const result = await response.json() as {ok?:boolean;result?:{message_id?:number}};
    if (result.ok && result.result?.message_id) await fetch(`https://api.telegram.org/bot${token}/pinChatMessage`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({chat_id:chatId,message_id:result.result.message_id,disable_notification:true}) });
  } catch { /* onboarding is best-effort and must never undo registration */ }
}

async function queueTelegramUserNoticeBatch(env: Env, db: D1Database, userIds: string[], message: string, idempotencyPrefix: string) {
  if (!env.FRONTEND_BOT_TOKEN || !userIds.length) return;
  try {
    for (let offset=0; offset<userIds.length; offset+=50) {
      const batchIds = userIds.slice(offset,offset+50);
      const placeholders = batchIds.map(()=>'?').join(',');
      const linked = await db.prepare(`SELECT user_id FROM telegram_user_links WHERE user_id IN (${placeholders})`).bind(...batchIds).all<{user_id:string}>();
      const now = new Date().toISOString();
      const statements = (linked.results || []).map((row)=>db.prepare(`INSERT OR IGNORE INTO telegram_notification_outbox(id,user_id,message,idempotency_key,status,attempts,next_attempt_at,created_at)
        VALUES(?,?,?,?,'PENDING',0,?,?)`).bind(`tgno-${crypto.randomUUID()}`,row.user_id,message,`${idempotencyPrefix}${row.user_id}`,now,now));
      if (statements.length) await db.batch(statements);
    }
    const immediateKeys = userIds.slice(0,25).map((userId)=>`${idempotencyPrefix}${userId}`);
    if (immediateKeys.length) {
      const first = await db.prepare(`SELECT user_id,message,idempotency_key FROM telegram_notification_outbox WHERE idempotency_key IN (${immediateKeys.map(()=>'?').join(',')}) AND status='PENDING'`)
        .bind(...immediateKeys).all<{user_id:string;message:string;idempotency_key:string}>();
      await Promise.all((first.results || []).map((job)=>sendTelegramUserNotice(env,db,job.user_id,job.message,job.idempotency_key)));
    }
  } catch { console.warn('TELEGRAM_MEMBER_NOTICE_BATCH_QUEUE_FAILED'); }
}

async function sendTelegramUserNotice(env: Env, db: D1Database, userId: string, message: string, idempotencyKey = `NOTICE:${userId}:${crypto.randomUUID()}`) {
  const token = env.FRONTEND_BOT_TOKEN;
  if (!token) return;
  try {
    const link = await db.prepare('SELECT telegram_user_id FROM telegram_user_links WHERE user_id=?').bind(userId).first<{telegram_user_id:string}>();
    if (!link?.telegram_user_id) return;
    const now = new Date().toISOString();
    await db.prepare(`INSERT OR IGNORE INTO telegram_notification_outbox(id,user_id,message,idempotency_key,status,attempts,next_attempt_at,created_at)
      VALUES(?,?,?,?,'PENDING',0,?,?)`).bind(`tgno-${crypto.randomUUID()}`,userId,message,idempotencyKey,now,now).run();
    const job = await db.prepare('SELECT id,status FROM telegram_notification_outbox WHERE idempotency_key=?').bind(idempotencyKey).first<{id:string;status:string}>();
    if (!job || job.status !== 'PENDING') return;
    const claim = await db.prepare(`UPDATE telegram_notification_outbox SET status='PROCESSING',processing_at=? WHERE id=? AND status='PENDING'`).bind(new Date().toISOString(),job.id).run();
    if (Number(claim.meta?.changes || 0) !== 1) return;
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({chat_id:link.telegram_user_id,text:message,disable_web_page_preview:true}) });
      const payload = await response.json().catch(()=>({})) as {ok?:boolean;description?:string};
      if (response.ok && payload.ok) {
        await db.prepare(`UPDATE telegram_notification_outbox SET status='SENT',sent_at=?,processing_at=NULL,last_error=NULL WHERE id=? AND status='PROCESSING'`).bind(new Date().toISOString(),job.id).run();
      } else {
        await db.prepare(`UPDATE telegram_notification_outbox SET status=CASE WHEN attempts+1>=10 THEN 'FAILED' ELSE 'PENDING' END,attempts=attempts+1,next_attempt_at=?,processing_at=NULL,last_error=? WHERE id=? AND status='PROCESSING'`)
          .bind(new Date(Date.now()+5*60*1000).toISOString(),`HTTP_${response.status}:${String(payload.description||'TELEGRAM_SEND_FAILED').slice(0,120)}`,job.id).run();
      }
    } catch {
      await db.prepare(`UPDATE telegram_notification_outbox SET status=CASE WHEN attempts+1>=10 THEN 'FAILED' ELSE 'PENDING' END,attempts=attempts+1,next_attempt_at=?,processing_at=NULL,last_error='NETWORK_ERROR' WHERE id=? AND status='PROCESSING'`)
        .bind(new Date(Date.now()+5*60*1000).toISOString(),job.id).run();
    }
  } catch { console.warn('TELEGRAM_MEMBER_NOTICE_QUEUE_FAILED'); }
}

async function verifyTradePassword(db: D1Database, userId: string, supplied: string): Promise<boolean> {
  const security = await db.prepare('SELECT trade_password_hash,failed_trade_attempts,trade_locked_until FROM user_security WHERE user_id=?')
    .bind(userId).first<{ trade_password_hash: string | null; failed_trade_attempts: number; trade_locked_until: string | null }>();
  const now = new Date().toISOString();
  if (!security?.trade_password_hash || (security.trade_locked_until && security.trade_locked_until > now)) return false;
  const valid = await verifyPasswordOrPin(supplied, security.trade_password_hash);
  if (valid) {
    await db.prepare('UPDATE user_security SET failed_trade_attempts=0,trade_locked_until=NULL,updated_at=? WHERE user_id=?')
      .bind(now, userId).run();
    return true;
  }
  const lockUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  await db.prepare(`UPDATE user_security SET failed_trade_attempts=failed_trade_attempts+1,
    trade_locked_until=CASE WHEN failed_trade_attempts+1>=5 THEN ? ELSE trade_locked_until END,updated_at=? WHERE user_id=?`)
    .bind(lockUntil, now, userId).run();
  const updated = await db.prepare('SELECT failed_trade_attempts FROM user_security WHERE user_id=?').bind(userId).first<{ failed_trade_attempts: number }>();
  if (Number(updated?.failed_trade_attempts || 0) >= 3) {
    await db.prepare(`INSERT INTO risk_events (id,user_id,event_type,severity,details_json,status,created_at)
      VALUES (?,?,?,'HIGH',?,'OPEN',?)`).bind(`risk-${crypto.randomUUID()}`, userId, 'TRADE_PASSWORD_FAILURES', JSON.stringify({ failedAttempts: updated?.failed_trade_attempts || 0 }), now).run();
  }
  return false;
}

async function getAdminUserFinancialSummary(db: D1Database, userId: string) {
  const todayBkk = getBangkokDateString();
  const dayStart = new Date(`${todayBkk}T00:00:00+07:00`);
  const startUtc = dayStart.toISOString();
  const endUtc = new Date(dayStart.getTime() + 86400 * 1000).toISOString();
  const [user, totals, todayDeposits, todayWithdrawals] = await Promise.all([
    db.prepare('SELECT u.username,u.vip_level,p.nickname,p.bound_name,p.phone FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=?')
      .bind(userId).first<{ username: string; vip_level: number; nickname: string | null; bound_name: string | null; phone: string | null }>(),
    db.prepare(`SELECT COALESCE(SUM(CASE WHEN entry_type='DEPOSIT_CREDIT' THEN amount ELSE 0 END),0) AS deposits,
      COALESCE(SUM(CASE WHEN entry_type='WITHDRAW_SETTLE' THEN amount ELSE 0 END),0) AS withdrawals
      FROM wallet_ledger WHERE user_id=? AND created_at>=?`).bind(userId, new Date(Date.now() - 30 * 86400 * 1000).toISOString())
      .first<{ deposits: number; withdrawals: number }>(),
    db.prepare('SELECT COUNT(*) AS total FROM deposit_orders WHERE user_id=? AND created_at>=? AND created_at<?')
      .bind(userId, startUtc, endUtc).first<{ total: number }>(),
    db.prepare('SELECT COUNT(*) AS total FROM withdrawal_orders WHERE user_id=? AND created_at>=? AND created_at<?')
      .bind(userId, startUtc, endUtc).first<{ total: number }>()
  ]);
  return { user, deposits30d: Number(totals?.deposits || 0), withdrawals30d: Number(totals?.withdrawals || 0), todayDepositCount: Number(todayDeposits?.total || 0), todayWithdrawalCount: Number(todayWithdrawals?.total || 0) };
}

async function recordAuditLog(
db: D1Database,
adminId: string,
action: string,
targetType: string,
targetId: string,
beforeValue: string | null,
afterValue: string | null,
remark?: string
) {
await db
.prepare(
'INSERT INTO admin_audit_logs (id, admin_id, action, target_type, target_id, before_value, after_value, remark, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
)
.bind(
`aud-${crypto.randomUUID()}`,
adminId,
action,
targetType,
targetId,
beforeValue,
afterValue,
remark || '',
new Date().toISOString()
)
.run();
}
async function finalizeDepositReview(
db: D1Database,
orderNo: string,
decision: 'APPROVE' | 'REJECT',
adminId: string,
remark?: string
) {
const order = await db
.prepare('SELECT id, user_id, requested_amount, payable_amount, promo_percent, bonus_amount, status FROM deposit_orders WHERE order_no = ?')
.bind(orderNo)
.first<{ id: string; user_id: string; requested_amount: number; payable_amount: number; promo_percent?: number; bonus_amount?: number; status: string }>();
if (!order) return { ok: false, code: 404, error: 'ORDER_NOT_FOUND' };
if (order.status !== 'PENDING_MANUAL_REVIEW') {
return { ok: false, code: 409, error: 'ORDER_ALREADY_FINALIZED', status: order.status };
}
const now = new Date().toISOString();
if (decision === 'APPROVE') {
const ledger = await applyLedgerEntry({
db,
userId: order.user_id,
idempotencyKey: `deposit-approve:${order.id}`,
entryType: 'DEPOSIT_CREDIT',
amount: Number(order.requested_amount) + Number(order.bonus_amount || 0),
referenceType: 'DEPOSIT_ORDER',
referenceId: order.id,
remark: remark || `Approved deposit; promo ${Number(order.promo_percent||0)}%; bonus ${Number(order.bonus_amount||0).toFixed(2)}`,
guardSql: 'EXISTS (SELECT 1 FROM deposit_orders WHERE id = ? AND status = ?)',
guardValues: [order.id, 'PENDING_MANUAL_REVIEW'],
afterStatements: [db.prepare('UPDATE deposit_orders SET status = ?, review_remark = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ? AND status = ?').bind('APPROVED', remark || '', adminId, now, now, order.id, 'PENDING_MANUAL_REVIEW')]
});
await recordAuditLog(db, adminId, 'APPROVE_DEPOSIT', 'DEPOSIT_ORDER', order.id, 'PENDING_MANUAL_REVIEW', 'APPROVED', remark);
return { ok: true, code: 200, status: 'APPROVED', ledger };
}
const rejected = await db
.prepare(`UPDATE deposit_orders SET status = ?, review_remark = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
          WHERE id = ? AND status = 'PENDING_MANUAL_REVIEW'`)
.bind('REJECTED', remark || '', adminId, now, now, order.id)
.run();
if (Number(rejected.meta?.changes || 0) !== 1) {
  const current = await db.prepare('SELECT status FROM deposit_orders WHERE id=?').bind(order.id).first<{ status: string }>();
  return { ok: false, code: 409, error: 'ORDER_ALREADY_FINALIZED', status: current?.status || 'UNKNOWN' };
}
await recordAuditLog(db, adminId, 'REJECT_DEPOSIT', 'DEPOSIT_ORDER', order.id, 'PENDING_MANUAL_REVIEW', 'REJECTED', remark);
return { ok: true, code: 200, status: 'REJECTED' };
}
async function finalizeWithdrawalReview(
db: D1Database,
orderNo: string,
decision: 'APPROVE' | 'REJECT',
adminId: string,
remark?: string,
refundOnReject = true,
notifyTelegram?: (userId: string, message: string, idempotencyKey: string) => Promise<void>
) {
const order = await db
.prepare('SELECT id, user_id, amount, status FROM withdrawal_orders WHERE order_no = ?')
.bind(orderNo)
.first<{ id: string; user_id: string; amount: number; status: string }>();
if (!order) return { ok: false, code: 404, error: 'ORDER_NOT_FOUND' };
if (order.status !== 'PENDING_REVIEW') {
return { ok: false, code: 409, error: 'ORDER_ALREADY_FINALIZED', status: order.status };
}
const now = new Date().toISOString();
if (decision === 'APPROVE') {
const ledger = await applyLedgerEntry({
db,
userId: order.user_id,
idempotencyKey: `withdraw-settle:${order.id}`,
entryType: 'WITHDRAW_SETTLE',
amount: order.amount,
referenceType: 'WITHDRAWAL_ORDER',
referenceId: order.id,
remark: remark || 'Confirmed payout & settled frozen funds',
guardSql: 'EXISTS (SELECT 1 FROM withdrawal_orders WHERE id = ? AND status = ?)',
guardValues: [order.id, 'PENDING_REVIEW'],
afterStatements: [db.prepare('UPDATE withdrawal_orders SET status = ?, review_remark = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ? AND status = ?').bind('PAID', remark || '', adminId, now, now, order.id, 'PENDING_REVIEW'), db.prepare('DELETE FROM withdrawal_user_locks WHERE user_id=?').bind(order.user_id)]
});
await recordAuditLog(db, adminId, 'APPROVE_WITHDRAWAL', 'WITHDRAWAL_ORDER', order.id, 'PENDING_REVIEW', 'PAID', remark);
void notifyTelegram?.(order.user_id, `ถอนเงิน CHANAD สำเร็จ: ฿${Number(order.amount).toFixed(2)}。`, `WITHDRAWAL_PAID:${order.id}`);
return { ok: true, code: 200, status: 'PAID', ledger };
}
if (!refundOnReject) {
  if (!remark?.trim()) return { ok: false, code: 400, error: 'NO_REFUND_REASON_REQUIRED' };
  const rejected = await db.prepare("UPDATE withdrawal_orders SET status='REJECTED_NO_REFUND',refund_on_reject=0,review_remark=?,reviewed_by=?,reviewed_at=?,updated_at=? WHERE id=? AND status='PENDING_REVIEW'")
    .bind(remark.trim(), adminId, now, now, order.id).run();
  if (Number(rejected.meta?.changes || 0) !== 1) return { ok: false, code: 409, error: 'ORDER_ALREADY_FINALIZED' };
  await recordAuditLog(db, adminId, 'REJECT_WITHDRAWAL_NO_REFUND', 'WITHDRAWAL_ORDER', order.id, 'PENDING_REVIEW', 'REJECTED_NO_REFUND', remark);
  return { ok: true, code: 200, status: 'REJECTED_NO_REFUND', fundsRemainFrozen: true };
}
const refundLedger = await applyLedgerEntry({
db,
userId: order.user_id,
idempotencyKey: `withdraw-refund:${order.id}`,
entryType: 'WITHDRAW_REFUND',
amount: order.amount,
referenceType: 'WITHDRAWAL_ORDER',
referenceId: order.id,
remark: remark || 'Rejected withdrawal & refunded frozen balance',
guardSql: 'EXISTS (SELECT 1 FROM withdrawal_orders WHERE id = ? AND status = ?)',
guardValues: [order.id, 'PENDING_REVIEW'],
afterStatements: [db.prepare('UPDATE withdrawal_orders SET status = ?, review_remark = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ? AND status = ?').bind('REJECTED', remark || '', adminId, now, now, order.id, 'PENDING_REVIEW'), db.prepare('DELETE FROM withdrawal_user_locks WHERE user_id=?').bind(order.user_id)]
});
await recordAuditLog(db, adminId, 'REJECT_WITHDRAWAL', 'WITHDRAWAL_ORDER', order.id, 'PENDING_REVIEW', 'REJECTED', remark);
return { ok: true, code: 200, status: 'REJECTED', ledger: refundLedger };
}
// Admin auth guard middleware
app.use('/api/admin/*', async (c, next) => {
if (c.req.path === '/api/admin/auth/login') {
return next();
}
const admin = await resolveAdminSession(
c.env.DB,
c.req.header('authorization'),
c.req.header('x-admin-api-key'),
c.env.ADMIN_API_KEY
);
if (!admin) {
return c.json({ error: 'UNAUTHORIZED_ADMIN' }, 401);
}
c.set('adminSession' as never, admin as never);
return next();
});
app.get('/api/admin/feedback', async (c) => {
  const rows = await c.env.DB.prepare("SELECT * FROM customer_feedback ORDER BY CASE status WHEN 'OPEN' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END, created_at DESC LIMIT 300").all();
  return c.json({ feedback: rows.results || [] });
});
app.patch('/api/admin/feedback/:id', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const body = await c.req.json<{ status?: string; adminNote?: string }>();
  const status = String(body.status || '');
  if (!['OPEN','IN_PROGRESS','RESOLVED','IGNORED'].includes(status)) return c.json({ error: 'INVALID_FEEDBACK_STATUS' }, 400);
  const id = c.req.param('id');
  const old = await c.env.DB.prepare('SELECT id,status FROM customer_feedback WHERE id=?').bind(id).first<{id:string;status:string}>();
  if (!old) return c.json({ error: 'FEEDBACK_NOT_FOUND' }, 404);
  const now = new Date().toISOString();
  await c.env.DB.prepare('UPDATE customer_feedback SET status=?,admin_note=?,updated_at=?,resolved_at=?,resolved_by=? WHERE id=?')
    .bind(status, String(body.adminNote || '').slice(0,1000) || null, now, status === 'RESOLVED' ? now : null, status === 'RESOLVED' ? admin.adminId : null, id).run();
  await recordAuditLog(c.env.DB, admin.adminId, 'UPDATE_CUSTOMER_FEEDBACK', 'CUSTOMER_FEEDBACK', id, old.status, status, String(body.adminNote || '').slice(0,300));
  return c.json({ ok: true });
});

app.get('/api/health', (c) => {
return c.json({
ok: true,
service: 'chanad-worker',
env: c.env.APP_ENV || 'demo',
bangkokTime: formatBangkokTime(),
disclaimer: 'Worker is responding; real payment channels and production game packages remain disabled until configured and verified.'
});
});
app.get('/api/announcements/public', async (c) => {
  const now = new Date().toISOString();
  const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  const rows = session
    ? await c.env.DB.prepare(`SELECT a.id,a.title_th,a.body_th,a.banner_asset,a.publish_at,a.sort_order,a.login_popup,a.announcement_number
        FROM announcements a LEFT JOIN user_announcement_acknowledgements x ON x.user_id=? AND x.announcement_number=a.announcement_number
        WHERE a.status='PUBLISHED' AND (a.publish_at IS NULL OR a.publish_at<=?) AND (a.unpublish_at IS NULL OR a.unpublish_at>?)
          AND (a.login_popup=0 OR x.announcement_number IS NULL)
        ORDER BY CAST(a.announcement_number AS INTEGER) ASC,a.sort_order ASC,a.publish_at DESC LIMIT 30`).bind(session.userId,now,now).all()
    : await c.env.DB.prepare(`SELECT id,title_th,body_th,banner_asset,publish_at,sort_order,login_popup,announcement_number FROM announcements
        WHERE status='PUBLISHED' AND (publish_at IS NULL OR publish_at<=?) AND (unpublish_at IS NULL OR unpublish_at>?)
        ORDER BY CAST(announcement_number AS INTEGER) ASC,sort_order ASC,publish_at DESC LIMIT 30`).bind(now,now).all();
  return c.json({ announcements: rows.results || [] });
});
app.post('/api/user/announcements/:number/acknowledge', async (c) => {
  const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const number = String(c.req.param('number') || '').trim();
  if (!/^\d{1,10}$/.test(number)) return c.json({ error: 'INVALID_ANNOUNCEMENT_NUMBER' }, 400);
  await c.env.DB.prepare('INSERT OR IGNORE INTO user_announcement_acknowledgements (user_id,announcement_number,acknowledged_at) VALUES (?,?,?)')
    .bind(session.userId,number,new Date().toISOString()).run();
  return c.json({ ok:true });
});
app.get('/api/campaigns/public', async (c) => {
  const now = new Date().toISOString();
  const rows = await c.env.DB.prepare(`SELECT id,title_th,body_th,banner_asset,campaign_type,wagering_multiplier,starts_at,ends_at
    FROM campaigns WHERE status='PUBLISHED' AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>?)
    ORDER BY starts_at DESC LIMIT 30`).bind(now,now).all();
  return c.json({campaigns:rows.results || []});
});
app.post('/api/user/security/email/send', async (c) => {
  const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const body = await c.req.json<{email?:string;captchaId?:string;captchaCode?:string}>();
  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[A-Za-z0-9._%+-]+@(gmail\.com|yahoo\.(com|co\.th)|outlook\.com|hotmail\.com|live\.com|icloud\.com|me\.com|proton\.me|protonmail\.com)$/i.test(email)) return c.json({error:'INVALID_OR_UNSUPPORTED_EMAIL'},400);
  if (!(await consumeCaptcha(c.env.DB,body.captchaId || '',body.captchaCode || ''))) return c.json({error:'CAPTCHA_REQUIRED_OR_INVALID'},400);
  if (!c.env.EMAIL_ENCRYPTION_KEY || c.env.EMAIL_ENCRYPTION_KEY.length<32 || !c.env.MAIL_API_URL || !c.env.MAIL_API_TOKEN || !c.env.MAIL_API_URL.startsWith('https://')) return c.json({error:'EMAIL_SERVICE_NOT_CONFIGURED'},503);
  const current = await c.env.DB.prepare('SELECT email,email_ciphertext FROM users WHERE id=?').bind(session.userId).first<{email:string|null;email_ciphertext:string|null}>();
  if (current?.email || current?.email_ciphertext) return c.json({error:'EMAIL_ALREADY_BOUND'},409);
  const lookupHash = await hashPrivateIdentifier(c.env.EMAIL_ENCRYPTION_KEY,`lookup:${email}`);
  const duplicate = await c.env.DB.prepare('SELECT id FROM users WHERE email_lookup_hash=? OR lower(email)=lower(?)').bind(lookupHash,email).first();
  if (duplicate) return c.json({error:'EMAIL_ALREADY_IN_USE'},409);
  const last = await c.env.DB.prepare('SELECT sent_at FROM account_recovery_challenges WHERE user_id=? ORDER BY sent_at DESC LIMIT 1').bind(session.userId).first<{sent_at:string}>();
  if (last && Date.now()-Date.parse(last.sent_at)<60000) return c.json({error:'EMAIL_RESEND_COOLDOWN',retryAfterSeconds:Math.ceil((60000-(Date.now()-Date.parse(last.sent_at)))/1000)},429);
  const id=`bind-${crypto.randomUUID()}`; const code=randomNumericCode(6); const now=new Date().toISOString(); const expires=new Date(Date.now()+10*60*1000).toISOString();
  const ciphertext=await encryptEmailAtRest(email,c.env.EMAIL_ENCRYPTION_KEY);
  const sent=await fetch(c.env.MAIL_API_URL,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${c.env.MAIL_API_TOKEN}`},body:JSON.stringify({to:email,subject:'CHANAD email binding verification',text:`Your CHANAD email verification code is ${code}. It expires in 10 minutes.`})});
  if(!sent.ok)return c.json({error:'EMAIL_DELIVERY_FAILED'},502);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE account_recovery_challenges SET consumed_at=? WHERE user_id=? AND purpose='BIND_EMAIL' AND consumed_at IS NULL").bind(now,session.userId),
    c.env.DB.prepare('INSERT INTO account_recovery_challenges (id,user_id,email_code_hash,pending_email_ciphertext,purpose,expires_at,sent_at,created_at) VALUES (?,?,?,?,?,?,?,?)').bind(id,session.userId,await hashPrivateIdentifier(c.env.EMAIL_ENCRYPTION_KEY, `${id}:${code}`),ciphertext,'BIND_EMAIL',expires,now,now)
  ]);
  return c.json({ok:true,challengeId:id,maskedEmail:maskRecoveryEmail(email),expiresAt:expires});
});
app.post('/api/user/security/email/verify', async (c) => {
  const session=await resolveUserSession(c.env.DB,c.req.header('authorization'));
  if(!session)return c.json({error:'UNAUTHORIZED_USER'},401);
  const body=await c.req.json<{challengeId?:string;code?:string}>(); const id=String(body.challengeId||''); const code=String(body.code||'');
  const challenge=await c.env.DB.prepare("SELECT email_code_hash,pending_email_ciphertext,expires_at,failed_attempts,consumed_at FROM account_recovery_challenges WHERE id=? AND user_id=? AND purpose='BIND_EMAIL'").bind(id,session.userId).first<{email_code_hash:string;pending_email_ciphertext:string|null;expires_at:string;failed_attempts:number;consumed_at:string|null}>();
  if(!challenge?.pending_email_ciphertext||challenge.consumed_at||challenge.expires_at<=new Date().toISOString()||Number(challenge.failed_attempts)>=5||!/^\d{6}$/.test(code))return c.json({error:'EMAIL_BIND_CODE_INVALID_OR_EXPIRED'},400);
  if(!constantTimeEqual(await hashPrivateIdentifier(c.env.EMAIL_ENCRYPTION_KEY, `${id}:${code}`),challenge.email_code_hash)){await c.env.DB.prepare('UPDATE account_recovery_challenges SET failed_attempts=failed_attempts+1 WHERE id=? AND user_id=?').bind(id,session.userId).run();return c.json({error:'EMAIL_BIND_CODE_INVALID_OR_EXPIRED'},400);}
  const email=await decryptEmailAtRest(challenge.pending_email_ciphertext,c.env.EMAIL_ENCRYPTION_KEY||'');
  const lookupHash=await hashPrivateIdentifier(c.env.IP_HASH_SECRET,email); const now=new Date().toISOString();
  const done=await c.env.DB.batch([
    c.env.DB.prepare('UPDATE account_recovery_challenges SET consumed_at=? WHERE id=? AND user_id=? AND consumed_at IS NULL AND expires_at>?').bind(now,id,session.userId,now),
    c.env.DB.prepare('UPDATE users SET email=NULL,email_ciphertext=?,email_lookup_hash=?,updated_at=? WHERE id=? AND email IS NULL AND email_ciphertext IS NULL AND EXISTS (SELECT 1 FROM account_recovery_challenges WHERE id=? AND user_id=? AND consumed_at=?)').bind(challenge.pending_email_ciphertext,lookupHash,now,session.userId,id,session.userId,now)
  ]);
  if(Number(done[0]?.meta?.changes||0)!==1||Number(done[1]?.meta?.changes||0)!==1)return c.json({error:'EMAIL_BIND_FINALIZE_FAILED'},409);
  return c.json({ok:true,maskedEmail:maskRecoveryEmail(email),status:'BOUND'});
});
app.get('/api/user/security/email', async (c) => {
  const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const row = await c.env.DB.prepare('SELECT email,email_ciphertext FROM users WHERE id=?').bind(session.userId).first<{email:string|null;email_ciphertext:string|null}>();
  const email = row?.email_ciphertext && c.env.EMAIL_ENCRYPTION_KEY ? await decryptEmailAtRest(row.email_ciphertext,c.env.EMAIL_ENCRYPTION_KEY) : (row?.email || null);
  return c.json({ bound: Boolean(email), maskedEmail: email ? maskRecoveryEmail(email) : null, status: email ? 'BOUND' : 'PENDING_BINDING' });
});
app.get('/api/user/inbox', async (c) => {
  const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const rows = await c.env.DB.prepare('SELECT * FROM inbox_messages WHERE user_id=? ORDER BY created_at DESC LIMIT 100').bind(session.userId).all();
  const unread = await c.env.DB.prepare('SELECT COUNT(*) AS total FROM inbox_messages WHERE user_id=? AND is_read=0').bind(session.userId).first<{ total: number }>();
  return c.json({ messages: rows.results || [], unreadCount: Number(unread?.total || 0) });
});
app.post('/api/user/inbox/read-all', async (c) => {
  const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const result = await c.env.DB.batch([
    c.env.DB.prepare('UPDATE inbox_messages SET is_read=1 WHERE user_id=? AND is_read=0').bind(session.userId),
    c.env.DB.prepare('UPDATE user_notifications SET is_read=1 WHERE user_id=? AND source_inbox_message_id IS NOT NULL AND is_read=0').bind(session.userId)
  ]);
  return c.json({ ok:true, changed:result.reduce((sum,item)=>sum+Number(item.meta?.changes||0),0) });
});
app.post('/api/user/inbox/:messageId/read', async (c) => {
  const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const messageId = c.req.param('messageId');
  const result = await c.env.DB.batch([
    c.env.DB.prepare('UPDATE inbox_messages SET is_read=1 WHERE id=? AND user_id=? AND is_read=0').bind(messageId,session.userId),
    c.env.DB.prepare('UPDATE user_notifications SET is_read=1 WHERE source_inbox_message_id=? AND user_id=? AND is_read=0').bind(messageId,session.userId)
  ]);
  return c.json({ ok: true, changed: result.reduce((sum,item)=>sum+Number(item.meta?.changes||0),0) });
});

// CHANAD 1.1 public feedback intake. No account secrets are requested or stored.
app.post('/api/public/feedback', async (c) => {
  const body = await c.req.json<{ accountContact?: string; problem?: string; contactMethod?: string; contactValue?: string }>();
  const accountContact = String(body.accountContact || '').trim();
  const problem = String(body.problem || '').trim();
  const contactMethod = String(body.contactMethod || '').toUpperCase();
  const contactValue = String(body.contactValue || '').trim();
  if (accountContact.length < 2 || accountContact.length > 160 || problem.length < 5 || problem.length > 2000 || contactValue.length < 2 || contactValue.length > 160 || !['TELEGRAM','PHONE','WHATSAPP'].includes(contactMethod)) return c.json({ error: 'INVALID_FEEDBACK_FIELDS' }, 400);
  // Cloudflare supplies this header at the edge. Persist only a per-window hash, never the raw IP.
  const clientIp = c.req.header('cf-connecting-ip');
  if (clientIp) {
    const windowStart = Math.floor(Date.now() / 600000) * 600000;
    const bucketBytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${clientIp}:${windowStart}`));
    const bucketKey = Array.from(new Uint8Array(bucketBytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const rate = await c.env.DB.prepare(`INSERT INTO customer_feedback_rate_limits (bucket_key,request_count,window_started_at) VALUES (?,1,?)
      ON CONFLICT(bucket_key) DO UPDATE SET request_count=request_count+1 RETURNING request_count`).bind(bucketKey, new Date(windowStart).toISOString()).first<{request_count:number}>();
    if (Number(rate?.request_count || 0) > 5) return c.json({ error: 'FEEDBACK_RATE_LIMITED' }, 429);
    await c.env.DB.prepare('DELETE FROM customer_feedback_rate_limits WHERE window_started_at < ?').bind(new Date(Date.now() - 86400000).toISOString()).run();
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await c.env.DB.prepare("INSERT INTO customer_feedback (id,account_contact,problem,contact_method,contact_value,status,created_at,updated_at) VALUES (?,?,?,?,?,'OPEN',?,?)")
    .bind(id, accountContact, problem, contactMethod, contactValue, now, now).run();
  return c.json({ ok: true, id, message: 'Feedback received' }, 201);
});

// Public customer-support configuration. Destinations are never invented by the client.
app.get('/api/support/config', async (c) => {
  const rows = await c.env.DB.prepare(`SELECT channel_key,display_name,contact_url,is_enabled,service_status FROM support_channels ORDER BY CASE channel_key WHEN 'TELEGRAM' THEN 1 ELSE 2 END`).all();
  return c.json({ channels: rows.results || [], serviceHours: '24/7' });
});

// Public games list (listed & active only)
app.get('/api/games/public', async (c) => {
const categories = await c.env.DB
.prepare('SELECT id, code, name, sort_order FROM game_categories WHERE is_visible = 1 ORDER BY sort_order ASC')
.all();
const games = await c.env.DB
.prepare(
`SELECT g.id, g.code, g.name, g.name_en, g.name_th, g.category_code, g.integration_type, g.icon_url, g.cover_url, g.thumbnail_url, g.description, g.version, g.entry_url, g.is_maintenance, g.is_enabled, g.is_visible, g.release_status, g.is_listed, g.is_recommended, g.sort_order, g.max_multiplier, g.provider_code, g.is_self_owned, g.multiplier_visible, g.provider_style_key, gp.display_name AS provider_name, gp.logo_url AS provider_logo_url, gp.style_key AS provider_style FROM games g LEFT JOIN game_providers gp ON gp.provider_code=g.provider_code LEFT JOIN game_configs gc ON gc.game_id = g.id WHERE g.is_active = 1 AND g.is_enabled = 1 AND g.is_visible = 1 AND g.is_listed = 1 ORDER BY g.sort_order ASC, g.category_code ASC`
)
.all();
return c.json({
categories: categories.results || [],
games: games.results || []
});
});
// Authenticated favorites: the database is the source of truth; duplicate inserts are idempotent.
app.get('/api/user/favorites', async (c) => {
  const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const rows = await c.env.DB.prepare('SELECT game_id FROM user_game_favorites WHERE user_id=? ORDER BY created_at DESC').bind(session.userId).all<{ game_id: string }>();
  return c.json({ favorites: (rows.results || []).map((r) => r.game_id) });
});
app.post('/api/user/favorites/:gameId', async (c) => {
  const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const gameId = c.req.param('gameId');
  const game = await c.env.DB.prepare('SELECT id FROM games WHERE id=? AND is_active=1 AND is_listed=1').bind(gameId).first<{ id: string }>();
  if (!game) return c.json({ error: 'GAME_NOT_FOUND' }, 404);
  await c.env.DB.prepare('INSERT INTO user_game_favorites(user_id,game_id,created_at) VALUES(?,?,?) ON CONFLICT(user_id,game_id) DO NOTHING').bind(session.userId, gameId, new Date().toISOString()).run();
  return c.json({ ok: true, gameId, favorited: true });
});
app.delete('/api/user/favorites/:gameId', async (c) => {
  const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const gameId = c.req.param('gameId');
  await c.env.DB.prepare('DELETE FROM user_game_favorites WHERE user_id=? AND game_id=?').bind(session.userId, gameId).run();
  return c.json({ ok: true, gameId, favorited: false });
});

// Game runtime: the server creates sessions and settles every round. Browser code never chooses an outcome.
app.post('/api/games/:gameCode/sessions', async (c) => {
  if (c.env.ENABLE_REAL_GAME_SETTLEMENT !== 'true') return c.json({ error: 'GAME_SETTLEMENT_DISABLED' }, 503);
  const user = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!user) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const result = await createGameSession(c.env.DB, user.userId, c.req.param('gameCode'));
  let entryOk = false;
  if (result.entryUrl.startsWith('/gamepkg/')) {
    const [, , gc, gv, ...rest] = result.entryUrl.split('/');
    entryOk = Boolean(await c.env.DB.prepare("SELECT 1 x FROM game_files f JOIN game_packages p ON p.game_code=f.game_code AND p.version=f.version WHERE f.game_code=? AND f.version=? AND f.path=? AND p.status IN ('PUBLISHED','ARCHIVED')").bind(gc, gv, rest.join('/')).first());
  } else {
    const assetUrl = new URL(result.entryUrl, c.req.url);
    entryOk = (await c.env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' }))).ok;
  }
  if (!entryOk) {
    await closeGameSession(c.env.DB, result.sessionId, result.sessionToken);
    return c.json({ error: 'GAME_ENTRY_FILE_NOT_FOUND' }, 409);
  }
  return c.json({ ok: true, ...result });
});
app.get('/api/game/sessions/:sessionId/balance', async (c) => {
  const token = c.req.header('x-game-session-token') || '';
  if (!token) return c.json({ error: 'GAME_SESSION_TOKEN_REQUIRED' }, 401);
  const result = await getGameSessionBalance(c.env.DB, c.req.param('sessionId'), token);
  return c.json({ ok: true, ...result });
});
app.post('/api/game/sessions/:sessionId/rounds', async (c) => {
  if (c.env.ENABLE_REAL_GAME_SETTLEMENT !== 'true') return c.json({ error: 'GAME_SETTLEMENT_DISABLED' }, 503);
  const token = c.req.header('x-game-session-token') || '';
  if (!token) return c.json({ error: 'GAME_SESSION_TOKEN_REQUIRED' }, 401);
  const body = await c.req.json<{ betAmount?: number; idempotencyKey?: string; boostEnabled?: boolean }>();
  const result = await placeGameRound(c.env.DB, c.req.param('sessionId'), token, Number(body.betAmount), String(body.idempotencyKey || ''), body.boostEnabled === true);
  return c.json({ ok: true, ...result });
});
app.get('/api/game/sessions/:sessionId/history', async (c) => {
  const token = c.req.header('x-game-session-token') || '';
  if (!token) return c.json({ error: 'GAME_SESSION_TOKEN_REQUIRED' }, 401);
  const result = await getGameSessionHistory(c.env.DB, c.req.param('sessionId'), token, Number(c.req.query('limit') || 20));
  return c.json({ ok: true, ...result });
});
app.get('/api/user/game-records', async (c) => {
  const user = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!user) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const limit = Math.max(1, Math.min(100, Math.floor(Number(c.req.query('limit') || 30))));
  const rows = await c.env.DB.prepare('SELECT id,game_id,bet_amount,payout_amount,net_result,created_at,round_id,game_version FROM game_records WHERE user_id=? ORDER BY created_at DESC LIMIT ?')
    .bind(user.userId, limit).all();
  return c.json({ ok: true, records: rows.results || [] });
});

// Fixed 2.5% turnover rebate. Claim windows are user-scoped and protected by a 15-minute server-side cooldown.
app.get('/api/user/rebate', async (c) => {
  const user = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!user) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const now = new Date();
  const last = await c.env.DB.prepare('SELECT id,created_at FROM rebate_claims WHERE user_id=? ORDER BY created_at DESC LIMIT 1').bind(user.userId).first<{ id:string; created_at:string }>();
  const periodStart = last?.created_at || new Date(now.getTime() - 15 * 60 * 1000).toISOString();
  const turnover = await c.env.DB.prepare('SELECT COALESCE(SUM(bet_amount),0) AS total FROM game_records WHERE user_id=? AND created_at>? AND created_at<=?').bind(user.userId, periodStart, now.toISOString()).first<{ total:number }>();
  const availableAmount = Math.round(Number(turnover?.total || 0) * 2.5) / 100;
  const nextClaimAt = last ? new Date(Date.parse(last.created_at) + 15 * 60 * 1000).toISOString() : null;
  const canClaim = !nextClaimAt || now.getTime() >= Date.parse(nextClaimAt);
  const since30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const [history,total] = await Promise.all([
    c.env.DB.prepare('SELECT id,turnover_amount AS turnover,amount,created_at FROM rebate_claims WHERE user_id=? AND created_at>=? ORDER BY created_at DESC LIMIT 50').bind(user.userId,since30).all(),
    c.env.DB.prepare('SELECT COALESCE(SUM(amount),0) AS total FROM rebate_claims WHERE user_id=? AND created_at>=?').bind(user.userId,since30).first<{total:number}>()
  ]);
  return c.json({ ratePercent:2.5, availableTurnover:Number(turnover?.total || 0), availableAmount, canClaim:canClaim && availableAmount > 0, nextClaimAt, total30Days:Number(total?.total || 0), history:history.results || [] });
});
app.post('/api/user/rebate/claim', async (c) => {
  const user = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!user) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const now = new Date(); const nowIso = now.toISOString();
  const last = await c.env.DB.prepare('SELECT created_at FROM rebate_claims WHERE user_id=? ORDER BY created_at DESC LIMIT 1').bind(user.userId).first<{created_at:string}>();
  const next = last ? Date.parse(last.created_at) + 15 * 60 * 1000 : 0;
  if (now.getTime() < next) return c.json({ error:'REBATE_COOLDOWN', nextClaimAt:new Date(next).toISOString() },429);
  const periodStart = last?.created_at || new Date(now.getTime() - 15 * 60 * 1000).toISOString();
  const turnoverRow = await c.env.DB.prepare('SELECT COALESCE(SUM(bet_amount),0) AS total FROM game_records WHERE user_id=? AND created_at>? AND created_at<=?').bind(user.userId,periodStart,nowIso).first<{total:number}>();
  const turnover = Number(turnoverRow?.total || 0); const amount = Math.round(turnover * 2.5) / 100;
  if (!(turnover > 0) || !(amount > 0)) return c.json({ error:'NO_REBATE_AVAILABLE' },409);
  const claimId = `reb-${crypto.randomUUID()}`; const ledgerIdempotency = `rebate:${user.userId}:${nowIso}`; const cooldownCutoff = new Date(now.getTime() - 15 * 60 * 1000).toISOString();
  try {
    const ledger = await applyLedgerEntry({ db:c.env.DB, userId:user.userId, idempotencyKey:ledgerIdempotency, entryType:'REWARD_CLAIM', amount, referenceType:'REBATE', referenceId:claimId, remark:'Fixed 2.5% turnover rebate',
      guardSql:'NOT EXISTS (SELECT 1 FROM rebate_claims WHERE user_id=? AND created_at>?)', guardValues:[user.userId,cooldownCutoff],
      afterStatements:[c.env.DB.prepare('INSERT OR IGNORE INTO rebate_claims (id,user_id,idempotency_key,period_start,period_end,turnover_amount,rate_percent,amount,ledger_id,created_at) SELECT ?,?,?,?,?,?,2.5,?,?,? WHERE NOT EXISTS (SELECT 1 FROM rebate_claims WHERE user_id=? AND created_at>?)').bind(claimId,user.userId,ledgerIdempotency,periodStart,nowIso,turnover,amount,ledger.ledgerId,nowIso,user.userId,cooldownCutoff)] });
    return c.json({ ok:true, amount, turnover, ratePercent:2.5, ledgerId:ledger.ledgerId });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'REBATE_CLAIM_FAILED';
    if (message === 'BUSINESS_PRECONDITION_FAILED' || message === 'WALLET_VERSION_CONFLICT') return c.json({ error:'REBATE_COOLDOWN' },429);
    console.error('rebate_claim_failed',message); return c.json({ error:'REBATE_CLAIM_FAILED' },500);
  }
});

app.post('/api/game/sessions/:sessionId/close', async (c) => {
  const token = c.req.header('x-game-session-token') || '';
  if (!token) return c.json({ error: 'GAME_SESSION_TOKEN_REQUIRED' }, 401);
  const result = await closeGameSession(c.env.DB, c.req.param('sessionId'), token);
  return c.json({ ok: true, ...result });
});

// Four-digit, short-lived, single-use image CAPTCHA.
app.post('/api/captcha/challenge', async (c) => {
  await c.env.DB.prepare('DELETE FROM captcha_challenges WHERE expires_at<? OR consumed_at IS NOT NULL').bind(new Date().toISOString()).run();
  const bytes = new Uint32Array(1);
  const rejectionLimit = Math.floor(0x100000000 / 10000) * 10000;
  let value = 0;
  do { crypto.getRandomValues(bytes); value = bytes[0]; } while (value >= rejectionLimit);
  const code = String(value % 10000).padStart(4, '0');
  const id = `cap-${crypto.randomUUID()}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 5 * 60 * 1000).toISOString();
  await c.env.DB.prepare('INSERT INTO captcha_challenges (id,answer_hash,expires_at,created_at) VALUES (?,?,?,?)')
    .bind(id, await sha256Hex(code), expiresAt, now.toISOString()).run();
  const styleBytes = new Uint32Array(1); crypto.getRandomValues(styleBytes);
  const style = styleBytes[0] % 2;
  const svg = style === 0
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="64" viewBox="0 0 180 64"><defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#123d46"/><stop offset="1" stop-color="#071d2c"/></linearGradient><pattern id="p" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M0 18L18 0M-4 4L4-4M14 22L22 14" stroke="#b9d8c8" stroke-opacity=".18"/></pattern></defs><rect width="180" height="64" rx="10" fill="url(#bg)"/><rect width="180" height="64" rx="10" fill="url(#p)"/><text x="8" y="43" font-family="Georgia,serif" font-style="italic" font-weight="900" font-size="42" fill="#e7c98d" fill-opacity=".24">CA</text><path d="M4 54Q48 8 91 48T177 13M0 18L180 50" fill="none" stroke="#d6b77b" stroke-opacity=".4"/><text x="100" y="43" text-anchor="middle" font-family="Arial,sans-serif" font-size="29" font-weight="900" letter-spacing="7" fill="#fff2c9" stroke="#23414a" stroke-width=".7" paint-order="stroke">${code}</text></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="64" viewBox="0 0 180 64"><defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#f0d8bd"/><stop offset=".5" stop-color="#9bc9c1"/><stop offset="1" stop-color="#335f69"/></linearGradient><pattern id="p" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="2" fill="#fff" fill-opacity=".25"/><path d="M0 11Q11 0 22 11" fill="none" stroke="#fff" stroke-opacity=".18"/></pattern></defs><rect width="180" height="64" rx="10" fill="url(#bg)"/><rect width="180" height="64" rx="10" fill="url(#p)"/><text x="9" y="44" font-family="Georgia,serif" font-style="italic" font-weight="900" font-size="43" fill="#fff" fill-opacity=".32">CA</text><path d="M0 50L180 8M12 0L150 64M40 64L180 22" stroke="#17434b" stroke-opacity=".35"/><text x="102" y="43" text-anchor="middle" font-family="Trebuchet MS,Arial,sans-serif" font-size="29" font-weight="900" letter-spacing="7" fill="#fff" stroke="#23414a" stroke-width="1" paint-order="stroke">${code}</text></svg>`;
  return c.json({ captchaId: id, imageData: `data:image/svg+xml;base64,${btoa(svg)}`, expiresAt });
});

// CHANAD 1.3 account recovery. Email delivery is deliberately fail-closed until a mail provider is configured.
function maskRecoveryEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(3, Math.min(8, local.length - visible.length)))}@${domain}`;
}
async function encryptEmailAtRest(email: string, secret: string): Promise<string> {
  if (secret.length < 32) throw new Error('EMAIL_ENCRYPTION_KEY_NOT_CONFIGURED');
  const rawKey = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  const key = await crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(email)));
  const packed = new Uint8Array(iv.length + encrypted.length); packed.set(iv); packed.set(encrypted, iv.length);
  return btoa(String.fromCharCode(...packed));
}
async function decryptEmailAtRest(ciphertext: string, secret: string): Promise<string> {
  if (secret.length < 32) throw new Error('EMAIL_ENCRYPTION_KEY_NOT_CONFIGURED');
  const packed = Uint8Array.from(atob(ciphertext), ch => ch.charCodeAt(0));
  const iv = packed.slice(0,12); const encrypted = packed.slice(12);
  const rawKey = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  const key = await crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['decrypt']);
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, encrypted);
  return new TextDecoder().decode(clear);
}
function randomNumericCode(length = 6): string {
  const ceiling = 10 ** length;
  const limit = Math.floor(0x100000000 / ceiling) * ceiling;
  const bytes = new Uint32Array(1);
  let value = 0;
  do { crypto.getRandomValues(bytes); value = bytes[0]; } while (value >= limit);
  return String(value % ceiling).padStart(length, '0');
}
app.post('/api/auth/recovery/start', async (c) => {
  const body = await c.req.json<{ username?: string; captchaId?: string; captchaCode?: string }>();
  const username = String(body.username || '').trim();
  if (!/^[A-Za-z0-9]{9,32}$/.test(username)) return c.json({ error: 'RECOVERY_REQUEST_INVALID' }, 400);
  if (!(await consumeCaptcha(c.env.DB, body.captchaId || '', body.captchaCode || ''))) return c.json({ error: 'CAPTCHA_REQUIRED_OR_INVALID' }, 400);
  const ip = c.req.header('cf-connecting-ip') || 'unknown';
  const ipHash = await hashPrivateIdentifier(c.env.IP_HASH_SECRET, ip);
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const recent = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM account_recovery_challenges WHERE created_at>=? AND user_id IN (SELECT id FROM users WHERE lower(username)=lower(?))').bind(since, username).first<{n:number}>();
  const ipWindow = new Date(Math.floor(Date.now() / 3600000) * 3600000).toISOString();
  await c.env.DB.prepare('INSERT INTO account_recovery_ip_limits (ip_hash,window_start,request_count) VALUES (?,?,1) ON CONFLICT(ip_hash,window_start) DO UPDATE SET request_count=request_count+1').bind(ipHash, ipWindow).run();
  const ipRecent = await c.env.DB.prepare('SELECT request_count AS n FROM account_recovery_ip_limits WHERE ip_hash=? AND window_start=?').bind(ipHash, ipWindow).first<{n:number}>();
  if (Number(recent?.n || 0) >= 3 || Number(ipRecent?.n || 0) > 10) return c.json({ error: 'RECOVERY_RATE_LIMITED' }, 429);
  const user = await c.env.DB.prepare("SELECT id,email,email_ciphertext FROM users WHERE lower(username)=lower(?) AND status='ACTIVE'").bind(username).first<{id:string;email:string|null;email_ciphertext:string|null}>();
  const recoveryEmail = user?.email_ciphertext && c.env.EMAIL_ENCRYPTION_KEY ? await decryptEmailAtRest(user.email_ciphertext,c.env.EMAIL_ENCRYPTION_KEY) : (user?.email || null);
  if (!user || !recoveryEmail) return c.json({ ok: true, message: 'If the account has a bound email, recovery instructions will be sent.' });
  const last = await c.env.DB.prepare('SELECT sent_at FROM account_recovery_challenges WHERE user_id=? ORDER BY sent_at DESC LIMIT 1').bind(user.id).first<{sent_at:string}>();
  if (last && Date.now() - Date.parse(last.sent_at) < 60000) return c.json({ error: 'EMAIL_RESEND_COOLDOWN', retryAfterSeconds: Math.ceil((60000 - (Date.now() - Date.parse(last.sent_at))) / 1000) }, 429);
  if (!c.env.EMAIL_ENCRYPTION_KEY || c.env.EMAIL_ENCRYPTION_KEY.length < 32) return c.json({ error: 'EMAIL_ENCRYPTION_NOT_CONFIGURED' }, 503);
  if (!c.env.MAIL_API_URL || !c.env.MAIL_API_TOKEN || !c.env.MAIL_API_URL.startsWith('https://')) return c.json({ error: 'EMAIL_SERVICE_NOT_CONFIGURED', maskedEmail: maskRecoveryEmail(recoveryEmail) }, 503);
  const code = randomNumericCode(6);
  const now = new Date().toISOString();
  const challengeId = `rcv-${crypto.randomUUID()}`;
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const mailResponse = await fetch(c.env.MAIL_API_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.env.MAIL_API_TOKEN}` }, body: JSON.stringify({ to: recoveryEmail, subject: 'CHANAD account recovery code', text: `Your CHANAD verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.` }) });
  if (!mailResponse.ok) return c.json({ error: 'EMAIL_DELIVERY_FAILED' }, 502);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE account_recovery_challenges SET consumed_at=? WHERE user_id=? AND purpose='RECOVERY' AND consumed_at IS NULL").bind(now,user.id),
    c.env.DB.prepare('INSERT INTO account_recovery_challenges (id,user_id,email_code_hash,expires_at,sent_at,created_at) VALUES (?,?,?,?,?,?)')
      .bind(challengeId, user.id, await hashPrivateIdentifier(c.env.EMAIL_ENCRYPTION_KEY, `${challengeId}:${code}`), expiresAt, now, now)
  ]);
  return c.json({ ok: true, challengeId, maskedEmail: maskRecoveryEmail(recoveryEmail), expiresAt, message: 'If the account has a bound email, recovery instructions will be sent.' });
});
app.post('/api/auth/recovery/verify-email', async (c) => {
  const body = await c.req.json<{ challengeId?: string; code?: string }>();
  const challengeId = String(body.challengeId || '');
  const code = String(body.code || '');
  const row = await c.env.DB.prepare("SELECT id,email_code_hash,expires_at,failed_attempts,consumed_at,email_verified_at FROM account_recovery_challenges WHERE id=? AND purpose='RECOVERY'").bind(challengeId).first<{id:string;email_code_hash:string;expires_at:string;failed_attempts:number;consumed_at:string|null;email_verified_at:string|null}>();
  if (!row || row.consumed_at || row.expires_at <= new Date().toISOString() || row.email_verified_at || Number(row.failed_attempts)>=5 || !/^\d{6}$/.test(code)) return c.json({ error: 'RECOVERY_CODE_INVALID_OR_EXPIRED' }, 400);
  const valid = constantTimeEqual(await hashPrivateIdentifier(c.env.EMAIL_ENCRYPTION_KEY, `${challengeId}:${code}`), row.email_code_hash);
  if (!valid) { await c.env.DB.prepare('UPDATE account_recovery_challenges SET failed_attempts=failed_attempts+1 WHERE id=?').bind(challengeId).run(); return c.json({ error: 'RECOVERY_CODE_INVALID_OR_EXPIRED' }, 400); }
  const verified = await c.env.DB.prepare('UPDATE account_recovery_challenges SET email_verified_at=? WHERE id=? AND email_verified_at IS NULL AND consumed_at IS NULL AND expires_at>?')
    .bind(new Date().toISOString(),challengeId,new Date().toISOString()).run();
  if (Number(verified.meta?.changes || 0) !== 1) return c.json({ error: 'RECOVERY_CODE_INVALID_OR_EXPIRED' }, 409);
  return c.json({ ok: true, nextStep: 'TRADE_PASSWORD' });
});
app.post('/api/auth/recovery/verify-trade-password', async (c) => {
  const body = await c.req.json<{ challengeId?: string; tradePassword?: string }>();
  const row = await c.env.DB.prepare('SELECT user_id,expires_at,email_verified_at,trade_verified_at,consumed_at FROM account_recovery_challenges WHERE id=?').bind(String(body.challengeId || '')).first<{user_id:string;expires_at:string;email_verified_at:string|null;trade_verified_at:string|null;consumed_at:string|null}>();
  if (!row || !row.email_verified_at || row.trade_verified_at || row.consumed_at || row.expires_at <= new Date().toISOString()) return c.json({ error: 'RECOVERY_FLOW_INVALID_OR_EXPIRED' }, 400);
  if (!(await verifyTradePassword(c.env.DB, row.user_id, String(body.tradePassword || '')))) return c.json({ error: 'TRADE_PASSWORD_INVALID' }, 401);
  const verified = await c.env.DB.prepare('UPDATE account_recovery_challenges SET trade_verified_at=? WHERE id=? AND trade_verified_at IS NULL AND consumed_at IS NULL AND email_verified_at IS NOT NULL AND expires_at>?')
    .bind(new Date().toISOString(),String(body.challengeId),new Date().toISOString()).run();
  if (Number(verified.meta?.changes || 0) !== 1) return c.json({ error: 'RECOVERY_FLOW_INVALID_OR_EXPIRED' }, 409);
  return c.json({ ok: true, nextStep: 'RESET_PASSWORD' });
});
app.post('/api/auth/recovery/reset-password', async (c) => {
  const body = await c.req.json<{ challengeId?: string; password?: string; confirmPassword?: string }>();
  const password = String(body.password || '');
  if (password !== String(body.confirmPassword || '') || !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d]{9,128}$/.test(password)) return c.json({ error: 'PASSWORD_CONFIRMATION_OR_POLICY_FAILED' }, 400);
  const row = await c.env.DB.prepare('SELECT user_id,expires_at,email_verified_at,trade_verified_at,consumed_at FROM account_recovery_challenges WHERE id=?').bind(String(body.challengeId || '')).first<{user_id:string;expires_at:string;email_verified_at:string|null;trade_verified_at:string|null;consumed_at:string|null}>();
  if (!row || !row.email_verified_at || !row.trade_verified_at || row.consumed_at || row.expires_at <= new Date().toISOString()) return c.json({ error: 'RECOVERY_FLOW_INVALID_OR_EXPIRED' }, 400);
  const now = new Date().toISOString();
  const hash = await hashSecretForStorage(password);
  const finalized = await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE account_recovery_challenges SET consumed_at=?
      WHERE id=? AND user_id=? AND email_verified_at IS NOT NULL AND trade_verified_at IS NOT NULL AND consumed_at IS NULL AND expires_at>?`)
      .bind(now,String(body.challengeId),row.user_id,now),
    c.env.DB.prepare(`UPDATE users SET password_hash=?,updated_at=? WHERE id=? AND EXISTS
      (SELECT 1 FROM account_recovery_challenges WHERE id=? AND consumed_at=? AND trade_verified_at IS NOT NULL)`)
      .bind(hash,now,row.user_id,String(body.challengeId),now),
    c.env.DB.prepare(`DELETE FROM user_sessions WHERE user_id=? AND EXISTS
      (SELECT 1 FROM account_recovery_challenges WHERE id=? AND consumed_at=? AND trade_verified_at IS NOT NULL)`)
      .bind(row.user_id,String(body.challengeId),now)
  ]);
  if (Number(finalized[0]?.meta?.changes || 0) !== 1 || Number(finalized[1]?.meta?.changes || 0) !== 1) return c.json({ error: 'RECOVERY_FLOW_INVALID_OR_EXPIRED' }, 409);
  const session = await issueUserSession(c.env.DB, row.user_id);
  const user = await c.env.DB.prepare('SELECT username,vip_level FROM users WHERE id=?').bind(row.user_id).first<{username:string;vip_level:number}>();
  return c.json({ ok: true, token: session.token, expiresAt: session.expiresAt, user: { username: user?.username, vipLevel: user?.vip_level } });
});

async function allowTelegramChallengeIssue(db: D1Database, ipHash: string) {
  const windowMs = 15 * 60 * 1000;
  const start = new Date(Math.floor(Date.now()/windowMs)*windowMs).toISOString();
  await db.prepare(`INSERT INTO telegram_login_ip_limits(ip_hash,window_start,request_count) VALUES(?,?,1)
    ON CONFLICT(ip_hash,window_start) DO UPDATE SET request_count=request_count+1`).bind(ipHash,start).run();
  const row = await db.prepare('SELECT request_count FROM telegram_login_ip_limits WHERE ip_hash=? AND window_start=?').bind(ipHash,start).first<{request_count:number}>();
  return Number(row?.request_count || 0) <= 10;
}

// Telegram member login: short-lived one-time deep-link challenge, completed only by the signed Bot webhook.
app.get('/api/auth/telegram/config', async (c) => c.json({ enabled: Boolean(c.env.FRONTEND_BOT_USERNAME && c.env.FRONTEND_BOT_TOKEN && c.env.FRONTEND_BOT_WEBHOOK_SECRET), botUsername: c.env.FRONTEND_BOT_USERNAME || null }));
app.get('/api/user/security/overview', async (c) => {
  const session = await resolveUserSession(c.env.DB,c.req.header('authorization'));
  if (!session) return c.json({error:'UNAUTHORIZED_USER'},401);
  const db = c.env.DB; const uid = session.userId;
  const [prof,sec,bank,usr,tg,ses] = await Promise.all([
    db.prepare('SELECT bound_name,phone FROM user_profiles WHERE user_id=?').bind(uid).first<{bound_name:string|null;phone:string|null}>(),
    db.prepare('SELECT trade_password_hash FROM user_security WHERE user_id=?').bind(uid).first<{trade_password_hash:string|null}>(),
    db.prepare('SELECT COUNT(*) AS n FROM user_payment_accounts WHERE user_id=?').bind(uid).first<{n:number}>(),
    db.prepare('SELECT email,email_ciphertext FROM users WHERE id=?').bind(uid).first<{email:string|null;email_ciphertext:string|null}>(),
    db.prepare('SELECT 1 AS x FROM telegram_user_links WHERE user_id=?').bind(uid).first(),
    db.prepare('SELECT created_at FROM user_sessions WHERE user_id=? ORDER BY created_at DESC LIMIT 2').bind(uid).all<{created_at:string}>()
  ]);
  const flags = {
    loginPassword: true,
    profile: Boolean(prof?.bound_name),
    tradePin: Boolean(sec?.trade_password_hash),
    bankCard: Number(bank?.n || 0) > 0,
    recovery: Boolean(usr?.email || usr?.email_ciphertext || tg)
  };
  const score = Object.values(flags).filter(Boolean).length * 20;
  const rows = ses.results || [];
  const lastLoginAt = rows.length > 1 ? rows[1].created_at : (rows[0]?.created_at || null);
  return c.json({ score, level: score >= 80 ? 'HIGH' : score >= 40 ? 'MEDIUM' : 'LOW', flags, lastLoginAt });
});
app.get('/api/user/security/telegram', async (c) => {
  const session = await resolveUserSession(c.env.DB,c.req.header('authorization'));
  if (!session) return c.json({error:'UNAUTHORIZED_USER'},401);
  const link = await c.env.DB.prepare('SELECT telegram_username,linked_at FROM telegram_user_links WHERE user_id=?').bind(session.userId).first<{telegram_username:string|null;linked_at:string}>();
  return c.json({linked:Boolean(link),telegramUsername:link?.telegram_username || null,linkedAt:link?.linked_at || null});
});
app.post('/api/user/security/telegram/challenge', async (c) => {
  const session = await resolveUserSession(c.env.DB,c.req.header('authorization'));
  if (!session) return c.json({error:'UNAUTHORIZED_USER'},401);
  if (!c.env.FRONTEND_BOT_USERNAME || !(c.env.FRONTEND_BOT_TOKEN) || !(c.env.FRONTEND_BOT_WEBHOOK_SECRET)) return c.json({error:'TELEGRAM_LOGIN_NOT_CONFIGURED'},503);
  const ip = c.req.header('cf-connecting-ip') || 'unknown';
  const ipHash = await hashPrivateIdentifier(c.env.IP_HASH_SECRET,ip);
  if (!await allowTelegramChallengeIssue(c.env.DB,ipHash)) return c.json({error:'TELEGRAM_LOGIN_RATE_LIMITED'},429);
  const existing = await c.env.DB.prepare('SELECT telegram_user_id FROM telegram_user_links WHERE user_id=?').bind(session.userId).first();
  if (existing) return c.json({error:'TELEGRAM_ALREADY_BOUND'},409);
  const raw = Array.from(crypto.getRandomValues(new Uint8Array(24))).map((b)=>b.toString(16).padStart(2,'0')).join('');
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now()+10*60*1000).toISOString();
  await c.env.DB.prepare(`INSERT INTO telegram_login_challenges(id,challenge_hash,status,purpose,user_id,expires_at,created_at) VALUES(?,?,'PENDING','BIND',?,?,?)`)
    .bind(`tgb-${crypto.randomUUID()}`,await sha256Hex(raw),session.userId,expiresAt,now).run();
  return c.json({startUrl:`https://t.me/${c.env.FRONTEND_BOT_USERNAME}?start=auth_${raw}`,expiresAt});
});

app.post('/api/auth/telegram/miniapp', async (c) => {
  const body = await c.req.json<{initData?:string}>().catch(()=>({} as {initData?:string}));
  const botToken = c.env.FRONTEND_BOT_TOKEN;
  if (!botToken) return c.json({error:'TELEGRAM_LOGIN_NOT_CONFIGURED'},503);
  const verified = await verifyTelegramWebAppInitData(body.initData || '',botToken,300);
  if (!verified) return c.json({error:'INVALID_TELEGRAM_INIT_DATA'},401);
  const now = new Date().toISOString();
  const initHash = await sha256Hex(body.initData || '');
  try {
    await c.env.DB.prepare('INSERT INTO telegram_initdata_replays(initdata_hash,auth_date,expires_at,created_at) VALUES(?,?,?,?)')
      .bind(initHash,Number(new URLSearchParams(body.initData || '').get('auth_date')),new Date(Date.now()+5*60*1000).toISOString(),now).run();
  } catch { return c.json({error:'TELEGRAM_INIT_DATA_REPLAYED'},409); }
  const telegramId = String(verified.id);
  const miniStartParam = new URLSearchParams(body.initData || '').get('start_param') || '';
  let inviterId: string | null = null;
  if (/^[A-Za-z0-9]{8}$/.test(miniStartParam)) inviterId = (await c.env.DB.prepare('SELECT user_id FROM referral_codes WHERE code=?').bind(miniStartParam.toUpperCase()).first<{user_id:string}>())?.user_id || null;
  let link = await c.env.DB.prepare(`SELECT l.user_id,u.username,u.status FROM telegram_user_links l JOIN users u ON u.id=l.user_id WHERE l.telegram_user_id=?`).bind(telegramId).first<{user_id:string;username:string;status:string}>();
  let created = false;
  if (!link) {
    let username = '';
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    for (let attempt=0;attempt<20;attempt++) {
      const bytes = crypto.getRandomValues(new Uint8Array(9));
      username = Array.from(bytes).map((b)=>alphabet[b % alphabet.length]).join('');
      if (!await c.env.DB.prepare('SELECT id FROM users WHERE lower(username)=lower(?)').bind(username).first()) break;
      username = '';
    }
    if (!username) return c.json({error:'TELEGRAM_USERNAME_GENERATION_FAILED'},503);
    const userId = `usr-${crypto.randomUUID()}`;
    const randomPassword = Array.from(crypto.getRandomValues(new Uint8Array(24))).map((b)=>b.toString(16).padStart(2,'0')).join('');
    const passwordHash = await hashSecretForStorage(randomPassword);
    const ownReferralCode = await generateReferralCode(c.env.DB);
    if (!ownReferralCode) return c.json({error:'REFERRAL_CODE_GENERATION_FAILED'},503);
    await c.env.DB.batch([
      c.env.DB.prepare(`INSERT INTO users(id,username,password_hash,status,vip_level,created_at,updated_at,telegram_password_setup_required) VALUES(?,?,?,'ACTIVE',0,?,?,1)`).bind(userId,username,passwordHash,now,now),
      c.env.DB.prepare(`INSERT INTO user_profiles(user_id,nickname,bound_name,avatar_id,unread_messages_count,updated_at) VALUES(?,?,NULL,'avatar-01',0,?)`).bind(userId,username,now),
      c.env.DB.prepare(`INSERT INTO wallet_accounts(user_id,currency,available_balance,frozen_balance,version,updated_at) VALUES(?,'THB',0,0,1,?)`).bind(userId,now),
      c.env.DB.prepare(`INSERT INTO user_security(user_id,trade_password_hash,failed_login_attempts,locked_until,updated_at) VALUES(?,NULL,0,NULL,?)`).bind(userId,now),
      c.env.DB.prepare(`INSERT INTO referral_codes(user_id,code,created_at) VALUES(?,?,?)`).bind(userId,ownReferralCode,now),
      ...(inviterId ? [c.env.DB.prepare(`INSERT INTO referral_bindings(invitee_id,inviter_id,bound_at) VALUES(?,?,?)`).bind(userId,inviterId,now)] : []),
      c.env.DB.prepare(`INSERT INTO telegram_user_links(telegram_user_id,user_id,telegram_username,first_name,linked_at,last_seen_at) VALUES(?,?,?,?,?,?)`).bind(telegramId,userId,verified.username || null,verified.first_name || null,now,now)
    ]);
    link = {user_id:userId,username,status:'ACTIVE'}; created = true;
  } else {
    await c.env.DB.prepare('UPDATE telegram_user_links SET telegram_username=?,first_name=?,last_seen_at=? WHERE telegram_user_id=?')
      .bind(verified.username || null,verified.first_name || null,now,telegramId).run();
  }
  if (link.status !== 'ACTIVE') return c.json({error:'ACCOUNT_UNAVAILABLE'},403);
  if (created) await sendFrontendRegistrationGuide(c.env,telegramId,link.username,new URL(c.req.url).origin);
  const session = await issueUserSession(c.env.DB,link.user_id);
  const user = await c.env.DB.prepare('SELECT vip_level,telegram_password_setup_required FROM users WHERE id=?').bind(link.user_id).first<{vip_level:number;telegram_password_setup_required:number}>();
  return c.json({ok:true,token:session.token,expiresAt:session.expiresAt,user:{username:link.username,vipLevel:user?.vip_level},passwordSetupRequired:Boolean(user?.telegram_password_setup_required),registered:created});
});

app.post('/api/auth/telegram/challenge', async (c) => {
  if (!c.env.FRONTEND_BOT_USERNAME || !(c.env.FRONTEND_BOT_TOKEN) || !(c.env.FRONTEND_BOT_WEBHOOK_SECRET)) return c.json({ error: 'TELEGRAM_LOGIN_NOT_CONFIGURED' }, 503);
  const ip = c.req.header('cf-connecting-ip') || 'unknown';
  const ipHash = await hashPrivateIdentifier(c.env.IP_HASH_SECRET,ip);
  if (!await allowTelegramChallengeIssue(c.env.DB,ipHash)) return c.json({error:'TELEGRAM_LOGIN_RATE_LIMITED'},429);
  const raw = Array.from(crypto.getRandomValues(new Uint8Array(24))).map((b) => b.toString(16).padStart(2,'0')).join('');
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  await c.env.DB.prepare(`INSERT INTO telegram_login_challenges(id,challenge_hash,status,expires_at,created_at) VALUES(?,?,'PENDING',?,?)`)
    .bind(`tgc-${crypto.randomUUID()}`, await sha256Hex(raw), expiresAt, now).run();
  return c.json({ startUrl: `https://t.me/${c.env.FRONTEND_BOT_USERNAME}?start=auth_${raw}`, expiresAt });
});
app.post('/api/auth/telegram/poll', async (c) => {
  const body = await c.req.json<{ challenge?: string }>().catch(() => ({} as { challenge?: string }));
  if (!/^[a-f0-9]{48}$/.test(body.challenge || '')) return c.json({ error: 'INVALID_TELEGRAM_CHALLENGE' }, 400);
  const hash = await sha256Hex(body.challenge!);
  const now = new Date().toISOString();
  const row = await c.env.DB.prepare(`SELECT id,status,user_id,expires_at,purpose FROM telegram_login_challenges WHERE challenge_hash=?`).bind(hash).first<{id:string;status:string;user_id:string|null;expires_at:string;purpose:string}>();
  if (!row) return c.json({ error: 'TELEGRAM_CHALLENGE_NOT_FOUND' }, 404);
  if (row.status === 'PENDING' && row.expires_at <= now) {
    await c.env.DB.prepare(`UPDATE telegram_login_challenges SET status='EXPIRED' WHERE id=? AND status='PENDING'`).bind(row.id).run();
    return c.json({ status: 'EXPIRED' });
  }
  if (row.purpose === 'BIND') return c.json({ status: row.status, bound: row.status === 'COMPLETED' });
  if (row.status !== 'COMPLETED' || !row.user_id) return c.json({ status: row.status });
  const consumed = await c.env.DB.prepare(`UPDATE telegram_login_challenges SET status='CONSUMED',consumed_at=? WHERE id=? AND status='COMPLETED' AND consumed_at IS NULL AND expires_at>?`).bind(now,row.id,now).run();
  if (Number(consumed.meta?.changes || 0) !== 1) return c.json({ error: 'TELEGRAM_CHALLENGE_ALREADY_USED' }, 409);
  const active = await c.env.DB.prepare(`SELECT id,status FROM users WHERE id=?`).bind(row.user_id).first<{id:string;status:string}>();
  if (!active || active.status !== 'ACTIVE') return c.json({ error: 'ACCOUNT_UNAVAILABLE' }, 403);
  const session = await issueUserSession(c.env.DB, row.user_id);
  const user = await c.env.DB.prepare(`SELECT username,vip_level,telegram_password_setup_required FROM users WHERE id=?`).bind(row.user_id).first<{username:string;vip_level:number;telegram_password_setup_required:number}>();
  return c.json({ status: 'COMPLETED', token: session.token, expiresAt: session.expiresAt, user: { username: user?.username, vipLevel: user?.vip_level }, passwordSetupRequired: Boolean(user?.telegram_password_setup_required) });
});

// User registration
app.post('/api/auth/register', async (c) => {
const body = await c.req.json<{ username?: string; password?: string; email?: string; inviteCode?: string; captchaId?: string; captchaCode?: string }>();
const registrationIp = c.req.header('cf-connecting-ip') || 'unknown';
const registrationIpHash = await hashPrivateIdentifier(c.env.IP_HASH_SECRET, registrationIp);
const registrationWindow = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const registrationAttempts = await c.env.DB.prepare('SELECT COUNT(*) AS total FROM auth_registration_attempts WHERE ip_hash=? AND created_at>=?')
  .bind(registrationIpHash, registrationWindow).first<{ total: number }>();
if (Number(registrationAttempts?.total || 0) >= 5) return c.json({ error: 'REGISTRATION_RATE_LIMITED' }, 429);
await c.env.DB.prepare('INSERT INTO auth_registration_attempts (id,ip_hash,created_at) VALUES (?,?,?)')
  .bind(`reg-${crypto.randomUUID()}`, registrationIpHash, new Date().toISOString()).run();
const captchaRequired = Number(registrationAttempts?.total || 0) >= 2;
if (captchaRequired && !(await consumeCaptcha(c.env.DB, body.captchaId || '', body.captchaCode || ''))) return c.json({ error: 'CAPTCHA_REQUIRED_OR_INVALID', captchaRequired: true }, 400);
const username = (body.username || '').trim();
const password = body.password || '';
const email = String(body.email || '').trim().toLowerCase();
const inviteCode = String(body.inviteCode || '').trim().toUpperCase();
if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d]{9,32}$/.test(username) || !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d]{9,128}$/.test(password)) return c.json({ error: 'USERNAME_OR_PASSWORD_POLICY_FAILED' }, 400);
if (email && !/^[A-Za-z0-9._%+-]+@(gmail\.com|yahoo\.(com|co\.th)|outlook\.com|hotmail\.com|live\.com|icloud\.com|me\.com|proton\.me|protonmail\.com)$/i.test(email)) return c.json({ error: 'INVALID_OR_UNSUPPORTED_EMAIL' }, 400);
if (inviteCode && !/^[A-Z0-9]{8}$/.test(inviteCode)) return c.json({ error: 'INVALID_INVITE_CODE_FORMAT' }, 400);
let inviterId: string | null = null;
if (inviteCode) { const inviter = await c.env.DB.prepare('SELECT user_id FROM referral_codes WHERE code=?').bind(inviteCode).first<{ user_id: string }>(); if (!inviter) return c.json({ error: 'INVITE_CODE_NOT_FOUND' }, 404); inviterId = inviter.user_id; }
let emailLookupHash: string | null = null;
let emailCiphertext: string | null = null;
if (email) {
  if (!c.env.EMAIL_ENCRYPTION_KEY || c.env.EMAIL_ENCRYPTION_KEY.length < 32) return c.json({ error: 'EMAIL_ENCRYPTION_NOT_CONFIGURED' }, 503);
  emailLookupHash = await hashPrivateIdentifier(c.env.EMAIL_ENCRYPTION_KEY, `lookup:${email}`);
  emailCiphertext = await encryptEmailAtRest(email, c.env.EMAIL_ENCRYPTION_KEY);
  const emailExists = await c.env.DB.prepare('SELECT id FROM users WHERE email_lookup_hash=? OR lower(email)=lower(?)').bind(emailLookupHash,email).first();
  if (emailExists) return c.json({ error: 'EMAIL_ALREADY_EXISTS' }, 409);
}
const existing = await c.env.DB.prepare('SELECT id FROM users WHERE lower(username) = lower(?)').bind(username).first();
if (existing) {
return c.json({ error: 'USERNAME_ALREADY_EXISTS' }, 409);
}
const userId = `usr-${crypto.randomUUID()}`;
const now = new Date().toISOString();
const passwordHash = await hashSecretForStorage(password);
const ownReferralCode = await generateReferralCode(c.env.DB);
if (!ownReferralCode) return c.json({error:'REFERRAL_CODE_GENERATION_FAILED'},503);
await c.env.DB.batch([
c.env.DB
.prepare('INSERT INTO users (id, username, password_hash, email, email_ciphertext, email_lookup_hash, status, vip_level, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?, ?, 0, ?, ?)')
.bind(userId, username, passwordHash, emailCiphertext, emailLookupHash, 'ACTIVE', now, now),
c.env.DB
.prepare('INSERT INTO user_profiles (user_id, nickname, bound_name, avatar_id, unread_messages_count, updated_at) VALUES (?, ?, ?, ?, 1, ?)')
.bind(userId, username, null, 'avatar-01', now),
c.env.DB
.prepare('INSERT INTO wallet_accounts (user_id, currency, available_balance, frozen_balance, version, updated_at) VALUES (?, ?, 0.0, 0.0, 1, ?)')
.bind(userId, 'THB', now),
c.env.DB.prepare('INSERT INTO user_security (user_id,trade_password_hash,failed_login_attempts,locked_until,updated_at) VALUES (?,NULL,0,NULL,?)').bind(userId,now),
c.env.DB.prepare('INSERT INTO referral_codes (user_id,code,created_at) VALUES (?,?,?)').bind(userId,ownReferralCode,now),
c.env.DB
.prepare('INSERT INTO user_notifications (id, user_id, title, body, category, is_read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)')
.bind(`ntf-${crypto.randomUUID()}`, userId, 'ยินดีต้อนรับสู่ CHANAD', 'สร้างบัญชีของคุณสำเร็จแล้ว กรุณาตั้งรหัส PIN ธุรกรรมและผูกบัญชีรับเงินของคุณในศูนย์ความปลอดภัย', 'SYSTEM', now),
...(inviterId ? [c.env.DB.prepare('INSERT INTO referral_bindings (invitee_id,inviter_id,bound_at) VALUES (?,?,?)').bind(userId, inviterId, now)] : [])
]);
const session = await issueUserSession(c.env.DB, userId);
return c.json({
ok: true,
token: session.token,
expiresAt: session.expiresAt,
user: { id: userId, username, vipLevel: 0 }
});
});
// User login & logout
app.post('/api/auth/login', async (c) => {
const body = await c.req.json<{ username?: string; password?: string; captchaId?: string; captchaCode?: string }>();
if (!body.username || !body.password) return c.json({ error: 'CREDENTIALS_REQUIRED' }, 400);
const username = body.username.trim();
const ip = c.req.header('cf-connecting-ip') || 'unknown';
const [usernameHash, ipHash] = await Promise.all([hashPrivateIdentifier(c.env.IP_HASH_SECRET, username.toLowerCase()), hashPrivateIdentifier(c.env.IP_HASH_SECRET, ip)]);
const device = c.req.header('x-device-id') || '';
const deviceHash = device ? await hashPrivateIdentifier(c.env.IP_HASH_SECRET, device) : null;
const [loginAttemptLimit, loginLockMinutes] = await Promise.all([
  getRiskSetting(c.env.DB, 'login_attempt_limit', 5),
  getRiskSetting(c.env.DB, 'login_lock_minutes', 15)
]);
const cutoff = new Date(Date.now() - Math.max(1, Math.min(120, loginLockMinutes)) * 60 * 1000).toISOString();
const [ipAttempts, userAttempts] = await Promise.all([
  c.env.DB.prepare('SELECT COUNT(*) AS total FROM auth_login_attempts WHERE ip_hash=? AND success=0 AND created_at>=?').bind(ipHash, cutoff).first<{ total: number }>(),
  c.env.DB.prepare('SELECT COUNT(*) AS total FROM auth_login_attempts WHERE username_hash=? AND ip_hash=? AND success=0 AND created_at>=?').bind(usernameHash, ipHash, cutoff).first<{ total: number }>()
]);
if (Number(ipAttempts?.total || 0) >= loginAttemptLimit * 2 || Number(userAttempts?.total || 0) >= loginAttemptLimit * 2) return c.json({ error: 'LOGIN_RATE_LIMITED', retryAfterSeconds: 900 }, 429);
const captchaRequired = Math.max(Number(ipAttempts?.total || 0), Number(userAttempts?.total || 0)) >= 4;
if (captchaRequired && !(await consumeCaptcha(c.env.DB, body.captchaId || '', body.captchaCode || ''))) {
  return c.json({ error: 'CAPTCHA_REQUIRED_OR_INVALID', captchaRequired: true }, 400);
}
const user = await c.env.DB.prepare('SELECT id,username,password_hash,vip_level,status FROM users WHERE lower(username)=lower(?)')
.bind(username).first<{ id: string; username: string; password_hash: string; vip_level: number; status: string }>();
const now = new Date().toISOString();
if (!user || user.status !== 'ACTIVE') {
  await hashSecretForStorage(body.password);
  await c.env.DB.prepare('INSERT INTO auth_login_attempts (id,username_hash,ip_hash,device_hash,success,created_at) VALUES (?,?,?,?,0,?)')
    .bind(`lat-${crypto.randomUUID()}`, usernameHash, ipHash, deviceHash, now).run();
  return c.json({ error: 'INVALID_CREDENTIALS', captchaRequired }, 401);
}
const security = await c.env.DB.prepare('SELECT failed_login_attempts,locked_until FROM user_security WHERE user_id=?')
.bind(user.id).first<{ failed_login_attempts: number; locked_until: string | null }>();
if (security?.locked_until && security.locked_until > now) {
  const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(security.locked_until) - Date.now()) / 1000));
  return c.json({ error: 'ACCOUNT_TEMPORARILY_LOCKED', retryAfterSeconds }, 423);
}
const priorFailures = security?.locked_until && security.locked_until <= now ? 0 : Number(security?.failed_login_attempts || 0);
const valid = await verifyPasswordOrPin(body.password, user.password_hash);
await c.env.DB.prepare('INSERT INTO auth_login_attempts (id,username_hash,ip_hash,device_hash,success,created_at) VALUES (?,?,?,?,?,?)')
.bind(`lat-${crypto.randomUUID()}`, usernameHash, ipHash, deviceHash, valid ? 1 : 0, now).run();
if (!valid) {
  const failures = priorFailures + 1;
  const lockUntil = calculateAccountLockUntil(failures, loginAttemptLimit, loginLockMinutes);
  await c.env.DB.prepare(`INSERT INTO user_security (user_id,trade_password_hash,failed_login_attempts,locked_until,updated_at)
    VALUES (?,NULL,?,?,?) ON CONFLICT(user_id) DO UPDATE SET
      failed_login_attempts=excluded.failed_login_attempts,
      locked_until=CASE WHEN excluded.locked_until IS NOT NULL THEN excluded.locked_until ELSE NULL END,
      updated_at=excluded.updated_at`)
    .bind(user.id, failures, lockUntil, now).run();
  if (failures >= 5) await c.env.DB.prepare(`INSERT INTO risk_events (id,user_id,event_type,severity,ip_hash,device_hash,details_json,status,created_at)
    VALUES (?,?,?,?,?,?,?,'OPEN',?)`).bind(`risk-${crypto.randomUUID()}`, user.id, 'LOGIN_FAILURES', failures >= 10 ? 'HIGH' : 'MEDIUM', ipHash, deviceHash, JSON.stringify({ failures }), now).run();
  return c.json({ error: 'INVALID_CREDENTIALS', captchaRequired: failures >= loginAttemptLimit - 1, ...(lockUntil ? { accountLocked: true, retryAfterSeconds: Math.ceil((Date.parse(lockUntil) - Date.now()) / 1000) } : {}) }, 401);
}
await c.env.DB.prepare('INSERT INTO user_security (user_id,trade_password_hash,failed_login_attempts,locked_until,updated_at) VALUES (?,NULL,0,NULL,?) ON CONFLICT(user_id) DO UPDATE SET failed_login_attempts=0,locked_until=NULL,updated_at=excluded.updated_at')
.bind(user.id, now).run();
if (user.password_hash.startsWith('sha256:')) {
  const upgradedHash = await hashSecretForStorage(body.password);
  await c.env.DB.prepare('UPDATE users SET password_hash=?,updated_at=? WHERE id=?').bind(upgradedHash, now, user.id).run();
}
const session = await issueUserSession(c.env.DB, user.id);
return c.json({ ok: true, token: session.token, expiresAt: session.expiresAt, user: { id: user.id, username: user.username, vipLevel: user.vip_level } });
});
app.post('/api/auth/logout', async (c) => {
const auth = c.req.header('authorization');
if (auth && auth.toLowerCase().startsWith('bearer ')) {
const hash = await sha256Hex(auth.slice(7).trim());
await c.env.DB.prepare('DELETE FROM user_sessions WHERE token_hash = ?').bind(hash).run();
}
return c.json({ ok: true });
});
// Admin login is the fixed-password endpoint registered by registerV9Routes().
app.post('/api/admin/auth/logout', async (c) => {
const auth = c.req.header('authorization');
if (auth && auth.toLowerCase().startsWith('bearer ')) {
const hash = await sha256Hex(auth.slice(7).trim());
await c.env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(hash).run();
}
return c.json({ ok: true });
});
// Authenticated user bootstrap
app.get('/api/bootstrap', async (c) => {
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) {
return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
}
const userId = session.userId;
await syncVipLevel(c.env.DB, userId);
const profile = await c.env.DB
.prepare(
`SELECT u.id, u.username, u.vip_level, p.nickname, p.bound_name, p.phone, p.avatar_id, p.unread_messages_count, a.image_url AS avatar_url, w.available_balance, w.frozen_balance FROM users u JOIN user_profiles p ON p.user_id = u.id LEFT JOIN user_avatars a ON a.id = p.avatar_id LEFT JOIN wallet_accounts w ON w.user_id = u.id WHERE u.id = ?`
)
.bind(userId)
.first();
const sec = await c.env.DB
.prepare('SELECT trade_password_hash FROM user_security WHERE user_id = ?')
.bind(userId)
.first<{ trade_password_hash: string | null }>();
const unreadReward = await c.env.DB
.prepare("SELECT COUNT(*) AS cnt FROM reward_records WHERE user_id = ? AND status = 'UNCLAIMED'")
.bind(userId)
.first<{ cnt: number }>();
const avatars = await c.env.DB
.prepare('SELECT id, title, image_url FROM user_avatars WHERE is_active = 1 ORDER BY sort_order ASC')
.all();
const categories = await c.env.DB
.prepare('SELECT id, code, name, sort_order FROM game_categories WHERE is_visible = 1 ORDER BY sort_order ASC')
.all();
const games = await c.env.DB
.prepare(
`SELECT g.id,g.code,g.name,g.name_en,g.name_th,g.category_code,g.icon_url,g.cover_url,g.thumbnail_url,g.description,g.version,g.entry_url,g.is_maintenance,g.is_recommended,g.sort_order,g.release_status,g.max_multiplier,g.provider_code,g.is_self_owned,g.multiplier_visible,g.provider_style_key FROM games g WHERE g.is_active=1 AND g.is_enabled=1 AND g.is_visible=1 AND g.is_listed=1 ORDER BY g.category_code ASC,g.sort_order ASC`
)
.all();
const activeMethod = await c.env.DB.prepare('SELECT * FROM deposit_methods WHERE is_active=1 ORDER BY CASE WHEN is_pinned=1 THEN 0 ELSE 1 END,display_order ASC,updated_at DESC LIMIT 1').first();
const activeDepositChannels = await c.env.DB.prepare('SELECT id,title,channel_code,channel_type,account_name,account_no,qr_image_url,payment_instructions,is_active,icon_data_url,is_pinned,is_recommended,display_order,promo_percent,min_order_amount,max_order_amount,min_promo_amount,max_promo_amount,display_description,network_name FROM deposit_methods ORDER BY CASE WHEN is_pinned=1 THEN 0 ELSE 1 END,display_order ASC,updated_at DESC').all();
const paymentAccounts = await c.env.DB
.prepare('SELECT * FROM user_payment_accounts WHERE user_id = ? AND deleted_at IS NULL ORDER BY is_default DESC, created_at DESC')
.bind(userId)
.all();
const ledgerEntries = await c.env.DB
.prepare('SELECT * FROM wallet_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
.bind(userId)
.all();
const depositOrders = await c.env.DB
.prepare('SELECT * FROM deposit_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
.bind(userId)
.all();
const withdrawalOrders = await c.env.DB
.prepare('SELECT * FROM withdrawal_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
.bind(userId)
.all();
const pendingWithdrawal = await c.env.DB.prepare(`SELECT order_no,status,amount,created_at,updated_at FROM withdrawal_orders WHERE user_id=? AND status IN ('CREATING','PENDING_REVIEW','REJECTED_NO_REFUND') ORDER BY created_at DESC LIMIT 1`).bind(userId).first();
const notifications = await c.env.DB
.prepare('SELECT * FROM user_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
.bind(userId)
.all();
const todayBkk = getBangkokDateString();
const checkedInToday = await c.env.DB
.prepare('SELECT id FROM user_checkins WHERE user_id = ? AND cycle_date_bkk = ?')
.bind(userId, todayBkk)
.first();
return c.json({
sessionUser: session,
profile,
hasTradePassword: Boolean(sec?.trade_password_hash),
passwordSetupRequired: Boolean((await c.env.DB.prepare('SELECT telegram_password_setup_required FROM users WHERE id=?').bind(userId).first<{telegram_password_setup_required:number}>())?.telegram_password_setup_required),
unreadRewardsCount: unreadReward?.cnt || 0,
checkedInToday: Boolean(checkedInToday),
avatars: avatars.results || [],
categories: categories.results || [],
games: games.results || [],
activeDepositMethod: activeMethod || null,
activeDepositChannels: activeDepositChannels.results || [],
paymentAccounts: paymentAccounts.results || [],
ledgerEntries: ledgerEntries.results || [],
depositOrders: depositOrders.results || [],
withdrawalOrders: withdrawalOrders.results || [],
pendingWithdrawal: pendingWithdrawal || null,
notifications: notifications.results || []
});
});
app.post('/api/user/avatar', async (c) => {
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
const body = await c.req.json<{ avatarId: string }>();
const avatar = await c.env.DB
.prepare('SELECT id, image_url FROM user_avatars WHERE id = ? AND is_active = 1')
.bind(body.avatarId)
.first<{ id: string; image_url: string }>();
if (!avatar) {
return c.json({ error: 'INVALID_BUILT_IN_AVATAR' }, 400);
}
await c.env.DB
.prepare('UPDATE user_profiles SET avatar_id = ?, updated_at = ? WHERE user_id = ?')
.bind(avatar.id, new Date().toISOString(), session.userId)
.run();
return c.json({ ok: true, avatarId: avatar.id, avatarUrl: avatar.image_url });
});
app.post('/api/user/profile', async (c) => {
  const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const body = await c.req.json<{
    nickname?: string; boundName?: string; phone?: string; bankName?: string; accountNumber?: string;
    setDefaultBank?: boolean; tradePassword?: string; accountType?: 'THAI_BANK' | 'TRC20'; network?: string;
  }>();
  const now = new Date().toISOString();
  const addingAccount = Boolean(body.bankName || body.accountNumber);
  let accountType: 'THAI_BANK' | 'TRC20' | null = null;
  let availableForWithdraw = '';
  let holder = '';
  let addedBankAccountId: string | null = null;
  if (addingAccount) {
    if (!body.bankName?.trim() || !body.accountNumber?.trim()) return c.json({ error: 'PAYMENT_ACCOUNT_FIELDS_REQUIRED' }, 400);
    if (!await verifyTradePassword(c.env.DB, session.userId, body.tradePassword || '')) return c.json({ error: 'INVALID_TRADE_PASSWORD_OR_LOCKED' }, 401);
    accountType = body.accountType || 'THAI_BANK';
    if (accountType !== 'THAI_BANK' && accountType !== 'TRC20') return c.json({ error: 'INVALID_ACCOUNT_TYPE' }, 400);
    if (accountType === 'TRC20' && !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(body.accountNumber.trim())) return c.json({ error: 'INVALID_TRC20_ADDRESS' }, 400);
    const count = await c.env.DB.prepare('SELECT COUNT(*) AS total FROM user_payment_accounts WHERE user_id=? AND account_type=? AND deleted_at IS NULL')
      .bind(session.userId, accountType).first<{ total: number }>();
    if (Number(count?.total || 0) >= 2) return c.json({ error: 'PAYMENT_ACCOUNT_LIMIT_REACHED' }, 409);
    const profile = await c.env.DB.prepare('SELECT bound_name FROM user_profiles WHERE user_id = ?').bind(session.userId).first<{ bound_name: string | null }>();
    holder = body.boundName?.trim() || profile?.bound_name || session.username;
    addedBankAccountId = `pay-${crypto.randomUUID()}`;
    const cooldownHours = Math.max(1, Math.min(72, await getRiskSetting(c.env.DB, 'new_wallet_withdraw_cooldown_hours', 24)));
    availableForWithdraw = new Date(Date.now() + cooldownHours * 3600 * 1000).toISOString();
  }
  const statements: D1PreparedStatement[] = [c.env.DB.prepare(
    'UPDATE user_profiles SET nickname=COALESCE(?,nickname),bound_name=COALESCE(?,bound_name),phone=COALESCE(?,phone),updated_at=? WHERE user_id=?'
  ).bind(body.nickname?.trim() || null, body.boundName?.trim() || null, body.phone?.trim() || null, now, session.userId)];
  if (addingAccount && accountType && addedBankAccountId) {
    const isDefault = body.setDefaultBank ? 1 : 0;
    if (isDefault) statements.push(c.env.DB.prepare('UPDATE user_payment_accounts SET is_default=0 WHERE user_id=? AND account_type=? AND deleted_at IS NULL').bind(session.userId, accountType));
    statements.push(c.env.DB.prepare(`INSERT INTO user_payment_accounts (id,user_id,account_holder_name,bank_or_wallet_name,account_number,is_default,created_at,account_type,network,available_for_withdraw_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).bind(addedBankAccountId, session.userId, holder, body.bankName!.trim(), body.accountNumber!.trim(), isDefault, now, accountType, accountType === 'TRC20' ? (body.network || 'TRC20') : null, availableForWithdraw, now));
  }
  await c.env.DB.batch(statements);
  if (addingAccount && accountType) await notifyUser(c.env.DB, session.userId, 'เพิ่มบัญชีรับเงินแล้ว', `คุณเพิ่มบัญชีรับเงิน ${accountType} แล้ว เพื่อความปลอดภัยจะใช้ถอนเงินได้หลัง 24 ชั่วโมง`);
  return c.json({ ok: true, addedBankAccountId });
});
app.post('/api/user/payment-accounts/:accountId/default', async (c) => {
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
const accountId = c.req.param('accountId');
const body = await c.req.json<{ tradePassword?: string }>().catch(() => ({} as { tradePassword?: string }));
if (!await verifyTradePassword(c.env.DB, session.userId, body.tradePassword || '')) return c.json({ error: 'INVALID_TRADE_PASSWORD_OR_LOCKED' }, 401);
const acc = await c.env.DB
.prepare('SELECT id,account_type FROM user_payment_accounts WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
.bind(accountId, session.userId)
.first();
if (!acc) return c.json({ error: 'PAYMENT_ACCOUNT_NOT_FOUND' }, 404);
await c.env.DB.batch([
c.env.DB.prepare('UPDATE user_payment_accounts SET is_default = 0 WHERE user_id = ? AND account_type = ?').bind(session.userId, (acc as { account_type: string }).account_type),
c.env.DB.prepare('UPDATE user_payment_accounts SET is_default = 1 WHERE id = ? AND user_id = ? AND deleted_at IS NULL').bind(accountId, session.userId)
]);
await notifyUser(c.env.DB, session.userId, 'เปลี่ยนบัญชีรับเงินเริ่มต้นแล้ว', 'อัปเดตบัญชีรับเงินเริ่มต้นแล้ว หากคุณไม่ได้ดำเนินการ กรุณาติดต่อฝ่ายบริการลูกค้าทันที');
return c.json({ ok: true, defaultAccountId: accountId });
});
app.put('/api/user/payment-accounts/:accountId', async (c) => {
  const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
  if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
  const accountId = c.req.param('accountId');
  const body = await c.req.json<{ bankName?: string; accountNumber?: string; tradePassword?: string }>();
  if (!await verifyTradePassword(c.env.DB, session.userId, body.tradePassword || '')) return c.json({ error: 'INVALID_TRADE_PASSWORD_OR_LOCKED' }, 401);
  if (!body.bankName?.trim() || !body.accountNumber?.trim()) return c.json({ error: 'PAYMENT_ACCOUNT_FIELDS_REQUIRED' }, 400);
  const account = await c.env.DB.prepare('SELECT account_type FROM user_payment_accounts WHERE id=? AND user_id=? AND deleted_at IS NULL').bind(accountId, session.userId).first<{ account_type: string }>();
  if (!account) return c.json({ error: 'PAYMENT_ACCOUNT_NOT_FOUND' }, 404);
  if (account.account_type === 'TRC20' && !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(body.accountNumber.trim())) return c.json({ error: 'INVALID_TRC20_ADDRESS' }, 400);
  const now = new Date().toISOString();
  const cooldownHours = Math.max(1, Math.min(72, await getRiskSetting(c.env.DB, 'new_wallet_withdraw_cooldown_hours', 24)));
  const cooldown = new Date(Date.now() + cooldownHours * 3600 * 1000).toISOString();
  await c.env.DB.prepare('UPDATE user_payment_accounts SET bank_or_wallet_name=?,account_number=?,available_for_withdraw_at=?,updated_at=? WHERE id=? AND user_id=?')
    .bind(body.bankName.trim(), body.accountNumber.trim(), cooldown, now, accountId, session.userId).run();
  await notifyUser(c.env.DB, session.userId, 'แก้ไขข้อมูลบัญชีรับเงินแล้ว', 'คุณแก้ไขข้อมูลบัญชีรับเงินแล้ว เพื่อความปลอดภัยบัญชีนี้จะใช้ถอนเงินได้หลัง 24 ชั่วโมง');
  return c.json({ ok: true, availableForWithdrawAt: cooldown });
});

app.delete('/api/user/payment-accounts/:accountId', async (c) => {
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
const accountId = c.req.param('accountId');
const body = await c.req.json<{ tradePassword?: string }>().catch(() => ({} as { tradePassword?: string }));
if (!await verifyTradePassword(c.env.DB, session.userId, body.tradePassword || '')) return c.json({ error: 'INVALID_TRADE_PASSWORD_OR_LOCKED' }, 401);
const pending = await c.env.DB.prepare("SELECT id FROM withdrawal_orders WHERE payment_account_id=? AND user_id=? AND status IN ('CREATING','PENDING_REVIEW','PROCESSING') LIMIT 1").bind(accountId, session.userId).first();
if (pending) return c.json({ error: 'ACCOUNT_HAS_PENDING_WITHDRAWAL' }, 409);
await c.env.DB.prepare('UPDATE user_payment_accounts SET deleted_at=?,updated_at=? WHERE id=? AND user_id=? AND deleted_at IS NULL')
.bind(new Date().toISOString(), new Date().toISOString(), accountId, session.userId).run();
await notifyUser(c.env.DB, session.userId, 'ลบบัญชีรับเงินแล้ว', 'คุณลบข้อมูลบัญชีรับเงินแล้ว หากคุณไม่ได้ดำเนินการ กรุณาติดต่อฝ่ายบริการลูกค้าทันที');
return c.json({ ok: true });
});
app.post('/api/user/security/password', async (c) => {
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
const body = await c.req.json<{ currentTradePassword?: string; currentLoginPassword?: string; newTradePassword?: string }>();
if (!body.newTradePassword || body.newTradePassword.trim().length < 6) {
return c.json({ error: 'NEW_TRADE_PASSWORD_TOO_SHORT' }, 400);
}
const sec = await c.env.DB.prepare('SELECT trade_password_hash FROM user_security WHERE user_id = ?')
.bind(session.userId).first<{ trade_password_hash: string | null }>();
if (sec?.trade_password_hash) {
  if (!(await verifyTradePassword(c.env.DB, session.userId, body.currentTradePassword || ''))) return c.json({ error: 'CURRENT_TRADE_PASSWORD_INVALID_OR_LOCKED' }, 401);
} else {
  const user = await c.env.DB.prepare('SELECT password_hash FROM users WHERE id=?').bind(session.userId).first<{ password_hash: string }>();
  if (!user || !(await verifyPasswordOrPin(body.currentLoginPassword || '', user.password_hash))) return c.json({ error: 'CURRENT_LOGIN_PASSWORD_REQUIRED' }, 401);
}
const hashed = await hashSecretForStorage(body.newTradePassword.trim());
const now = new Date().toISOString();
await c.env.DB
.prepare(
'INSERT INTO user_security (user_id, trade_password_hash, failed_login_attempts, locked_until, updated_at) VALUES (?, ?, 0, NULL, ?) ON CONFLICT(user_id) DO UPDATE SET trade_password_hash = excluded.trade_password_hash, failed_trade_attempts=0, trade_locked_until=NULL, updated_at = excluded.updated_at'
)
.bind(session.userId, hashed, now)
.run();
const authHeader = c.req.header('authorization') || '';
const currentTokenHash = authHeader.toLowerCase().startsWith('bearer ') ? await sha256Hex(authHeader.slice(7).trim()) : '';
await c.env.DB.prepare('DELETE FROM user_sessions WHERE user_id=? AND token_hash<>?').bind(session.userId, currentTokenHash).run();
await c.env.DB.prepare('INSERT INTO user_notifications (id,user_id,title,body,category,is_read,created_at) VALUES (?,?,?,?,?,0,?)')
.bind(`ntf-${crypto.randomUUID()}`, session.userId, 'อัปเดตรหัส PIN ธุรกรรมแล้ว', 'รหัส PIN ธุรกรรมของคุณถูกเปลี่ยนแล้ว หากคุณไม่ได้ดำเนินการ กรุณาติดต่อฝ่ายบริการลูกค้าทันที', 'SECURITY', now).run();
return c.json({ ok: true, updatedAt: now });
});
app.post('/api/user/security/login-password', async (c) => {
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
const body = await c.req.json<{ currentPassword?: string; newPassword?: string }>();
if (!body.newPassword || body.newPassword.length < 6 || body.newPassword.length > 128) {
return c.json({ error: 'NEW_PASSWORD_TOO_SHORT' }, 400);
}
if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d]{9,128}$/.test(body.newPassword)) return c.json({ error: 'NEW_PASSWORD_POLICY_FAILED' }, 400);
const user = await c.env.DB.prepare('SELECT password_hash,telegram_password_setup_required FROM users WHERE id = ?').bind(session.userId).first<{ password_hash: string; telegram_password_setup_required: number }>();
if (!user) return c.json({ error: 'USER_NOT_FOUND' }, 404);
if (Number(user.telegram_password_setup_required) !== 1 && !(await verifyPasswordOrPin(body.currentPassword || '', user.password_hash))) return c.json({ error: 'CURRENT_PASSWORD_INVALID' }, 401);
const nextHash = await hashSecretForStorage(body.newPassword);
await c.env.DB
.prepare('UPDATE users SET password_hash = ?, telegram_password_setup_required = 0, updated_at = ? WHERE id = ?')
.bind(nextHash, new Date().toISOString(), session.userId)
.run();
const now = new Date().toISOString();
const authHeader = c.req.header('authorization') || '';
const currentTokenHash = authHeader.toLowerCase().startsWith('bearer ') ? await sha256Hex(authHeader.slice(7).trim()) : '';
await c.env.DB.prepare('DELETE FROM user_sessions WHERE user_id=? AND token_hash<>?').bind(session.userId, currentTokenHash).run();
await c.env.DB.prepare('INSERT INTO user_notifications (id,user_id,title,body,category,is_read,created_at) VALUES (?,?,?,?,?,0,?)')
.bind(`ntf-${crypto.randomUUID()}`, session.userId, 'อัปเดตรหัสผ่านเข้าสู่ระบบแล้ว', 'รหัสผ่านเข้าสู่ระบบของคุณถูกเปลี่ยนแล้ว หากคุณไม่ได้ดำเนินการ กรุณาติดต่อฝ่ายบริการลูกค้าทันที', 'SECURITY', now).run();
return c.json({ ok: true });
});
app.get('/api/user/checkin/calendar', async (c) => {
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
const today = getBangkokDateString();
const [year, month] = today.split('-').map(Number);
const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
const monthEnd = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
const rows = await c.env.DB.prepare('SELECT day_bkk,checkin_type,reward_amount,created_at FROM checkin_records WHERE user_id=? AND day_bkk>=? AND day_bkk<=? ORDER BY day_bkk,checkin_type')
.bind(session.userId, monthStart, monthEnd).all<{day_bkk:string;checkin_type:'NORMAL'|'GOLD';reward_amount:number;created_at:string}>();
const records = rows.results || [];
const normalDays = new Set(records.filter(x=>x.checkin_type==='NORMAL').map(x=>x.day_bkk));
let streak = 0;
for (let d = new Date(`${today}T00:00:00+07:00`); ; d = new Date(d.getTime()-86400000)) {
  const day = new Date(d.getTime()+7*3600000).toISOString().slice(0,10);
  if (!normalDays.has(day)) break;
  streak++;
}
const {startUtc,endUtc} = (() => { const a=new Date(`${today}T00:00:00+07:00`); return {startUtc:a.toISOString(),endUtc:new Date(a.getTime()+86400000).toISOString()}; })();
const [dep, turnover, normalReward, goldReward] = await Promise.all([
 c.env.DB.prepare("SELECT COALESCE(SUM(requested_amount),0) AS amount FROM deposit_orders WHERE user_id=? AND status='APPROVED' AND reviewed_at>=? AND reviewed_at<?").bind(session.userId,startUtc,endUtc).first<{amount:number}>(),
 c.env.DB.prepare('SELECT COALESCE(SUM(bet_amount),0) AS amount FROM game_records WHERE user_id=? AND created_at>=? AND created_at<?').bind(session.userId,startUtc,endUtc).first<{amount:number}>(),
 c.env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='checkin_normal_reward'").first<{setting_value:string}>(),
 c.env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='checkin_gold_reward'").first<{setting_value:string}>()
]);
const normalClaimed = records.some(x=>x.day_bkk===today && x.checkin_type==='NORMAL');
const goldClaimed = records.some(x=>x.day_bkk===today && x.checkin_type==='GOLD');
return c.json({ok:true,today,year,month,daysInMonth,records,streak,normalClaimed,goldClaimed,goldEligible:Number(dep?.amount||0)>=500 && Number(turnover?.amount||0)>=5000,qualifying:{deposit:Number(dep?.amount||0),turnover:Number(turnover?.amount||0)},rewards:{normal:Number(normalReward?.setting_value||0),gold:Number(goldReward?.setting_value||0)}});
});
app.post('/api/user/checkin', async (c) => {
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
const body = await c.req.json<{type?:'NORMAL'|'GOLD'}>().catch(()=>({type:'NORMAL' as const}));
const type = body.type || 'NORMAL';
if (type !== 'NORMAL' && type !== 'GOLD') return c.json({error:'INVALID_CHECKIN_TYPE'},400);
const day = getBangkokDateString();
if (type === 'GOLD') {
 const a = new Date(`${day}T00:00:00+07:00`); const start=a.toISOString(); const end=new Date(a.getTime()+86400000).toISOString();
 const [dep,turn] = await Promise.all([
  c.env.DB.prepare("SELECT COALESCE(SUM(requested_amount),0) AS amount FROM deposit_orders WHERE user_id=? AND status='APPROVED' AND reviewed_at>=? AND reviewed_at<?").bind(session.userId,start,end).first<{amount:number}>(),
  c.env.DB.prepare('SELECT COALESCE(SUM(bet_amount),0) AS amount FROM game_records WHERE user_id=? AND created_at>=? AND created_at<?').bind(session.userId,start,end).first<{amount:number}>()
 ]);
 if (Number(dep?.amount||0)<500 || Number(turn?.amount||0)<5000) return c.json({error:'GOLD_CHECKIN_NOT_ELIGIBLE',required:{deposit:500,turnover:5000},current:{deposit:Number(dep?.amount||0),turnover:Number(turn?.amount||0)}},409);
}
const settingKey = type==='GOLD'?'checkin_gold_reward':'checkin_normal_reward';
const setting = await c.env.DB.prepare('SELECT setting_value FROM platform_settings WHERE setting_key=?').bind(settingKey).first<{setting_value:string}>();
const reward = Math.max(0,Number(setting?.setting_value||0));
if (!Number.isFinite(reward) || Math.round(reward*100)!==reward*100) return c.json({error:'CHECKIN_REWARD_CONFIGURATION_INVALID'},409);
const id = `chk-${crypto.randomUUID()}`; const now=new Date().toISOString();
if (reward>0) {
 const ledger = await applyLedgerEntry({db:c.env.DB,userId:session.userId,idempotencyKey:`checkin:${type}:${session.userId}:${day}`,entryType:'REWARD_CLAIM',amount:reward,referenceType:`CHECKIN_${type}`,referenceId:id,remark:`${type} check-in ${day}`,afterStatements:[c.env.DB.prepare('INSERT INTO checkin_records(id,user_id,day_bkk,checkin_type,reward_amount,created_at) VALUES(?,?,?,?,?,?)').bind(id,session.userId,day,type,reward,now)]});
 return c.json({ok:true,id,day,type,rewardAmount:reward,balanceAfter:ledger.balanceAfter});
}
const inserted=await c.env.DB.prepare('INSERT INTO checkin_records(id,user_id,day_bkk,checkin_type,reward_amount,created_at) VALUES(?,?,?,?,0,?) ON CONFLICT(user_id,day_bkk,checkin_type) DO NOTHING').bind(id,session.userId,day,type,now).run();
if(Number(inserted.meta?.changes||0)!==1) return c.json({error:'ALREADY_CHECKED_IN_TODAY',day,type},409);
return c.json({ok:true,id,day,type,rewardAmount:0});
});
app.post('/api/user/notifications/read-all', async (c) => {
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
await c.env.DB.batch([
c.env.DB.prepare('UPDATE user_notifications SET is_read = 1 WHERE user_id = ?').bind(session.userId),
c.env.DB.prepare('UPDATE user_profiles SET unread_messages_count = 0 WHERE user_id = ?').bind(session.userId)
]);
return c.json({ ok: true });
});
app.get('/api/deposits/config', async (c) => {
  const rows = await c.env.DB.prepare(`SELECT id,title,channel_code,channel_type,account_name,account_no,qr_image_url,payment_instructions,is_active,icon_data_url,is_pinned,is_recommended,display_order,promo_percent,min_order_amount,max_order_amount,min_promo_amount,max_promo_amount,display_description,network_name
    FROM deposit_methods ORDER BY CASE WHEN is_pinned=1 THEN 0 ELSE 1 END, display_order ASC, updated_at DESC`).all();
  return c.json({ channels: rows.results || [] });
});

function validDepositIconDataUrl(value: string | undefined): boolean {
  if (!value || value.length > 90000 || !value.startsWith('data:image/png;base64,')) return false;
  try {
    const bytes = Uint8Array.from(atob(value.slice('data:image/png;base64,'.length)), ch => ch.charCodeAt(0));
    if (bytes.length < 24 || bytes.length > 65536) return false;
    const sig = [137,80,78,71,13,10,26,10];
    if (!sig.every((v,i)=>bytes[i]===v)) return false;
    const w = (bytes[16]<<24)|(bytes[17]<<16)|(bytes[18]<<8)|bytes[19];
    const h = (bytes[20]<<24)|(bytes[21]<<16)|(bytes[22]<<8)|bytes[23];
    return w === 96 && h === 96;
  } catch { return false; }
}

app.post('/api/deposits/orders', async (c) => {
if (c.env.ENABLE_REAL_PAYMENTS !== 'true') return c.json({ error: 'REAL_PAYMENTS_DISABLED' }, 503);
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
const body = await c.req.json<{ payerName: string; amount: number; channelCode?: string }>();
const recentDepositCutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const recentDeposits = await c.env.DB.prepare('SELECT COUNT(*) AS total FROM deposit_orders WHERE user_id=? AND created_at>=?')
  .bind(session.userId, recentDepositCutoff).first<{ total: number }>();
if (Number(recentDeposits?.total || 0) >= 5) return c.json({ error: 'DEPOSIT_ORDER_RATE_LIMITED' }, 429);
const amount = Number(body.amount);
if (!Number.isFinite(amount) || amount < 1 || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-8) {
return c.json({ error: 'INVALID_DEPOSIT_AMOUNT' }, 400);
}
{
  const dMin = await getRiskSetting(c.env.DB, 'deposit_min_amount', 100), dMax = await getRiskSetting(c.env.DB, 'deposit_max_amount', 500000);
  if (amount < dMin) return c.json({ error: 'DEPOSIT_BELOW_MINIMUM', min: dMin }, 400);
  if (amount > dMax) return c.json({ error: 'DEPOSIT_ABOVE_MAXIMUM', max: dMax }, 400);
}
const profile = await c.env.DB
.prepare('SELECT bound_name FROM user_profiles WHERE user_id = ?')
.bind(session.userId)
.first<{ bound_name: string | null }>();
if (!profile?.bound_name || body.payerName?.trim() !== profile.bound_name) {
return c.json({ error: 'PAYER_NAME_MUST_MATCH_BOUND_NAME' }, 400);
}
const channelCode = String(body.channelCode || 'THAIQR').trim().toUpperCase();
if (channelCode === 'THAIPAY') return c.json({ error: 'THAIPAY_MAINTENANCE' }, 409);
const activeMethod = await c.env.DB.prepare('SELECT * FROM deposit_methods WHERE is_active=1 AND channel_code=?').bind(channelCode).first<Record<string, unknown>>();
if (!activeMethod) return c.json({ error: 'DEPOSIT_CHANNEL_UNAVAILABLE' }, 400);
const minOrder = Number(activeMethod.min_order_amount || 1), maxOrder = Number(activeMethod.max_order_amount || 500000);
if (amount < minOrder) return c.json({ error: 'DEPOSIT_CHANNEL_BELOW_MINIMUM', min: minOrder }, 400);
if (amount > maxOrder) return c.json({ error: 'DEPOSIT_CHANNEL_ABOVE_MAXIMUM', max: maxOrder }, 400);
const promoPercent = Number(activeMethod.promo_percent || 0);
const minPromo = activeMethod.min_promo_amount == null ? null : Number(activeMethod.min_promo_amount);
const maxPromo = activeMethod.max_promo_amount == null ? null : Number(activeMethod.max_promo_amount);
const promoEligible = promoPercent > 0 && (minPromo == null || amount >= minPromo) && (maxPromo == null || amount <= maxPromo);
const bonusAmount = promoEligible ? Math.round(amount * promoPercent) / 100 : 0;
const orderId = `dep-${crypto.randomUUID()}`;
const orderNo = `GBD${Date.now()}`;
const payableAmount = Number(await computeUniquePayableAmount(c.env.DB, amount));
const bkkNow = formatBangkokTime(new Date());
const depositTtlMinutes = Math.max(5, Math.min(120, await getRiskSetting(c.env.DB, 'deposit_order_ttl_minutes', 30)));
const bkkExp = formatBangkokTime(new Date(Date.now() + depositTtlMinutes * 60 * 1000));
const isoNow = new Date().toISOString();
try {
  await c.env.DB.prepare(
    'INSERT INTO deposit_orders (id, order_no, user_id, method_id, payer_name, requested_amount, payable_amount, status, created_at_bkk, expires_at_bkk, created_at, updated_at, actual_payment_amount, promo_percent, bonus_amount) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(orderId, orderNo, session.userId, String((activeMethod as { id: string }).id), body.payerName.trim(), amount,
    payableAmount, 'PENDING_PAYMENT', bkkNow, bkkExp, isoNow, isoNow, null, promoEligible ? promoPercent : 0, bonusAmount).run();
} catch {
  return c.json({ error: 'DEPOSIT_AMOUNT_CONFLICT_RETRY' }, 409);
}
return c.json({
order: {
id: orderId,
orderNo,
payerName: body.payerName.trim(),
requestedAmount: amount.toFixed(2),
payableAmount: payableAmount.toFixed(2),
status: 'PENDING_PAYMENT',
promoPercent: promoEligible ? promoPercent : 0,
bonusAmount: bonusAmount.toFixed(2),
actualCreditAmount: (amount + bonusAmount).toFixed(2),
createdAtBkk: bkkNow,
expiresAtBkk: bkkExp
},
depositMethod: activeMethod
});
});
app.post('/api/deposits/orders/:orderNo/proof', async (c) => {
if (c.env.ENABLE_REAL_PAYMENTS !== 'true') return c.json({ error: 'REAL_PAYMENTS_DISABLED' }, 503);
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
const orderNo = c.req.param('orderNo');
const body = await c.req.json<{ confirmPhrase?: string; proofImageUrl?: string; proofImageBase64?: string; proofMime?: string; txHashOrRef?: string }>();
if ((body.confirmPhrase || '').trim() !== 'ฉันยืนยันว่าโอนเงินสำเร็จแล้ว') return c.json({ error: 'CONFIRM_PHRASE_MISMATCH' }, 400);
if (!body.txHashOrRef?.trim()) return c.json({ error: 'TX_REF_REQUIRED' }, 400);
let proofBlob: ArrayBuffer | null = null;
let proofMime: string | null = null;
let proofSize = 0;
if (body.proofImageBase64) {
  proofMime = body.proofMime || 'image/jpeg';
  if (!['image/jpeg','image/png','image/webp'].includes(proofMime)) return c.json({ error: 'UNSUPPORTED_PROOF_MIME' }, 400);
  const raw = body.proofImageBase64.replace(/^data:image\/(jpeg|png|webp);base64,/i, '');
  if (raw.length > 2000000) return c.json({ error: 'PROOF_SIZE_LIMIT_EXCEEDED' }, 400);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return c.json({ error: 'INVALID_PROOF_BASE64' }, 400);
  const decoded = Uint8Array.from(atob(raw), ch => ch.charCodeAt(0));
  proofSize = decoded.byteLength;
  if (proofSize < 100 || proofSize > 1500000) return c.json({ error: 'PROOF_SIZE_LIMIT_EXCEEDED' }, 400);
  proofBlob = decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength) as ArrayBuffer;
} else if (!body.proofImageUrl?.trim()) {
  return c.json({ error: 'PROOF_IMAGE_REQUIRED' }, 400);
} else if (!body.proofImageUrl.trim().startsWith('/assets/')) {
  return c.json({ error: 'UNTRUSTED_PROOF_IMAGE_URL' }, 400);
}
const order = await c.env.DB
.prepare('SELECT id,user_id,payer_name,requested_amount,payable_amount,created_at_bkk,status FROM deposit_orders WHERE order_no=?')
.bind(orderNo)
.first<{ id: string; user_id: string; payer_name: string; requested_amount: number; payable_amount: number; created_at_bkk: string; status: string }>();
if (!order) return c.json({ error: 'ORDER_NOT_FOUND' }, 404);
if (order.user_id !== session.userId) return c.json({ error: 'FORBIDDEN_ORDER_ACCESS' }, 403);
if (!['PENDING_PAYMENT','EXPIRED'].includes(order.status)) return c.json({ error: 'DEPOSIT_ORDER_NOT_ACCEPTING_PROOF', status: order.status }, 409);
const now = new Date().toISOString();
const proofId = `prf-${crypto.randomUUID()}`;
const imageReference = proofBlob ? `d1blob:${proofId}` : body.proofImageUrl!.trim();
const insertProof = c.env.DB.prepare(
  `INSERT INTO deposit_proofs (id,deposit_order_id,proof_image_url,tx_hash_or_ref,submitted_at,proof_blob,proof_mime,proof_size_bytes)
   SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM deposit_orders WHERE id=? AND status IN ('PENDING_PAYMENT','EXPIRED'))`
).bind(proofId, order.id, imageReference, body.txHashOrRef.trim(), now, proofBlob, proofMime, proofSize || null, order.id);
const updateOrder = c.env.DB.prepare(
  `UPDATE deposit_orders SET confirm_phrase=?,status='PENDING_MANUAL_REVIEW',tx_hash=?,paid_at=?,updated_at=?
    WHERE id=? AND status IN ('PENDING_PAYMENT','EXPIRED')`
).bind((body.confirmPhrase || '').trim(), body.txHashOrRef.trim(), now, now, order.id);
const results = await c.env.DB.batch([insertProof, updateOrder]);
const changed = Number((results[1] as D1Result)?.meta?.changes ?? 0);
if (changed !== 1) return c.json({ error: 'DEPOSIT_ORDER_STATE_CONFLICT' }, 409);
const summary = await getAdminUserFinancialSummary(c.env.DB, order.user_id);
const userInfo = summary.user;
await notifyAdmins(c.env, `[CHANAD คำขอฝากเงินใหม่รอตรวจสอบ]
ผู้ใช้: ${userInfo?.nickname || userInfo?.username || order.user_id} (VIP${userInfo?.vip_level || 1})
ชื่อที่ผูกไว้: ${userInfo?.bound_name || 'ยังไม่ได้ตั้งค่า'}
ยอดฝาก 30 วันล่าสุด: ${summary.deposits30d.toFixed(2)} THB
ยอดถอน 30 วันล่าสุด: ${summary.withdrawals30d.toFixed(2)} THB
คำขอวันนี้ลำดับที่: ${summary.todayDepositCount}  รายการฝากเงิน
หมายเลขคำสั่งซื้อ: ${orderNo}
จำนวนเงินตามคำสั่งซื้อ: ${order.requested_amount.toFixed(2)} THB
ยอดชำระจริง: ${order.payable_amount.toFixed(2)} THB
ผู้ชำระเงิน: ${order.payer_name}`, [[{ text: 'ยืนยันเพิ่มยอด', callback_data: `dep:APPROVE:${orderNo}` }, { text: 'ปฏิเสธ', callback_data: `dep:REJECT:${orderNo}` }]]);
return c.json({ ok: true, orderNo, status: 'PENDING_MANUAL_REVIEW' });
});
app.post('/api/withdrawals/orders', async (c) => {
if (c.env.ENABLE_REAL_PAYMENTS !== 'true') return c.json({ error: 'REAL_PAYMENTS_DISABLED' }, 503);
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
const body = await c.req.json<{ paymentAccountId: string; amount: number; tradePassword: string }>();
const amount = Number(body.amount);
if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-8) {
return c.json({ error: 'INVALID_AMOUNT' }, 400);
}
if (!body.paymentAccountId) {
return c.json({ error: 'PAYMENT_ACCOUNT_REQUIRED' }, 400);
}
{
  const wMin = await getRiskSetting(c.env.DB, 'withdraw_min_amount', 100), wMax = await getRiskSetting(c.env.DB, 'withdraw_max_amount', 200000);
  if (amount < wMin) return c.json({ error: 'WITHDRAWAL_BELOW_MINIMUM', min: wMin }, 400);
  if (amount > wMax) return c.json({ error: 'WITHDRAWAL_ABOVE_MAXIMUM', max: wMax }, 400);
  const dayCap = await getRiskSetting(c.env.DB, 'withdraw_daily_max_amount', 500000);
  const { startUtc: dayStart, endUtc: dayEnd } = bangkokDayRange(bangkokDate());
  const todaySum = await c.env.DB.prepare(`SELECT COALESCE(SUM(amount),0) AS s FROM withdrawal_orders WHERE user_id=? AND status IN ('PENDING_REVIEW','PAID','REJECTED_NO_REFUND','CREATING') AND created_at>=? AND created_at<?`).bind(session.userId, dayStart, dayEnd).first<{ s: number }>();
  if (Number(todaySum?.s || 0) + amount > dayCap) return c.json({ error: 'WITHDRAWAL_DAILY_LIMIT_EXCEEDED', remaining: Math.max(0, dayCap - Number(todaySum?.s || 0)) }, 409);
  const turnMult = await getRiskSetting(c.env.DB, 'withdraw_turnover_multiplier', 1);
  if (turnMult > 0) {
    const dep = await c.env.DB.prepare(`SELECT COALESCE(SUM(requested_amount),0) AS s FROM deposit_orders WHERE user_id=? AND status IN ('APPROVED','COMPLETED','CREDITED')`).bind(session.userId).first<{ s: number }>();
    const turn = await c.env.DB.prepare('SELECT COALESCE(SUM(bet_amount),0) AS s FROM game_records WHERE user_id=?').bind(session.userId).first<{ s: number }>();
    const need = Number(dep?.s || 0) * turnMult;
    if (Number(turn?.s || 0) + 1e-9 < need) return c.json({ error: 'WITHDRAWAL_TURNOVER_NOT_MET', required: need, current: Number(turn?.s || 0) }, 409);
  }
}
const existingPending = await c.env.DB.prepare(`SELECT order_no,status FROM withdrawal_orders WHERE user_id=? AND status IN ('CREATING','PENDING_REVIEW','REJECTED_NO_REFUND') LIMIT 1`).bind(session.userId).first<{order_no:string;status:string}>();
if (existingPending) return c.json({ error: 'WITHDRAWAL_ALREADY_PENDING', orderNo: existingPending.order_no, status: existingPending.status }, 409);
const paymentAcc = await c.env.DB
.prepare('SELECT id, account_holder_name, bank_or_wallet_name, account_number, account_type, network, available_for_withdraw_at FROM user_payment_accounts WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
.bind(body.paymentAccountId, session.userId)
.first<{ id: string; account_holder_name: string; bank_or_wallet_name: string; account_number: string; account_type: string; network: string | null; available_for_withdraw_at: string | null }>();
if (!paymentAcc) return c.json({ error: 'INVALID_PAYMENT_ACCOUNT' }, 400);
if (paymentAcc.available_for_withdraw_at && paymentAcc.available_for_withdraw_at > new Date().toISOString()) return c.json({ error: 'PAYMENT_ACCOUNT_COOLDOWN' }, 409);
const validPin = await verifyTradePassword(c.env.DB, session.userId, body.tradePassword || '');
if (!validPin) return c.json({ error: 'INVALID_TRADE_PASSWORD_OR_LOCKED' }, 401);
const walletSnapshot = await c.env.DB.prepare('SELECT available_balance,version FROM wallet_accounts WHERE user_id=?').bind(session.userId)
.first<{ available_balance: number; version: number }>();
if (!walletSnapshot || Number(walletSnapshot.available_balance) < amount) return c.json({ error: 'INSUFFICIENT_BALANCE' }, 409);
const orderId = `wdr-${crypto.randomUUID()}`;
const orderNo = `CHW${Date.now()}`;
const bkkNow = formatBangkokTime(new Date());
const isoNow = new Date().toISOString();
const paymentSnapshot = JSON.stringify({ accountHolderName: paymentAcc.account_holder_name, bankOrWalletName: paymentAcc.bank_or_wallet_name, accountNumber: paymentAcc.account_number, accountType: paymentAcc.account_type, network: paymentAcc.network });
try {
  await applyLedgerEntry({
    db: c.env.DB,
    userId: session.userId,
    idempotencyKey: `withdraw-freeze:${orderId}`,
    entryType: 'WITHDRAW_FREEZE',
    amount,
    referenceType: 'WITHDRAWAL_ORDER',
    referenceId: orderId,
    remark: 'Freeze funds for withdrawal review',
    guardSql: 'EXISTS (SELECT 1 FROM withdrawal_orders WHERE id = ? AND status = ?) AND EXISTS (SELECT 1 FROM withdrawal_user_locks WHERE user_id = ? AND order_id = ?)',
    guardValues: [orderId, 'CREATING', session.userId, orderId],
    beforeStatements: [c.env.DB.prepare('PRAGMA defer_foreign_keys = on'), c.env.DB.prepare('INSERT OR IGNORE INTO withdrawal_user_locks (user_id,order_id,locked_at) VALUES (?,?,?)').bind(session.userId, orderId, isoNow), c.env.DB.prepare(`INSERT INTO withdrawal_orders (id,order_no,user_id,payment_account_id,amount,status,created_at_bkk,created_at,updated_at,payment_snapshot) SELECT ?,?,?,?,?, 'CREATING',?,?,?,? WHERE EXISTS (SELECT 1 FROM withdrawal_user_locks WHERE user_id=? AND order_id=?) AND EXISTS (SELECT 1 FROM wallet_accounts WHERE user_id=? AND version=? AND available_balance>=?)`)
      .bind(orderId, orderNo, session.userId, body.paymentAccountId, amount, bkkNow, isoNow, isoNow, paymentSnapshot, session.userId, orderId, session.userId, walletSnapshot.version, amount)],
    afterStatements: [c.env.DB.prepare(`UPDATE withdrawal_orders SET status='PENDING_REVIEW',updated_at=? WHERE id=? AND status='CREATING' AND EXISTS (SELECT 1 FROM wallet_ledger WHERE idempotency_key=?)`)
      .bind(isoNow, orderId, `withdraw-freeze:${orderId}`)]
  });
} catch (error) {
  await c.env.DB.prepare("DELETE FROM withdrawal_orders WHERE id=? AND status='CREATING'").bind(orderId).run();
  await c.env.DB.prepare('DELETE FROM withdrawal_user_locks WHERE user_id=? AND order_id=?').bind(session.userId,orderId).run();
  const message = error instanceof Error ? error.message : String(error);
  if (/UNIQUE constraint failed: withdrawal_user_locks.user_id|BUSINESS_PRECONDITION_FAILED/i.test(message)) {
    const pending = await c.env.DB.prepare(`SELECT order_no,status FROM withdrawal_orders WHERE user_id=? AND status IN ('CREATING','PENDING_REVIEW','REJECTED_NO_REFUND') LIMIT 1`).bind(session.userId).first<{order_no:string;status:string}>();
    if (pending) return c.json({ error: 'WITHDRAWAL_ALREADY_PENDING', orderNo: pending.order_no, status: pending.status }, 409);
    if (/UNIQUE constraint failed: withdrawal_user_locks.user_id/i.test(message)) return c.json({ error: 'WITHDRAWAL_LOCK_CONFLICT' }, 409);
    return c.json({ error: 'WALLET_VERSION_CONFLICT' }, 409);
  }
  throw error;
}
const summary = await getAdminUserFinancialSummary(c.env.DB, session.userId);
const userInfo = summary.user;
await notifyAdmins(c.env, `[CHANAD คำขอถอนเงินใหม่รอตรวจสอบ]
ผู้ใช้: ${userInfo?.nickname || userInfo?.username || session.userId} (VIP${userInfo?.vip_level || 1})
ชื่อที่ผูกไว้: ${userInfo?.bound_name || 'ยังไม่ได้ตั้งค่า'}
ยอดฝาก 30 วันล่าสุด: ${summary.deposits30d.toFixed(2)} THB
ยอดถอน 30 วันล่าสุด: ${summary.withdrawals30d.toFixed(2)} THB
คำขอวันนี้ลำดับที่: ${summary.todayWithdrawalCount}  รายการถอนเงิน
หมายเลขคำสั่งซื้อ: ${orderNo}
จำนวนเงินถอน: ${amount.toFixed(2)} THB
ช่องทางรับเงิน: ${paymentAcc.bank_or_wallet_name}
บัญชีรับเงิน: ${paymentAcc.account_number}`, [[{ text: 'ยืนยันโอนเงินแล้ว', callback_data: `wdr:APPROVE:${orderNo}` }, { text: 'ปฏิเสธและคืนเงิน', callback_data: `wdr:REJECT:${orderNo}` }]]);
return c.json({ ok: true, orderNo, status: 'PENDING_REVIEW' });
});
app.get('/api/rewards', async (c) => {
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
const records = await c.env.DB
.prepare('SELECT * FROM reward_records WHERE user_id = ? ORDER BY created_at DESC')
.bind(session.userId)
.all();
const claims = await c.env.DB
.prepare('SELECT * FROM reward_claims WHERE user_id = ? ORDER BY claimed_at DESC')
.bind(session.userId)
.all();
const unreadCount = await c.env.DB
.prepare("SELECT COUNT(*) AS cnt FROM reward_records WHERE user_id = ? AND status = 'UNCLAIMED'")
.bind(session.userId)
.first<{ cnt: number }>();
return c.json({
records: records.results || [],
claims: claims.results || [],
unreadCount: unreadCount?.cnt || 0
});
});
app.post('/api/rewards/:rewardId/claim', async (c) => {
const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
const rewardId = c.req.param('rewardId');
const rec = await c.env.DB
.prepare('SELECT id, user_id, reward_amount, status FROM reward_records WHERE id = ?')
.bind(rewardId)
.first<{ id: string; user_id: string; reward_amount: number; status: string }>();
if (!rec) return c.json({ error: 'REWARD_NOT_FOUND' }, 404);
if (rec.user_id !== session.userId) return c.json({ error: 'FORBIDDEN_REWARD_ACCESS' }, 403);
if (rec.status !== 'UNCLAIMED') {
return c.json({ error: 'REWARD_ALREADY_CLAIMED_OR_EXPIRED' }, 409);
}
const now = new Date().toISOString();
const ledger = await applyLedgerEntry({
  db: c.env.DB,
  userId: rec.user_id,
  idempotencyKey: `reward-claim:${rec.id}`,
  entryType: 'REWARD_CLAIM',
  amount: rec.reward_amount,
  referenceType: 'REWARD_RECORD',
  referenceId: rec.id,
  remark: 'Claimed reward from reward center',
  guardSql: 'EXISTS (SELECT 1 FROM reward_records WHERE id = ? AND user_id = ? AND status = ?)',
  guardValues: [rec.id, rec.user_id, 'UNCLAIMED'],
  afterStatements: [
    c.env.DB.prepare("UPDATE reward_records SET status='CLAIMED',claimed_at=? WHERE id=? AND user_id=? AND status='UNCLAIMED'").bind(now, rec.id, rec.user_id),
    c.env.DB.prepare(`INSERT OR IGNORE INTO reward_claims (id,reward_record_id,user_id,claimed_amount,ledger_id,claimed_at)
      SELECT ?,id,user_id,reward_amount,(SELECT id FROM wallet_ledger WHERE idempotency_key=?),? FROM reward_records WHERE id=? AND status='CLAIMED'`)
      .bind(`clm-${crypto.randomUUID()}`, `reward-claim:${rec.id}`, now, rec.id)
  ]
});
c.executionCtx.waitUntil(sendTelegramUserNotice(c.env,c.env.DB,session.userId,`CHANAD จ่ายโบนัสสำเร็จ: ฿${Number(rec.reward_amount).toFixed(2)}。`,`REWARD_CLAIM:${rec.id}`));
return c.json({ ok: true, claimedAmount: rec.reward_amount, ledger });
});
app.post('/api/admin/telegram/set-webhook', async (c) => {
  const adminBotToken = c.env.ADMIN_BOT_TOKEN;
  const adminBotSecret = c.env.ADMIN_BOT_WEBHOOK_SECRET;
  if (!adminBotToken || !adminBotSecret) return c.json({ error: 'ADMIN_BOT_WEBHOOK_CONFIG_MISSING' }, 503);
  const requestUrl = new URL(c.req.url);
  const webhookUrl = `${requestUrl.origin}/api/telegram/webhook`;
  const response = await fetch(`https://api.telegram.org/bot${adminBotToken}/setWebhook`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: webhookUrl, secret_token: adminBotSecret, allowed_updates: ['message','callback_query'] })
  });
  const result = await response.json() as { ok?: boolean; description?: string; result?: boolean };
  if (!response.ok || !result.ok) return c.json({ error: 'TELEGRAM_SET_WEBHOOK_FAILED', detail: result.description || 'Telegram API rejected the request' }, 502);
  const admin = c.get('adminSession' as never) as { adminId: string };
  await recordAuditLog(c.env.DB, admin.adminId, 'SET_TELEGRAM_WEBHOOK', 'TELEGRAM_BOT', 'webhook', null, webhookUrl);
  return c.json({ ok: true, webhookUrl, telegramResult: result });
});
app.post('/api/admin/telegram/set-frontend-webhook', async (c) => {
  const token = c.env.FRONTEND_BOT_TOKEN;
  const secret = c.env.FRONTEND_BOT_WEBHOOK_SECRET;
  if (!token || !secret) return c.json({error:'FRONTEND_BOT_WEBHOOK_CONFIG_MISSING'},503);
  const origin = new URL(c.req.url).origin;
  const webhookUrl = `${origin}/api/telegram/frontend-webhook`;
  const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:webhookUrl,secret_token:secret,allowed_updates:['message']})});
  const result = await response.json() as {ok?:boolean;description?:string};
  if (!response.ok || !result.ok) return c.json({error:'FRONTEND_BOT_SET_WEBHOOK_FAILED',detail:result.description || 'Telegram API rejected the request'},502);
  const admin = c.get('adminSession' as never) as {adminId:string};
  await recordAuditLog(c.env.DB,admin.adminId,'SET_FRONTEND_TELEGRAM_WEBHOOK','TELEGRAM_BOT','frontend-webhook',null,webhookUrl);
  return c.json({ok:true,webhookUrl});
});

app.post('/api/admin/withdrawals/:orderNo/review', async (c) => {
if (c.env.ENABLE_REAL_PAYMENTS !== 'true') return c.json({ error: 'REAL_PAYMENTS_DISABLED' }, 503);
  const admin = c.get('adminSession' as never) as { adminId: string };
  const body = await c.req.json<{ decision?: 'APPROVE' | 'REJECT'; refundOnReject?: boolean; reason?: string }>();
  if (body.decision === 'APPROVE') {
    const result = await finalizeWithdrawalReview(c.env.DB, c.req.param('orderNo'), 'APPROVE', admin.adminId, body.reason || 'Confirmed manual payout', true, (uid,msg,key)=>{ c.executionCtx.waitUntil(sendTelegramUserNotice(c.env,c.env.DB,uid,msg,key)); return Promise.resolve(); });
    return c.json(result, result.ok ? 200 : 409);
  }
  if (body.decision === 'REJECT') {
    const refund = body.refundOnReject !== false;
    if (!refund && !body.reason?.trim()) return c.json({ error: 'NO_REFUND_REASON_REQUIRED' }, 400);
    const result = await finalizeWithdrawalReview(c.env.DB, c.req.param('orderNo'), 'REJECT', admin.adminId, body.reason, refund);
    return c.json(result, result.ok ? 200 : 409);
  }
  return c.json({ error: 'INVALID_REVIEW_DECISION' }, 400);
});

// Admin-managed 1.5x free-game boost. Payout remains based on the base bet.
app.put('/api/admin/games/:gameCode/features/free-game-boost', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const gameCode = c.req.param('gameCode');
  const body = await c.req.json<{enabled?:boolean}>();
  const game = await c.env.DB.prepare('SELECT code FROM games WHERE code=?').bind(gameCode).first();
  if (!game) return c.json({error:'GAME_NOT_FOUND'},404);
  const now = new Date().toISOString();
  const result = await c.env.DB.prepare(`UPDATE game_feature_configs SET is_enabled=?,trigger_probability_multiplier=1.5,bet_charge_multiplier=1.5,payout_stake_basis='BASE_BET',updated_by=?,updated_at=? WHERE game_code=? AND feature_key='FREE_GAME_BOOST'`)
    .bind(body.enabled ? 1 : 0,admin.adminId,now,gameCode).run();
  if (Number(result.meta?.changes||0)!==1) return c.json({error:'BOOST_CONFIG_NOT_FOUND'},404);
  await recordAuditLog(c.env.DB,admin.adminId,'UPDATE_FREE_GAME_BOOST','GAME_FEATURE',gameCode,null,JSON.stringify({enabled:Boolean(body.enabled),triggerProbabilityMultiplier:1.5,betChargeMultiplier:1.5,payoutStakeBasis:'BASE_BET'}));
  return c.json({ok:true,gameCode,enabled:Boolean(body.enabled),triggerProbabilityMultiplier:1.5,betChargeMultiplier:1.5,payoutStakeBasis:'BASE_BET'});
});

// Admin-managed Telegram / WhatsApp customer-service destinations.
app.put('/api/admin/support/config', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const body = await c.req.json<{telegram?:{url?:string;enabled?:boolean;status?:string};whatsapp?:{url?:string;enabled?:boolean;status?:string}}>();
  const validUrl = (value: string) => { try { const u=new URL(value); return (u.protocol==='https:' && (u.hostname==='t.me' || u.hostname.endsWith('.telegram.me') || u.hostname==='wa.me' || u.hostname==='api.whatsapp.com' || u.hostname==='web.whatsapp.com')); } catch { return false; } };
  const now = new Date().toISOString();
  const statements = [] as D1PreparedStatement[];
  for (const [key, value] of [['TELEGRAM',body.telegram],['WHATSAPP',body.whatsapp]] as const) {
    if (!value) continue;
    const url = String(value.url || '').trim();
    if (value.enabled && !validUrl(url)) return c.json({error:'INVALID_SUPPORT_URL',channel:key},400);
    const status = ['AVAILABLE','BUSY','OFFLINE'].includes(String(value.status)) ? String(value.status) : 'AVAILABLE';
    statements.push(c.env.DB.prepare('UPDATE support_channels SET contact_url=?,is_enabled=?,service_status=?,updated_by=?,updated_at=? WHERE channel_key=?').bind(url, value.enabled ? 1 : 0, status, admin.adminId, now, key));
  }
  if (!statements.length) return c.json({error:'SUPPORT_CONFIG_REQUIRED'},400);
  await c.env.DB.batch(statements);
  await recordAuditLog(c.env.DB,admin.adminId,'UPDATE_SUPPORT_CONFIG','SUPPORT_CHANNELS','all',null,JSON.stringify(body));
  return c.json({ok:true});
});

// Admin endpoints (protected by /api/admin/* middleware)
app.post('/api/admin/announcements', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const body = await c.req.json<{ titleTh?: string; bodyTh?: string; bannerAsset?: string; status?: 'DRAFT'|'PUBLISHED'|'ARCHIVED'; sortOrder?: number; publishAt?: string | null; unpublishAt?: string | null; loginPopup?: boolean; announcementNumber?: string }>();
  if ((!body.loginPopup && (!body.titleTh?.trim() || !body.bodyTh?.trim())) || (body.titleTh || '').length > 100 || (body.bodyTh || '').length > 5000) return c.json({ error: 'ANNOUNCEMENT_FIELDS_REQUIRED' }, 400);
  if (body.announcementNumber !== undefined && body.announcementNumber !== '' && !/^\d{1,10}$/.test(body.announcementNumber)) return c.json({error:'INVALID_ANNOUNCEMENT_NUMBER'},400);
  if (body.loginPopup && !body.announcementNumber) return c.json({error:'POPUP_REQUIRES_SEQUENCE'},400);
  if (body.loginPopup && body.status === 'PUBLISHED' && !body.bannerAsset) return c.json({error:'POPUP_IMAGE_REQUIRED_BEFORE_PUBLISH'},400);
  if (body.announcementNumber) { const duplicate = await c.env.DB.prepare('SELECT id FROM announcements WHERE announcement_number=?').bind(body.announcementNumber).first(); if (duplicate) return c.json({error:'ANNOUNCEMENT_NUMBER_ALREADY_USED'},409); }
  if (body.status && !['DRAFT','PUBLISHED','ARCHIVED'].includes(body.status)) return c.json({ error: 'INVALID_ANNOUNCEMENT_STATUS' }, 400);
  if (body.bannerAsset && !isSafePublicAssetPath(body.bannerAsset)) return c.json({ error: 'ANNOUNCEMENT_ASSET_MUST_BE_LOCAL' }, 400);
  if ((body.publishAt && !Number.isFinite(Date.parse(body.publishAt))) || (body.unpublishAt && !Number.isFinite(Date.parse(body.unpublishAt))) || (body.publishAt && body.unpublishAt && Date.parse(body.unpublishAt)<=Date.parse(body.publishAt))) return c.json({error:'INVALID_ANNOUNCEMENT_SCHEDULE'},400);
  const now = new Date().toISOString(); const id = `ann-${crypto.randomUUID()}`;
  await c.env.DB.prepare('INSERT INTO announcements (id,title_th,body_th,banner_asset,status,sort_order,publish_at,unpublish_at,login_popup,announcement_number,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id,(body.titleTh || '').trim(),(body.bodyTh || '').trim(),body.bannerAsset || null,body.status || 'DRAFT',Number.isInteger(body.sortOrder) ? body.sortOrder : 0,body.publishAt || null,body.unpublishAt || null,body.loginPopup ? 1 : 0,String(body.announcementNumber || ''),now,now).run();
  await recordAuditLog(c.env.DB,admin.adminId,'CREATE_ANNOUNCEMENT','ANNOUNCEMENT',id,null,JSON.stringify(body));
  return c.json({ ok:true,id });
});
app.put('/api/admin/announcements/:id', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const id = c.req.param('id');
  const body = await c.req.json<{ titleTh?: string; bodyTh?: string; bannerAsset?: string | null; status?: 'DRAFT'|'PUBLISHED'|'ARCHIVED'; sortOrder?: number; publishAt?: string | null; unpublishAt?: string | null; loginPopup?: boolean; announcementNumber?: string }>();
  if (body.announcementNumber !== undefined && body.announcementNumber !== '' && !/^\d{1,10}$/.test(body.announcementNumber)) return c.json({error:'INVALID_ANNOUNCEMENT_NUMBER'},400);
  if (body.titleTh !== undefined && (!body.titleTh.trim() || body.titleTh.length > 100)) return c.json({ error:'INVALID_ANNOUNCEMENT_TITLE' },400);
  if (body.bodyTh !== undefined && (!body.bodyTh.trim() || body.bodyTh.length > 5000)) return c.json({ error:'INVALID_ANNOUNCEMENT_BODY' },400);
  if (body.status !== undefined && !['DRAFT','PUBLISHED','ARCHIVED'].includes(body.status)) return c.json({ error:'INVALID_ANNOUNCEMENT_STATUS' },400);
  if (body.bannerAsset && !isSafePublicAssetPath(body.bannerAsset)) return c.json({ error:'ANNOUNCEMENT_ASSET_MUST_BE_LOCAL' },400);
  if ((body.publishAt && !Number.isFinite(Date.parse(body.publishAt))) || (body.unpublishAt && !Number.isFinite(Date.parse(body.unpublishAt)))) return c.json({error:'INVALID_ANNOUNCEMENT_SCHEDULE'},400);
  const old = await c.env.DB.prepare('SELECT * FROM announcements WHERE id=?').bind(id).first<Record<string,unknown>>();
  if (!old) return c.json({ error:'ANNOUNCEMENT_NOT_FOUND' },404);
  const nextPopup = body.loginPopup === undefined ? Number(old.login_popup) === 1 : body.loginPopup;
  const nextNumber = body.announcementNumber === undefined ? String(old.announcement_number || '') : body.announcementNumber;
  const nextBanner = body.bannerAsset === undefined ? String(old.banner_asset || '') : String(body.bannerAsset || '');
  if (body.announcementNumber && body.announcementNumber !== String(old.announcement_number || '')) { const duplicate = await c.env.DB.prepare('SELECT id FROM announcements WHERE announcement_number=? AND id<>?').bind(body.announcementNumber,id).first(); if (duplicate) return c.json({error:'ANNOUNCEMENT_NUMBER_ALREADY_USED'},409); }
  if (nextPopup && !nextNumber) return c.json({error:'POPUP_REQUIRES_SEQUENCE'},400);
  if (nextPopup && body.status === 'PUBLISHED' && !nextBanner) return c.json({error:'POPUP_IMAGE_REQUIRED_BEFORE_PUBLISH'},400);
  const nextPublish = body.publishAt === undefined ? old.publish_at as string | null : body.publishAt;
  const nextUnpublish = body.unpublishAt === undefined ? old.unpublish_at as string | null : body.unpublishAt;
  if (nextPublish && nextUnpublish && Date.parse(nextUnpublish)<=Date.parse(nextPublish)) return c.json({error:'INVALID_ANNOUNCEMENT_SCHEDULE'},400);
  await c.env.DB.prepare(`UPDATE announcements SET title_th=COALESCE(?,title_th),body_th=COALESCE(?,body_th),banner_asset=COALESCE(?,banner_asset),status=COALESCE(?,status),sort_order=COALESCE(?,sort_order),login_popup=COALESCE(?,login_popup),publish_at=?,unpublish_at=?,updated_at=? WHERE id=?`)
    .bind(body.titleTh?.trim() || null,body.bodyTh?.trim() || null,body.bannerAsset === undefined ? null : body.bannerAsset,body.status || null,body.sortOrder ?? null,body.loginPopup === undefined ? null : (body.loginPopup ? 1 : 0),body.publishAt === undefined ? old.publish_at as string | null : body.publishAt,body.unpublishAt === undefined ? old.unpublish_at as string | null : body.unpublishAt,new Date().toISOString(),id).run();
  if (body.announcementNumber !== undefined) await c.env.DB.prepare('UPDATE announcements SET announcement_number=? WHERE id=?').bind(body.announcementNumber,id).run();
  await recordAuditLog(c.env.DB,admin.adminId,'UPDATE_ANNOUNCEMENT','ANNOUNCEMENT',id,JSON.stringify(old),JSON.stringify(body));
  return c.json({ ok:true });
});
app.post('/api/admin/campaigns', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const body = await c.req.json<{ titleTh?: string; bodyTh?: string; bannerAsset?: string; campaignType?: string; wageringMultiplier?: number; startsAt?: string | null; endsAt?: string | null; status?: string }>();
  if (!body.titleTh?.trim() || !body.bodyTh?.trim() || body.titleTh.length > 100 || body.bodyTh.length > 5000) return c.json({ error:'CAMPAIGN_FIELDS_REQUIRED' },400);
  if (!['FREE','ACTIVITY','SURPRISE'].includes(body.campaignType || '')) return c.json({ error:'INVALID_CAMPAIGN_TYPE' },400);
  if (body.status !== undefined && !['DRAFT','PUBLISHED','ARCHIVED'].includes(body.status)) return c.json({error:'INVALID_CAMPAIGN_STATUS'},400);
  const multiplier = Number(body.wageringMultiplier ?? 0);
  if (!Number.isFinite(multiplier) || multiplier < 0 || multiplier > 100) return c.json({ error:'INVALID_WAGERING_MULTIPLIER' },400);
  if (body.bannerAsset && !isSafePublicAssetPath(body.bannerAsset)) return c.json({ error:'CAMPAIGN_ASSET_MUST_BE_LOCAL' },400);
  if ((body.startsAt && !Number.isFinite(Date.parse(body.startsAt))) || (body.endsAt && !Number.isFinite(Date.parse(body.endsAt))) || (body.startsAt && body.endsAt && Date.parse(body.endsAt)<=Date.parse(body.startsAt))) return c.json({error:'INVALID_CAMPAIGN_SCHEDULE'},400);
  const now = new Date().toISOString(); const id = `cmp-${crypto.randomUUID()}`;
  await c.env.DB.prepare('INSERT INTO campaigns (id,title_th,body_th,banner_asset,campaign_type,wagering_multiplier,starts_at,ends_at,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id,body.titleTh.trim(),body.bodyTh.trim(),body.bannerAsset || null,body.campaignType,multiplier,body.startsAt || null,body.endsAt || null,body.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',now,now).run();
  await recordAuditLog(c.env.DB,admin.adminId,'CREATE_CAMPAIGN','CAMPAIGN',id,null,JSON.stringify(body));
  return c.json({ ok:true,id });
});
app.put('/api/admin/campaigns/:id', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const id = c.req.param('id');
  const body = await c.req.json<{ titleTh?: string; bodyTh?: string; status?: string; wageringMultiplier?: number; startsAt?: string | null; endsAt?: string | null }>();
  if (body.status !== undefined && !['DRAFT','PUBLISHED','ARCHIVED'].includes(body.status)) return c.json({ error:'INVALID_CAMPAIGN_STATUS' },400);
  if (body.wageringMultiplier !== undefined && (!Number.isFinite(Number(body.wageringMultiplier)) || Number(body.wageringMultiplier)<0 || Number(body.wageringMultiplier)>100)) return c.json({ error:'INVALID_WAGERING_MULTIPLIER' },400);
  if ((body.startsAt && !Number.isFinite(Date.parse(body.startsAt))) || (body.endsAt && !Number.isFinite(Date.parse(body.endsAt)))) return c.json({error:'INVALID_CAMPAIGN_SCHEDULE'},400);
  if (body.titleTh !== undefined && (!body.titleTh.trim() || body.titleTh.length>100)) return c.json({error:'INVALID_CAMPAIGN_TITLE'},400);
  if (body.bodyTh !== undefined && (!body.bodyTh.trim() || body.bodyTh.length>5000)) return c.json({error:'INVALID_CAMPAIGN_BODY'},400);
  const old = await c.env.DB.prepare('SELECT * FROM campaigns WHERE id=?').bind(id).first<Record<string,unknown>>();
  if (!old) return c.json({ error:'CAMPAIGN_NOT_FOUND' },404);
  const nextStart = body.startsAt === undefined ? old.starts_at as string | null : body.startsAt;
  const nextEnd = body.endsAt === undefined ? old.ends_at as string | null : body.endsAt;
  if (nextStart && nextEnd && Date.parse(nextEnd)<=Date.parse(nextStart)) return c.json({error:'INVALID_CAMPAIGN_SCHEDULE'},400);
  await c.env.DB.prepare('UPDATE campaigns SET title_th=COALESCE(?,title_th),body_th=COALESCE(?,body_th),status=COALESCE(?,status),wagering_multiplier=COALESCE(?,wagering_multiplier),starts_at=?,ends_at=?,updated_at=? WHERE id=?')
    .bind(body.titleTh?.trim() || null,body.bodyTh?.trim() || null,body.status || null,body.wageringMultiplier ?? null,body.startsAt === undefined ? old.starts_at as string | null : body.startsAt,body.endsAt === undefined ? old.ends_at as string | null : body.endsAt,new Date().toISOString(),id).run();
  await recordAuditLog(c.env.DB,admin.adminId,'UPDATE_CAMPAIGN','CAMPAIGN',id,JSON.stringify(old),JSON.stringify(body));
  return c.json({ ok:true });
});
app.post('/api/admin/inbox/dispatch', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const body = await c.req.json<{ recipientMode?: 'SINGLE'|'ALL'; userId?: string; title?: string; message?: string; targetPath?: string }>();
  if (!body.title?.trim() || !body.message?.trim() || body.title.length>100 || body.message.length>3000) return c.json({ error:'INBOX_FIELDS_REQUIRED' },400);
  if (body.targetPath && !/^\/(home|games|wallet|deposit|withdraw|transactions|rewards|profile|profile-edit|bank-cards|security|checkin|notifications|vip|rescue|wheel)(\/[A-Za-z0-9_-]+)?$/.test(body.targetPath)) return c.json({ error:'INVALID_INBOX_TARGET_PATH' },400);
  let recipients: Array<{id:string}>;
  if (body.recipientMode === 'SINGLE') {
    if (!body.userId) return c.json({ error:'USER_ID_REQUIRED' },400);
    const user = await c.env.DB.prepare("SELECT id FROM users WHERE id=? AND status='ACTIVE'").bind(body.userId).first<{id:string}>();
    if (!user) return c.json({ error:'ACTIVE_USER_NOT_FOUND' },404);
    recipients=[user];
  } else if (body.recipientMode === 'ALL') {
    const rows = await c.env.DB.prepare("SELECT id FROM users WHERE status='ACTIVE' ORDER BY created_at ASC").all<{id:string}>();
    recipients=rows.results || [];
  } else return c.json({ error:'INVALID_RECIPIENT_MODE' },400);
  const now = new Date().toISOString();
  for (let i=0;i<recipients.length;i+=40) {
    const batch: D1PreparedStatement[]=[];
    for (const user of recipients.slice(i,i+40)) {
      const inboxId = `inb-${crypto.randomUUID()}`;
      batch.push(c.env.DB.prepare('INSERT INTO inbox_messages (id,user_id,title,body,message_type,target_path,is_read,created_at) VALUES (?,?,?,?,?,?,0,?)')
        .bind(inboxId,user.id,body.title.trim(),body.message.trim(),'SYSTEM',body.targetPath || null,now));
      batch.push(c.env.DB.prepare('INSERT INTO user_notifications (id,user_id,title,body,category,is_read,created_at,source_inbox_message_id) VALUES (?,?,?,?,?,0,?,?)')
        .bind(`ntf-${crypto.randomUUID()}`,user.id,body.title.trim(),body.message.trim(),'SYSTEM',now,inboxId));
    }
    if (batch.length) await c.env.DB.batch(batch);
  }
  await recordAuditLog(c.env.DB,admin.adminId,'DISPATCH_INBOX','INBOX',`dispatch-${crypto.randomUUID()}`,null,JSON.stringify({recipientMode:body.recipientMode,count:recipients.length,title:body.title}));
  return c.json({ok:true,recipientCount:recipients.length});
});
app.put('/api/admin/risk/settings/:key', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const key = c.req.param('key');
  const ranges: Record<string,[number,number]> = {
    login_attempt_limit:[3,20], login_lock_minutes:[1,120], deposit_order_ttl_minutes:[5,120],
    new_wallet_withdraw_cooldown_hours:[1,72], global_rate_limit_per_minute:[30,600],
    deposit_min_amount:[1,100000], deposit_max_amount:[100,5000000], withdraw_min_amount:[1,100000], withdraw_max_amount:[100,5000000],
    withdraw_daily_max_amount:[100,10000000], withdraw_turnover_multiplier:[0,50]
  };
  if (!ranges[key]) return c.json({error:'RISK_SETTING_NOT_EDITABLE'},404);
  const body = await c.req.json<{ value?: number }>();
  const value = Number(body.value); const [min,max] = ranges[key];
  if (!Number.isFinite(value) || value < min || value > max) return c.json({error:'RISK_SETTING_OUT_OF_RANGE',min,max},400);
  const old = await c.env.DB.prepare('SELECT setting_value FROM risk_settings WHERE setting_key=?').bind(key).first<{setting_value:string}>();
  const now = new Date().toISOString();
  await c.env.DB.prepare('INSERT INTO risk_settings (setting_key,setting_value,updated_at,updated_by) VALUES (?,?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at,updated_by=excluded.updated_by')
    .bind(key,String(value),now,admin.adminId).run();
  await recordAuditLog(c.env.DB,admin.adminId,'UPDATE_RISK_SETTING','RISK_SETTING',key,old?.setting_value || null,String(value));
  return c.json({ok:true,key,value});
});

app.put('/api/admin/risk/events/:id', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const body = await c.req.json<{ status?: 'OPEN'|'RESOLVED'|'IGNORED' }>();
  if (!['OPEN','RESOLVED','IGNORED'].includes(body.status || '')) return c.json({error:'INVALID_RISK_STATUS'},400);
  const old = await c.env.DB.prepare('SELECT status FROM risk_events WHERE id=?').bind(c.req.param('id')).first<{status:string}>();
  if (!old) return c.json({error:'RISK_EVENT_NOT_FOUND'},404);
  await c.env.DB.prepare('UPDATE risk_events SET status=?,resolved_at=?,resolved_by=? WHERE id=?')
    .bind(body.status,body.status==='OPEN'?null:new Date().toISOString(),body.status==='OPEN'?null:admin.adminId,c.req.param('id')).run();
  await recordAuditLog(c.env.DB,admin.adminId,'UPDATE_RISK_EVENT','RISK_EVENT',c.req.param('id'),old.status,body.status ?? null);
  return c.json({ok:true});
});

app.get('/api/admin/overview', async (c) => {
const users = await c.env.DB
.prepare(
`SELECT u.id, u.username, u.status, u.vip_level, u.created_at, p.nickname, p.bound_name, p.phone, w.available_balance, w.frozen_balance FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id LEFT JOIN wallet_accounts w ON w.user_id = u.id ORDER BY u.created_at DESC LIMIT 50`
)
.all();
const games = await c.env.DB
.prepare(
`SELECT g.*, gc.theoretical_rtp, gc.configured_rtp, gc.supports_platform_rtp_edit, gc.provider_endpoint, gc.payout_table_json FROM games g LEFT JOIN game_configs gc ON gc.game_id = g.id ORDER BY g.category_code ASC, g.sort_order ASC`
)
.all();
const deposits = await c.env.DB
.prepare(
`SELECT d.*, p.proof_image_url, p.tx_hash_or_ref FROM deposit_orders d LEFT JOIN deposit_proofs p ON p.deposit_order_id = d.id ORDER BY d.created_at DESC LIMIT 30`
)
.all();
const withdrawals = await c.env.DB
.prepare(
`SELECT w.*, a.bank_or_wallet_name, a.account_number, a.account_holder_name FROM withdrawal_orders w LEFT JOIN user_payment_accounts a ON a.id = w.payment_account_id ORDER BY w.created_at DESC LIMIT 30`
)
.all();
const rewardRules = await c.env.DB.prepare('SELECT * FROM reward_rules ORDER BY reward_type ASC').all();
const lossReturnTiers = await c.env.DB.prepare('SELECT * FROM loss_return_tiers ORDER BY sort_order ASC').all();
const lossReturnSetting = await c.env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='loss_return_enabled'").first<{ setting_value: string }>();
const announcements = await c.env.DB.prepare('SELECT * FROM announcements ORDER BY created_at DESC LIMIT 50').all();
const campaigns = await c.env.DB.prepare('SELECT * FROM campaigns ORDER BY created_at DESC LIMIT 50').all();
const riskEvents = await c.env.DB.prepare(`SELECT r.*,u.username FROM risk_events r LEFT JOIN users u ON u.id=r.user_id ORDER BY r.created_at DESC LIMIT 100`).all();
const riskSettings = await c.env.DB.prepare('SELECT * FROM risk_settings ORDER BY setting_key ASC').all();
const inboxRecent = await c.env.DB.prepare('SELECT * FROM inbox_messages ORDER BY created_at DESC LIMIT 50').all();
const rewardJobs = await c.env.DB.prepare('SELECT * FROM reward_jobs ORDER BY started_at DESC LIMIT 20').all();
const auditLogs = await c.env.DB.prepare('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 40').all();
const depositMethods = await c.env.DB.prepare('SELECT * FROM deposit_methods ORDER BY is_active DESC, updated_at DESC').all();
const supportChannels = await c.env.DB.prepare('SELECT * FROM support_channels ORDER BY channel_key ASC').all();
const gameFeatureConfigs = await c.env.DB.prepare('SELECT * FROM game_feature_configs ORDER BY game_code,feature_key').all();
const globalRtpSetting = await c.env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='global_default_rtp'").first<{setting_value:string}>();
const gameCategories = await c.env.DB.prepare('SELECT code,name,configured_rtp FROM game_categories ORDER BY sort_order').all();
const [usersCount, pendingDeposits, pendingWithdrawals, gamesCount, maintenanceCount] = await Promise.all([
  c.env.DB.prepare('SELECT COUNT(*) AS total FROM users').first<{ total: number }>(),
  c.env.DB.prepare("SELECT COUNT(*) AS total FROM deposit_orders WHERE status='PENDING_MANUAL_REVIEW'").first<{ total: number }>(),
  c.env.DB.prepare("SELECT COUNT(*) AS total FROM withdrawal_orders WHERE status='PENDING_REVIEW'").first<{ total: number }>(),
  c.env.DB.prepare('SELECT COUNT(*) AS total FROM games').first<{ total: number }>(),
  c.env.DB.prepare('SELECT COUNT(*) AS total FROM games WHERE is_maintenance=1').first<{ total: number }>()
]);
return c.json({
stats: {
usersTotal: Number(usersCount?.total || 0),
pendingDepositsCount: Number(pendingDeposits?.total || 0),
pendingWithdrawalsCount: Number(pendingWithdrawals?.total || 0),
gamesTotal: Number(gamesCount?.total || 0),
maintenanceGamesCount: Number(maintenanceCount?.total || 0)
},
users: users.results || [],
games: games.results || [],
deposits: deposits.results || [],
withdrawals: withdrawals.results || [],
depositMethods: depositMethods.results || [],
supportChannels: supportChannels.results || [],
gameFeatureConfigs: gameFeatureConfigs.results || [],
globalRtp: Number(globalRtpSetting?.setting_value || 96),
gameCategories: gameCategories.results || [],
rewardRules: rewardRules.results || [],
lossReturnTiers: lossReturnTiers.results || [],
lossReturnEnabled: lossReturnSetting?.setting_value !== '0',
announcements: announcements.results || [],
campaigns: campaigns.results || [],
riskEvents: riskEvents.results || [],
riskSettings: riskSettings.results || [],
inboxRecent: inboxRecent.results || [],
rewardJobs: rewardJobs.results || [],
auditLogs: auditLogs.results || []
});
});
app.patch('/api/admin/users/:userId', async (c) => {
const admin = c.get('adminSession' as never) as { adminId: string };
const userId = c.req.param('userId');
const body = await c.req.json<{ status?: 'ACTIVE' | 'SUSPENDED'; vipLevel?: number }>();
const existing = await c.env.DB.prepare('SELECT status, vip_level FROM users WHERE id = ?').bind(userId).first<{ status: string; vip_level: number }>();
if (!existing) return c.json({ error: 'USER_NOT_FOUND' }, 404);
if (body.status !== undefined && body.status !== 'ACTIVE' && body.status !== 'SUSPENDED') return c.json({ error: 'INVALID_USER_STATUS' }, 400);
if (body.vipLevel !== undefined && (!Number.isInteger(Number(body.vipLevel)) || Number(body.vipLevel) < 0 || Number(body.vipLevel) > 5)) return c.json({ error: 'INVALID_VIP_LEVEL' }, 400);
if (body.status === undefined && body.vipLevel === undefined) return c.json({ error: 'NO_USER_FIELDS_TO_UPDATE' }, 400);
const now = new Date().toISOString();
await c.env.DB.prepare('UPDATE users SET status = COALESCE(?, status), vip_level = COALESCE(?, vip_level), vip_manual = CASE WHEN ? IS NULL THEN vip_manual ELSE 1 END, updated_at = ? WHERE id = ?')
.bind(body.status || null, body.vipLevel !== undefined ? Number(body.vipLevel) : null, body.vipLevel !== undefined ? Number(body.vipLevel) : null, now, userId).run();
if (body.status === 'SUSPENDED') await c.env.DB.prepare('DELETE FROM user_sessions WHERE user_id=?').bind(userId).run();
await recordAuditLog(c.env.DB, admin.adminId, 'UPDATE_USER', 'USER', userId, `${existing.status}/VIP${existing.vip_level}`, `${body.status || existing.status}/VIP${body.vipLevel ?? existing.vip_level}`);
if (body.status !== undefined && body.status !== existing.status) await notifyUser(c.env.DB, userId, 'อัปเดตสถานะบัญชีแล้ว', body.status === 'SUSPENDED' ? 'บัญชีของคุณถูกระงับการใช้งาน หากมีข้อสงสัยกรุณาติดต่อฝ่ายบริการลูกค้า' : 'บัญชีของคุณกลับมาใช้งานได้ตามปกติแล้ว');
return c.json({ ok: true });
});
app.post('/api/admin/deposits/:orderNo/review', async (c) => {
if (c.env.ENABLE_REAL_PAYMENTS !== 'true') return c.json({ error: 'REAL_PAYMENTS_DISABLED' }, 503);
const admin = c.get('adminSession' as never) as { adminId: string };
const orderNo = c.req.param('orderNo');
const body = await c.req.json<{ decision: 'APPROVE' | 'REJECT'; remark?: string }>();
if (body.decision !== 'APPROVE' && body.decision !== 'REJECT') {
return c.json({ error: 'INVALID_DECISION' }, 400);
}
const result = await finalizeDepositReview(c.env.DB, orderNo, body.decision, admin.adminId, body.remark);
return c.json(result, result.code as 200 | 404 | 409);
});

app.post('/api/integrations/thaipay/v1/handshake', async (c) => {
  const secret = c.env.THAIPAY_INTEGRATION_SECRET;
  const expectedKeyId = c.env.THAIPAY_INTEGRATION_KEY_ID || 'chanad-thaipay-v1';
  if (!secret || secret.length < 32) return c.json({error:'THAIPAY_INTEGRATION_NOT_CONFIGURED'},503);
  const keyId = c.req.header('X-CHANAD-KEY-ID') || '';
  const timestamp = c.req.header('X-CHANAD-TIMESTAMP') || '';
  const nonce = c.req.header('X-CHANAD-NONCE') || '';
  const signature = (c.req.header('X-CHANAD-SIGNATURE') || '').toLowerCase();
  const ts = Number(timestamp);
  if (keyId !== expectedKeyId || !Number.isInteger(ts) || Math.abs(Math.floor(Date.now()/1000)-ts)>300 || !/^[A-Za-z0-9_-]{16,128}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(signature)) return c.json({error:'INVALID_INTEGRATION_AUTH'},401);
  const rawBody = await c.req.text();
  const bodyHash = await sha256Hex(rawBody);
  const canonical = `POST\n/api/integrations/thaipay/v1/handshake\n${timestamp}\n${nonce}\n${bodyHash}`;
  const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(canonical)));
  const expected = Array.from(mac).map(b=>b.toString(16).padStart(2,'0')).join('');
  if (!constantTimeEqual(signature,expected)) return c.json({error:'INVALID_INTEGRATION_SIGNATURE'},401);
  let body: {protocol?:string;bot_id?:string;bot_username?:string;capabilities?:string[]};
  try { body = JSON.parse(rawBody); } catch { return c.json({error:'INVALID_HANDSHAKE_BODY'},400); }
  if (body.protocol !== 'chanad-thaipay-v1' || !body.bot_id || !body.bot_username || !Array.isArray(body.capabilities) || !body.capabilities.includes('callback.signed')) return c.json({error:'INCOMPATIBLE_THAIPAY_PROTOCOL'},400);
  const replay = await c.env.DB.prepare('SELECT event_id FROM thaipay_integration_events WHERE nonce=?').bind(nonce).first();
  if (replay) return c.json({error:'INTEGRATION_NONCE_REPLAY'},409);
  const eventId = `handshake-${nonce}`;
  try {
    await c.env.DB.prepare(`INSERT INTO thaipay_integration_events(id,event_id,event_type,order_id,payload_hash,nonce,received_at,status)
      VALUES(?,?, 'HANDSHAKE','integration',?,?,?,'ACCEPTED')`).bind(`tpi-${crypto.randomUUID()}`,eventId,bodyHash,nonce,new Date().toISOString()).run();
  } catch { return c.json({error:'INTEGRATION_NONCE_REPLAY'},409); }
  const challengeBytes = crypto.getRandomValues(new Uint8Array(24));
  const challenge = Array.from(challengeBytes).map(b=>b.toString(16).padStart(2,'0')).join('');
  return c.json({protocol:'chanad-thaipay-v1',accepted:true,integration_id:'chanad-thaipay-maintenance',challenge,
    required_capabilities:['deposit.create','deposit.status','withdrawal.create','withdrawal.status','callback.signed'],
    service_status:'MAINTENANCE',transactions_enabled:false,server_time:new Date().toISOString()});
});

app.post('/api/integrations/thaipay/v1/callbacks', async (c) => {
  const secret = c.env.THAIPAY_INTEGRATION_SECRET;
  const expectedKeyId = c.env.THAIPAY_INTEGRATION_KEY_ID || 'chanad-thaipay-v1';
  if (!secret || secret.length < 32) return c.json({error:'THAIPAY_INTEGRATION_NOT_CONFIGURED'},503);
  const keyId = c.req.header('X-CHANAD-KEY-ID') || '';
  const timestamp = c.req.header('X-CHANAD-TIMESTAMP') || '';
  const nonce = c.req.header('X-CHANAD-NONCE') || '';
  const signature = (c.req.header('X-CHANAD-SIGNATURE') || '').toLowerCase();
  const ts = Number(timestamp);
  if (keyId !== expectedKeyId || !Number.isInteger(ts) || Math.abs(Math.floor(Date.now()/1000)-ts)>300 || !/^[A-Za-z0-9_-]{16,128}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(signature)) return c.json({error:'INVALID_INTEGRATION_AUTH'},401);
  const rawBody = await c.req.text();
  const bodyHash = await sha256Hex(rawBody);
  const canonical = `POST\n/api/integrations/thaipay/v1/callbacks\n${timestamp}\n${nonce}\n${bodyHash}`;
  const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(canonical)));
  const expected = Array.from(mac).map(b=>b.toString(16).padStart(2,'0')).join('');
  if (!constantTimeEqual(signature,expected)) return c.json({error:'INVALID_INTEGRATION_SIGNATURE'},401);
  let body: {event_id?:string;event_type?:string;order_id?:string};
  try { body = JSON.parse(rawBody); } catch { return c.json({error:'INVALID_CALLBACK_BODY'},400); }
  const eventId = String(body.event_id || ''), eventType = String(body.event_type || ''), orderId = String(body.order_id || '');
  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(eventId) || !/^[A-Z][A-Z0-9_.-]{2,63}$/.test(eventType) || !/^[A-Za-z0-9._:-]{4,128}$/.test(orderId)) return c.json({error:'INVALID_CALLBACK_FIELDS'},400);
  const existing = await c.env.DB.prepare('SELECT payload_hash FROM thaipay_integration_events WHERE event_id=?').bind(eventId).first<{payload_hash:string}>();
  if (existing) return existing.payload_hash === bodyHash ? c.json({ok:true,duplicate:true,eventId}) : c.json({error:'CALLBACK_EVENT_ID_CONFLICT'},409);
  const nonceUsed = await c.env.DB.prepare('SELECT event_id FROM thaipay_integration_events WHERE nonce=?').bind(nonce).first();
  if (nonceUsed) return c.json({error:'INTEGRATION_NONCE_REPLAY'},409);
  try {
    await c.env.DB.prepare(`INSERT INTO thaipay_integration_events(id,event_id,event_type,order_id,payload_hash,nonce,received_at,status)
      VALUES(?,?,?,?,?,?,?,'RECEIVED')`).bind(`tpi-${crypto.randomUUID()}`,eventId,eventType,orderId,bodyHash,nonce,new Date().toISOString()).run();
  } catch { return c.json({error:'CALLBACK_EVENT_CONFLICT'},409); }
  return c.json({ok:true,accepted:true,eventId,processing:'MAINTENANCE_QUEUE_ONLY'});
});

app.get('/api/thaipay/status', async (c) => {
  const row = await c.env.DB.prepare('SELECT status,transactions_enabled,deposit_enabled,withdrawal_enabled,transfer_enabled,deposit_address,reserve_address,network,bot_username FROM thaipay_bot_config WHERE id=1').first<any>();
  const ready = Boolean(row && row.status === 'READY' && Number(row.transactions_enabled) === 1);
  return c.json({service:'THAIPAY',status:row?.status || 'MAINTENANCE',maintenance:!ready,
    depositEnabled:ready && Number(row.deposit_enabled)===1,withdrawalEnabled:ready && Number(row.withdrawal_enabled)===1,
    transferEnabled:ready && Number(row.transfer_enabled)===1,network:row?.network || 'TRON_TRC20',
    depositAddress:row?.deposit_address || 'TJVPPGdjLEBPDYarMtbKQkPMB1mz2k1VgB',reserveAddress:row?.reserve_address || 'TUpcn7Z2w7DmFJLVkJZ6KpcMR9sZ5dbJ71',botUsername:row?.bot_username || null});
});
app.get('/api/admin/thaipay/config', async (c) => {
  const row = await c.env.DB.prepare('SELECT bot_id,bot_username,status,transactions_enabled,deposit_enabled,withdrawal_enabled,transfer_enabled,deposit_address,reserve_address,network,updated_at FROM thaipay_bot_config WHERE id=1').first<any>();
  return c.json({configured:Boolean(row),botId:row?.bot_id || null,botUsername:row?.bot_username || null,status:row?.status || 'MAINTENANCE',transactionsEnabled:Boolean(row?.transactions_enabled),depositEnabled:Boolean(row?.deposit_enabled),withdrawalEnabled:Boolean(row?.withdrawal_enabled),transferEnabled:Boolean(row?.transfer_enabled),depositAddress:row?.deposit_address || 'TJVPPGdjLEBPDYarMtbKQkPMB1mz2k1VgB',reserveAddress:row?.reserve_address || 'TUpcn7Z2w7DmFJLVkJZ6KpcMR9sZ5dbJ71',network:row?.network || 'TRON_TRC20',updatedAt:row?.updated_at || null});
});
app.patch('/api/admin/thaipay/settings', async (c) => {
  const admin = c.get('adminSession' as never) as {adminId:string};
  const body = await c.req.json<{status?:string;transactionsEnabled?:boolean;depositEnabled?:boolean;withdrawalEnabled?:boolean;transferEnabled?:boolean;depositAddress?:string;reserveAddress?:string}>();
  const current = await c.env.DB.prepare('SELECT id FROM thaipay_bot_config WHERE id=1').first();
  if (!current) return c.json({error:'THAIPAY_BOT_NOT_CONFIGURED'},409);
  const status = body.status === undefined ? undefined : String(body.status);
  if (status !== undefined && !['MAINTENANCE','READY','DISABLED'].includes(status)) return c.json({error:'INVALID_THAIPAY_STATUS'},400);
  const depositAddress = body.depositAddress === undefined ? undefined : String(body.depositAddress).trim();
  const reserveAddress = body.reserveAddress === undefined ? undefined : String(body.reserveAddress).trim();
  const tron = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
  if (depositAddress !== undefined && !tron.test(depositAddress)) return c.json({error:'INVALID_TRON_DEPOSIT_ADDRESS'},400);
  if (reserveAddress !== undefined && !tron.test(reserveAddress)) return c.json({error:'INVALID_TRON_RESERVE_ADDRESS'},400);
  if (body.transactionsEnabled === true || status === 'READY' || body.depositEnabled || body.withdrawalEnabled || body.transferEnabled) return c.json({error:'LIVE_TRANSACTIONS_NOT_READY',message:'Live transactions remain locked until TRON signing, broadcasting, confirmations and callback integration pass acceptance.'},409);
  const now = new Date().toISOString();
  await c.env.DB.prepare(`UPDATE thaipay_bot_config SET status=COALESCE(?,status),transactions_enabled=0,deposit_enabled=0,withdrawal_enabled=0,transfer_enabled=0,deposit_address=COALESCE(?,deposit_address),reserve_address=COALESCE(?,reserve_address),updated_at=?,updated_by=? WHERE id=1`)
    .bind(status || null,depositAddress || null,reserveAddress || null,now,admin.adminId).run();
  await recordAuditLog(c.env.DB,admin.adminId,'UPDATE_THAIPAY_MAINTENANCE','THAIPAY_CONFIG','member-bot',null,JSON.stringify({status:status || 'UNCHANGED',transactionsEnabled:false,depositAddress:depositAddress || 'UNCHANGED',reserveAddress:reserveAddress || 'UNCHANGED'}));
  return c.json({ok:true,status:status || 'MAINTENANCE',transactionsEnabled:false,depositEnabled:false,withdrawalEnabled:false,transferEnabled:false});
});
app.post('/api/admin/thaipay/config', async (c) => {
  const admin = c.get('adminSession' as never) as {adminId:string};
  const body = await c.req.json<{botToken?:string}>();
  const botToken = String(body.botToken || '').trim();
  if (botToken === c.env.FRONTEND_BOT_TOKEN || botToken === c.env.ADMIN_BOT_TOKEN) return c.json({error:'THAIPAY_BOT_TOKEN_MUST_BE_DEDICATED'},409);
  if (botToken.length < 30 || botToken.length > 256 || /\s/.test(botToken)) return c.json({error:'INVALID_THAIPAY_BOT_TOKEN_FORMAT'},400);
  if (!c.env.THAIPAY_CONFIG_ENCRYPTION_KEY || c.env.THAIPAY_CONFIG_ENCRYPTION_KEY.length < 32) return c.json({error:'THAIPAY_CONFIG_ENCRYPTION_NOT_CONFIGURED'},503);
  let bot: {ok?:boolean;result?:{id?:number;is_bot?:boolean;username?:string}};
  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    bot = await response.json() as {ok?:boolean;result?:{id?:number;is_bot?:boolean;username?:string}};
    if (!response.ok || !bot.ok || !bot.result?.is_bot || !bot.result.id || !bot.result.username) return c.json({error:'INVALID_THAIPAY_BOT_TOKEN'},400);
  } catch { return c.json({error:'THAIPAY_BOT_VALIDATION_UNAVAILABLE'},502); }
  const ciphertext = await encryptConfigSecret(botToken,c.env.THAIPAY_CONFIG_ENCRYPTION_KEY);
  const now = new Date().toISOString();
  await c.env.DB.prepare(`INSERT INTO thaipay_bot_config(id,bot_token_ciphertext,bot_id,bot_username,status,transactions_enabled,updated_at,updated_by)
    VALUES(1,?,?,?,'MAINTENANCE',0,?,?) ON CONFLICT(id) DO UPDATE SET bot_token_ciphertext=excluded.bot_token_ciphertext,bot_id=excluded.bot_id,bot_username=excluded.bot_username,status='MAINTENANCE',transactions_enabled=0,deposit_enabled=0,withdrawal_enabled=0,transfer_enabled=0,updated_at=excluded.updated_at,updated_by=excluded.updated_by`)
    .bind(ciphertext,String(bot.result.id),bot.result.username,now,admin.adminId).run();
  await recordAuditLog(c.env.DB,admin.adminId,'CONFIGURE_THAIPAY_BOT','THAIPAY_CONFIG','member-bot',null,JSON.stringify({botId:String(bot.result.id),botUsername:bot.result.username,status:'MAINTENANCE',transactionsEnabled:false}));
  return c.json({ok:true,configured:true,botUsername:bot.result.username,status:'MAINTENANCE',transactionsEnabled:false,message:'Bot Token ผ่านการตรวจสอบและบันทึกแบบเข้ารหัสแล้ว แต่ THAIPAY ยังคงอยู่ในสถานะปิดปรับปรุงและยังไม่สร้างรายการฝากหรือถอน'});
});

app.post('/api/admin/deposit-channels', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const body = await c.req.json<{ id?: string; channelCode: string; title: string; channelType: string; accountName?: string; accountNo?: string; qrImageUrl?: string; paymentInstructions?: string; iconDataUrl: string; isActive: boolean; isPinned: boolean; isRecommended: boolean; displayOrder?: number; promoPercent?: number; minOrderAmount?: number; maxOrderAmount?: number; minPromoAmount?: number|null; maxPromoAmount?: number|null; description?: string; networkName?: string }>();
  const code = String(body.channelCode || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{1,23}$/.test(code)) return c.json({error:'INVALID_CHANNEL_CODE'},400);
  if (!body.title?.trim() || !validDepositIconDataUrl(body.iconDataUrl)) return c.json({error:'CHANNEL_TITLE_OR_ICON_INVALID',iconRule:'PNG 96×96 pixels, max 64KB'},400);
  if (body.qrImageUrl && !isSafePublicAssetPath(body.qrImageUrl)) return c.json({error:'INVALID_QR_IMAGE_PATH'},400);
  if (body.isActive && code === 'THAIQR' && !String(body.accountNo || '').trim() && !String(body.qrImageUrl || '').trim()) return c.json({error:'ACTIVE_CHANNEL_PAYMENT_DETAILS_REQUIRED'},400);
  if (body.isActive && code !== 'THAIPAY' && code !== 'THAIQR' && !String(body.accountNo || '').trim()) return c.json({error:'ACTIVE_CHANNEL_WALLET_REQUIRED'},400);
  if (body.isActive && code === 'USDT' && !String(body.networkName || '').trim()) return c.json({error:'USDT_NETWORK_REQUIRED'},400);
  const min = Number(body.minOrderAmount ?? 1), max = Number(body.maxOrderAmount ?? 500000), promo = Number(body.promoPercent ?? 0);
  if (!Number.isFinite(min)||!Number.isFinite(max)||min<1||max<min||max>50000000) return c.json({error:'INVALID_CHANNEL_LIMITS'},400);
  if (!Number.isFinite(promo)||promo<0||promo>100) return c.json({error:'INVALID_PROMO_PERCENT'},400);
  const promoMin = body.minPromoAmount == null ? null : Number(body.minPromoAmount);
  const promoMax = body.maxPromoAmount == null ? null : Number(body.maxPromoAmount);
  if ((promoMin !== null && (!Number.isFinite(promoMin) || promoMin < 0)) || (promoMax !== null && (!Number.isFinite(promoMax) || promoMax < 0)) || (promoMin !== null && promoMax !== null && promoMax < promoMin)) return c.json({error:'INVALID_PROMO_AMOUNT_RANGE'},400);
  const order = body.isPinned ? Number(body.displayOrder) : 999;
  if (body.isPinned && (!Number.isInteger(order)||order<1||order>99)) return c.json({error:'INVALID_PIN_ORDER'},400);
  if (body.isPinned) {
    const conflict = await c.env.DB.prepare('SELECT id FROM deposit_methods WHERE is_active=1 AND is_pinned=1 AND display_order=? AND id<>?').bind(order,body.id||'').first();
    if (conflict) return c.json({error:'PIN_ORDER_ALREADY_USED',order},409);
  }
  const now = new Date().toISOString();
  const id = body.id || `dm-${crypto.randomUUID()}`;
  try {
    await c.env.DB.prepare(`INSERT INTO deposit_methods (id,title,channel_type,account_name,account_no,qr_image_url,payment_instructions,is_active,updated_at,channel_code,icon_data_url,is_pinned,is_recommended,display_order,promo_percent,min_order_amount,max_order_amount,min_promo_amount,max_promo_amount,display_description,network_name)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(channel_code) DO UPDATE SET title=excluded.title,channel_type=excluded.channel_type,account_name=excluded.account_name,account_no=excluded.account_no,qr_image_url=excluded.qr_image_url,payment_instructions=excluded.payment_instructions,is_active=excluded.is_active,updated_at=excluded.updated_at,icon_data_url=excluded.icon_data_url,is_pinned=excluded.is_pinned,is_recommended=excluded.is_recommended,display_order=excluded.display_order,promo_percent=excluded.promo_percent,min_order_amount=excluded.min_order_amount,max_order_amount=excluded.max_order_amount,min_promo_amount=excluded.min_promo_amount,max_promo_amount=excluded.max_promo_amount,display_description=excluded.display_description,network_name=excluded.network_name`)
      .bind(id,body.title.trim(),body.channelType||code,body.accountName||'',body.accountNo||'',body.qrImageUrl||'',body.paymentInstructions||'',body.isActive?1:0,now,code,body.iconDataUrl,body.isPinned?1:0,body.isRecommended?1:0,order,promo,min,max,promoMin,promoMax,String(body.description||'').slice(0,500),String(body.networkName||'').slice(0,80)).run();
  } catch { return c.json({error:'DEPOSIT_CHANNEL_SAVE_CONFLICT'},409); }
  await recordAuditLog(c.env.DB,admin.adminId,'SAVE_DEPOSIT_CHANNEL','DEPOSIT_CHANNEL',code,null,JSON.stringify({active:body.isActive,pinned:body.isPinned,order,promoPercent:promo}));
  return c.json({ok:true,id,channelCode:code});
});

app.post('/api/admin/deposit-method', async (c) => {
const admin = c.get('adminSession' as never) as { adminId: string };
const body = await c.req.json<{
title: string;
channelType: string;
accountName: string;
accountNo: string;
qrImageUrl?: string;
paymentInstructions: string;
}>();
if (!body.title?.trim() || !body.accountName?.trim() || !body.accountNo?.trim()) {
return c.json({ error: 'DEPOSIT_METHOD_FIELDS_REQUIRED' }, 400);
}
const now = new Date().toISOString();
const methodId = `dm-${crypto.randomUUID()}`;
await c.env.DB.batch([
c.env.DB.prepare('UPDATE deposit_methods SET is_active = 0, updated_at = ?').bind(now),
c.env.DB
.prepare(
'INSERT INTO deposit_methods (id, title, channel_type, account_name, account_no, qr_image_url, payment_instructions, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)'
)
.bind(
methodId,
body.title.trim(),
body.channelType || 'BANK_TRANSFER',
body.accountName.trim(),
body.accountNo.trim(),
body.qrImageUrl || '/assets/icons/deposit-piggy.svg',
body.paymentInstructions || '',
now
)
]);
await recordAuditLog(c.env.DB, admin.adminId, 'SWITCH_DEPOSIT_METHOD', 'DEPOSIT_METHOD', methodId, null, body.accountNo.trim(), body.title.trim());
return c.json({ ok: true, id: methodId });
});
async function findRtpPaytableConflicts(db: D1Database, whereSql: string, values: Array<string | number>, proposedRtp: number) {
  const rows = await db.prepare(`SELECT g.code,gc.payout_table_json,fc.is_enabled AS boost_enabled,fc.trigger_probability_multiplier AS boost_trigger_multiplier
    FROM games g JOIN game_configs gc ON gc.game_id=g.id JOIN game_categories gc2 ON gc2.code=g.category_code
    LEFT JOIN game_feature_configs fc ON fc.game_code=g.code AND fc.feature_key='FREE_GAME_BOOST'
    WHERE gc.payout_table_json IS NOT NULL AND ${whereSql}`)
    .bind(...values).all<{ code: string; payout_table_json: string; boost_enabled?: number; boost_trigger_multiplier?: number }>();
  const conflicts: string[] = [];
  for (const row of rows.results || []) {
    let outcomes: Array<{ weight: number; multiplier: number; code?: string; result?: Record<string, unknown> }>;
    try { outcomes = JSON.parse(row.payout_table_json); } catch { conflicts.push(row.code); continue; }
    if (outcomes && !Array.isArray(outcomes) && (outcomes as { engine?: string }).engine === 'line-v1') continue; // RTP is fixed by the reel math
    if (!Array.isArray(outcomes) || !outcomes.length) { conflicts.push(row.code); continue; }
    let totalWeight = 0, weightedMultiplier = 0;
    for (const item of outcomes) {
      if (!Number.isSafeInteger(item?.weight) || item.weight <= 0 || !Number.isFinite(item?.multiplier) || item.multiplier < 0) { totalWeight = 0; break; }
      totalWeight += item.weight; weightedMultiplier += item.weight * item.multiplier;
    }
    if (!totalWeight || Math.abs(weightedMultiplier / totalWeight * 100 - proposedRtp) > 1.0) { conflicts.push(row.code); continue; }
    if (Number(row.boost_enabled || 0) === 1) {
      const isTrigger = (item: typeof outcomes[number]) => item.result?.freeGameTrigger === true || item.result?.free_game_trigger === true || item.result?.feature === 'FREE_GAME' || item.result?.feature === 'FREE_SPINS' || /FREE[_ -]?(GAME|SPIN)/i.test(String(item.code || ''));
      if (!outcomes.some(isTrigger)) { conflicts.push(row.code); continue; }
      const factor = Number(row.boost_trigger_multiplier || 1.5);
      const boostWeight = outcomes.reduce((sum,item)=>sum + item.weight * (isTrigger(item) ? Math.round(factor*2) : 2),0);
      const boostReturn = outcomes.reduce((sum,item)=>sum + item.weight * (isTrigger(item) ? Math.round(factor*2) : 2) * item.multiplier,0);
      if (!Number.isSafeInteger(boostWeight) || Math.abs(boostReturn / boostWeight * 100 - proposedRtp) > 1.0) conflicts.push(row.code);
    }
  }
  return conflicts;
}

// RTP configuration priority: game > category > global. Every change is audited.
app.put('/api/admin/rtp/global', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const body = await c.req.json<{ rtp?: number; reason?: string }>();
  const rtp = Number(body.rtp);
  if (!Number.isFinite(rtp) || rtp < 50 || rtp > 99.99) return c.json({ error: 'INVALID_RTP' }, 400);
  const conflicts = await findRtpPaytableConflicts(c.env.DB, 'g.is_active=1 AND gc.configured_rtp IS NULL AND gc2.configured_rtp IS NULL', [], rtp);
  if (conflicts.length) return c.json({ error: 'RTP_CHANGE_INVALIDATES_PAYTABLES', games: conflicts }, 409);
  const old = await c.env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='global_default_rtp'").first<{ setting_value: string }>();
  await c.env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value,updated_at,updated_by) VALUES('global_default_rtp',?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at,updated_by=excluded.updated_by")
    .bind(rtp.toFixed(2), new Date().toISOString(), admin.adminId).run();
  await recordAuditLog(c.env.DB, admin.adminId, 'UPDATE_GLOBAL_RTP', 'PLATFORM_SETTING', 'global_default_rtp', old?.setting_value || null, rtp.toFixed(2), body.reason);
  return c.json({ ok: true, rtp });
});
app.put('/api/admin/rtp/categories/:categoryCode', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const categoryCode = c.req.param('categoryCode');
  const body = await c.req.json<{ rtp?: number | null; reason?: string }>();
  const rtp = body.rtp === null || body.rtp === undefined ? null : Number(body.rtp);
  if (rtp !== null && (!Number.isFinite(rtp) || rtp < 50 || rtp > 99.99)) return c.json({ error: 'INVALID_RTP' }, 400);
  const old = await c.env.DB.prepare('SELECT configured_rtp FROM game_categories WHERE code=?').bind(categoryCode).first<{ configured_rtp: number | null }>();
  if (!old) return c.json({ error: 'CATEGORY_NOT_FOUND' }, 404);
  const globalSetting = await c.env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='global_default_rtp'").first<{setting_value:string}>();
  const effectiveRtp = rtp ?? Number(globalSetting?.setting_value || 96);
  const conflicts = await findRtpPaytableConflicts(c.env.DB, 'g.category_code=? AND g.is_active=1 AND gc.configured_rtp IS NULL', [categoryCode], effectiveRtp);
  if (conflicts.length) return c.json({ error: 'RTP_CHANGE_INVALIDATES_PAYTABLES', games: conflicts }, 409);
  await c.env.DB.prepare('UPDATE game_categories SET configured_rtp=? WHERE code=?').bind(rtp, categoryCode).run();
  await recordAuditLog(c.env.DB, admin.adminId, 'UPDATE_CATEGORY_RTP', 'GAME_CATEGORY', categoryCode, old.configured_rtp == null ? null : String(old.configured_rtp), rtp === null ? null : String(rtp), body.reason);
  return c.json({ ok: true, categoryCode, rtp, inherited: rtp === null });
});
app.put('/api/admin/rtp/games/:gameId', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const gameId = c.req.param('gameId');
  const body = await c.req.json<{ rtp?: number; reason?: string }>();
  const rtp = Number(body.rtp);
  if (!Number.isFinite(rtp) || rtp < 50 || rtp > 99.99) return c.json({ error: 'INVALID_RTP' }, 400);
  const old = await c.env.DB.prepare('SELECT configured_rtp FROM game_configs WHERE game_id=?').bind(gameId).first<{ configured_rtp: number | null }>();
  if (!old) return c.json({ error: 'GAME_CONFIG_NOT_FOUND' }, 404);
  const fixed = await c.env.DB.prepare("SELECT 1 AS x FROM game_configs WHERE game_id=? AND payout_table_json LIKE '{\"engine\":\"line-v1\"%'").bind(gameId).first();
  if (fixed) return c.json({ error: 'RTP_FIXED_BY_MATH_CONFIG' }, 409);
  const conflicts = await findRtpPaytableConflicts(c.env.DB, 'g.id=?', [gameId], rtp);
  if (conflicts.length) return c.json({ error: 'RTP_CHANGE_INVALIDATES_PAYTABLES', games: conflicts }, 409);
  await c.env.DB.prepare('UPDATE game_configs SET configured_rtp=?,rtp_updated_at=? WHERE game_id=?').bind(rtp, new Date().toISOString(), gameId).run();
  await recordAuditLog(c.env.DB, admin.adminId, 'UPDATE_GAME_RTP', 'GAME', gameId, old.configured_rtp == null ? null : String(old.configured_rtp), String(rtp), body.reason);
  return c.json({ ok: true, gameId, rtp });
});
app.put('/api/admin/games/:gameId/payout-table', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const gameId = c.req.param('gameId');
  const body = await c.req.json<{ outcomes?: Array<{ code: string; weight: number; multiplier: number; result: Record<string, unknown> }> }>();
  const lockedLine = await c.env.DB.prepare("SELECT 1 AS x FROM game_configs WHERE game_id=? AND payout_table_json LIKE '{\"engine\":\"line-v1\"%'").bind(gameId).first();
  if (lockedLine) return c.json({ error: 'PAYTABLE_FIXED_BY_MATH_CONFIG' }, 409);
  const outcomes = body.outcomes || [];
  if (!outcomes.length || outcomes.length > 500) return c.json({ error: 'INVALID_PAYTABLE' }, 400);
  let weight = 0; let weighted = 0;
  for (const item of outcomes) {
    if (!item.code || !Number.isSafeInteger(item.weight) || item.weight <= 0 || !Number.isFinite(item.multiplier) || item.multiplier < 0 || item.multiplier > 10000 || !item.result || typeof item.result !== 'object' || Array.isArray(item.result)) return c.json({ error: 'INVALID_PAYTABLE_ENTRY' }, 400);
    weight += item.weight; weighted += item.weight * item.multiplier;
    if (!Number.isSafeInteger(weight) || weight > 0xffffffff) return c.json({ error: 'INVALID_PAYTABLE_WEIGHT' }, 400);
  }
  const cfg = await c.env.DB.prepare(`SELECT gc.configured_rtp,gc.payout_table_json AS old_paytable,gc2.configured_rtp AS category_rtp,ps.setting_value AS global_rtp
    FROM game_configs gc JOIN games g ON g.id=gc.game_id JOIN game_categories gc2 ON gc2.code=g.category_code
    LEFT JOIN platform_settings ps ON ps.setting_key='global_default_rtp' WHERE gc.game_id=?`).bind(gameId)
    .first<{ configured_rtp: number | null; old_paytable: string | null; category_rtp: number | null; global_rtp: string | null }>();
  if (!cfg) return c.json({ error: 'GAME_CONFIG_NOT_FOUND' }, 404);
  const target = Number(cfg.configured_rtp ?? cfg.category_rtp ?? cfg.global_rtp ?? 96);
  const expected = weighted / weight * 100;
  if (Math.abs(expected - target) > 1.0) return c.json({ error: 'PAYTABLE_RTP_MISMATCH', targetRtp: target, paytableExpectedRtp: Number(expected.toFixed(4)), tolerance: 1.0 }, 409);
  const json = JSON.stringify(outcomes);
  if (json.length > 65536) return c.json({ error: 'PAYTABLE_SIZE_LIMIT_EXCEEDED' }, 400);
  await c.env.DB.prepare('UPDATE game_configs SET payout_table_json=?,rtp_updated_at=? WHERE game_id=?').bind(json, new Date().toISOString(), gameId).run();
  await recordAuditLog(c.env.DB, admin.adminId, 'UPDATE_GAME_PAYTABLE', 'GAME', gameId, cfg.old_paytable ? await sha256Hex(cfg.old_paytable) : null, await sha256Hex(json), `entries=${outcomes.length};expectedRtp=${expected.toFixed(4)}`);
  return c.json({ ok: true, gameId, entries: outcomes.length, expectedRtp: Number(expected.toFixed(4)), effectiveRtp: target });
});

app.post('/api/admin/games', async (c) => {
const admin = c.get('adminSession' as never) as { adminId: string };
const body = await c.req.json<{
id?: string;
code: string;
name: string;
nameEn?: string;
nameTh?: string;
categoryCode: 'slots' | '3d_lottery' | 'fishing' | 'sports' | 'baccarat';
integrationType?: 'PLATFORM_MANAGED' | 'EXTERNAL_IFRAME' | 'EXTERNAL_PROVIDER_STUB';
iconUrl?: string;
coverUrl?: string;
thumbnailUrl?: string;
description?: string;
version?: string;
entryUrl: string;
bundleRef?: string;
isMaintenance?: boolean;
isListed?: boolean;
isEnabled?: boolean;
isVisible?: boolean;
isActive?: boolean;
sortOrder?: number;
providerCode?: string | null;
maxMultiplier?: number | null;
multiplierVisible?: boolean;
isSelfOwned?: boolean;
isRecommended?: boolean;
theoreticalRtp?: number;
configuredRtp?: number | null;
supportsPlatformRtpEdit?: boolean;
}>();
if (!body.code?.trim() || !body.name?.trim()) return c.json({ error: 'GAME_REQUIRED_FIELDS_MISSING' }, 400);
const normalizedCode = body.code.trim().toUpperCase();
if (!/^[A-Z0-9_]{2,32}$/.test(normalizedCode)) return c.json({ error: 'INVALID_GAME_CODE' }, 400);
if (!['slots','3d_lottery','fishing','sports','baccarat'].includes(body.categoryCode)) return c.json({ error: 'INVALID_GAME_CATEGORY' }, 400);
if (body.integrationType && !['PLATFORM_MANAGED','EXTERNAL_IFRAME','EXTERNAL_PROVIDER_STUB'].includes(body.integrationType)) return c.json({ error: 'INVALID_GAME_INTEGRATION_TYPE' }, 400);
const verInput = body.version?.trim() || '1.0.0';
if (!/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(verInput)) return c.json({ error: 'INVALID_GAME_VERSION' }, 400);
const entryInput = body.entryUrl?.trim() || '';
if (entryInput) return c.json({ error: 'GAME_ENTRY_URL_MANAGED_BY_RELEASE_PIPELINE' }, 400);
const theoreticalInput = Number(body.theoreticalRtp ?? 96.5);
const configuredInput = body.configuredRtp == null ? null : Number(body.configuredRtp);
if (!Number.isFinite(theoreticalInput) || theoreticalInput < 50 || theoreticalInput > 99.99 || (configuredInput !== null && (!Number.isFinite(configuredInput) || configuredInput < 50 || configuredInput > 99.99))) return c.json({ error: 'INVALID_RTP' }, 400);
const duplicateCode = await c.env.DB.prepare('SELECT id FROM games WHERE code=?').bind(normalizedCode).first();
if (duplicateCode) return c.json({ error: 'GAME_CODE_ALREADY_EXISTS' }, 409);
const gameId = body.id?.trim() || `game-${crypto.randomUUID()}`;
const now = new Date().toISOString();
const isMaint = body.isMaintenance === undefined ? 1 : body.isMaintenance ? 1 : 0;
const isListed = body.isListed === undefined ? 1 : body.isListed ? 1 : 0;
const isEnabled = body.isEnabled === undefined ? 1 : body.isEnabled ? 1 : 0;
const isActive = body.isActive === undefined ? isEnabled : body.isActive ? 1 : 0;
const isVisible = body.isVisible === undefined ? isListed : body.isVisible ? 1 : 0;
const sortOrder = Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 99;
const ver = verInput;
const bundleRef = '';
const integrationType = body.integrationType || 'PLATFORM_MANAGED';
const theoreticalRtp = theoreticalInput;
const supportsRtpEdit = Boolean(body.supportsPlatformRtpEdit);
const configuredRtp = supportsRtpEdit ? configuredInput : null;
await c.env.DB.batch([
c.env.DB
.prepare(
`INSERT INTO games (id, code, name, name_en, name_th, category_code, integration_type, icon_url, cover_url, thumbnail_url, description, version, entry_url, bundle_ref, is_maintenance, is_listed, is_recommended, is_active, sort_order, updated_by, created_at, updated_at, is_enabled, is_visible, release_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, 'UNPUBLISHED')`
)
.bind(
gameId,
normalizedCode,
body.name.trim(),
body.nameEn?.trim() || body.code.trim(),
body.nameTh?.trim() || null,
body.categoryCode,
integrationType,
body.iconUrl?.trim() || '/assets/icons/maintenance-gear.svg',
body.coverUrl?.trim() || '/assets/games/slots/slot-01-cover.svg',
body.thumbnailUrl?.trim() || body.coverUrl?.trim() || '/assets/games/slots/slot-01-cover.svg',
body.description?.trim() || 'เกมที่ตั้งค่าจากหลังบ้าน (ยังไม่เชื่อมต่อระบบชำระผลจากผู้ให้บริการภายนอก)',
ver,
entryInput,
bundleRef,
isMaint,
isListed,
isActive,
sortOrder,
admin.adminId,
now,
now,
isEnabled,
isVisible
),
c.env.DB
.prepare(
'INSERT INTO game_configs (game_id, theoretical_rtp, configured_rtp, supports_platform_rtp_edit, rtp_updated_at) VALUES (?, ?, ?, ?, ?)'
)
.bind(gameId, theoreticalRtp, configuredRtp, supportsRtpEdit ? 1 : 0, now)
]);
await recordAuditLog(c.env.DB, admin.adminId, 'CREATE_GAME', 'GAME', gameId, null, `${normalizedCode} (${ver})`, body.name.trim());
return c.json({ ok: true, id: gameId, code: normalizedCode });
});
app.put('/api/admin/games/:gameId', async (c) => {
const admin = c.get('adminSession' as never) as { adminId: string };
const gameId = c.req.param('gameId');
const existing = await c.env.DB
.prepare('SELECT id, code, name, category_code, version, entry_url, is_active FROM games WHERE id = ?')
.bind(gameId)
.first<{ id: string; code: string; name: string; category_code: string; version: string; entry_url: string; is_active: number }>();
if (!existing) return c.json({ error: 'GAME_NOT_FOUND' }, 404);
const body = await c.req.json<{
name?: string;
nameEn?: string;
nameTh?: string;
categoryCode?: 'slots' | '3d_lottery' | 'fishing' | 'sports' | 'baccarat';
integrationType?: 'PLATFORM_MANAGED' | 'EXTERNAL_IFRAME' | 'EXTERNAL_PROVIDER_STUB';
iconUrl?: string;
coverUrl?: string;
thumbnailUrl?: string;
description?: string;
version?: string;
entryUrl?: string;
isMaintenance?: boolean;
isListed?: boolean;
isEnabled?: boolean;
isVisible?: boolean;
isActive?: boolean;
sortOrder?: number;
providerCode?: string | null;
maxMultiplier?: number | null;
multiplierVisible?: boolean;
isSelfOwned?: boolean;
isRecommended?: boolean;
theoreticalRtp?: number;
configuredRtp?: number | null;
supportsPlatformRtpEdit?: boolean;
}>();
if (body.categoryCode !== undefined && body.categoryCode !== existing.category_code) return c.json({ error: 'GAME_CATEGORY_IMMUTABLE_AFTER_CREATION' }, 400);
if (body.version !== undefined || body.entryUrl !== undefined) {
  const nextVersion = body.version?.trim() || existing.version;
  const nextEntry = body.entryUrl?.trim() || existing.entry_url;
  if (!/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(nextVersion)) return c.json({ error: 'INVALID_GAME_VERSION' }, 400);
  if (nextVersion !== existing.version || nextEntry) {
    const registered = await c.env.DB.prepare('SELECT entrypoint_path FROM game_versions WHERE game_id=? AND version=? AND is_current=1')
      .bind(gameId, nextVersion).first<{ entrypoint_path: string }>();
    if (!registered) return c.json({ error: 'GAME_VERSION_NOT_REGISTERED' }, 409);
    const expectedEntry = `/games/${existing.code}/${nextVersion}/${registered.entrypoint_path}`;
    if (nextEntry && nextEntry !== expectedEntry) return c.json({ error: 'GAME_ENTRY_URL_MUST_MATCH_REGISTERED_ENTRYPOINT' }, 400);
  }
}
if (body.theoreticalRtp !== undefined && (!Number.isFinite(Number(body.theoreticalRtp)) || Number(body.theoreticalRtp) < 50 || Number(body.theoreticalRtp) > 99.99)) return c.json({ error: 'INVALID_RTP' }, 400);
if (body.configuredRtp !== undefined && body.configuredRtp !== null && (!Number.isFinite(Number(body.configuredRtp)) || Number(body.configuredRtp) < 50 || Number(body.configuredRtp) > 99.99)) return c.json({ error: 'INVALID_RTP' }, 400);
const now = new Date().toISOString();
await c.env.DB
.prepare(
`UPDATE games SET name = COALESCE(?, name), name_en = COALESCE(?, name_en), name_th = COALESCE(?, name_th), category_code = COALESCE(?, category_code), integration_type = COALESCE(?, integration_type), icon_url = COALESCE(?, icon_url), cover_url = COALESCE(?, cover_url), thumbnail_url = COALESCE(?, thumbnail_url), description = COALESCE(?, description), version = COALESCE(?, version), entry_url = COALESCE(?, entry_url), is_maintenance = COALESCE(?, is_maintenance), is_listed = COALESCE(?, is_listed), is_active = COALESCE(?, is_active), is_enabled = COALESCE(?, is_enabled), is_visible = COALESCE(?, is_visible), sort_order = COALESCE(?, sort_order), updated_by = ?, updated_at = ? WHERE id = ?`
)
.bind(
body.name?.trim() || null,
body.nameEn?.trim() || null,
body.nameTh?.trim() || null,
body.categoryCode || null,
body.integrationType || null,
body.iconUrl?.trim() || null,
body.coverUrl?.trim() || null,
body.thumbnailUrl?.trim() || null,
body.description?.trim() || null,
body.version?.trim() || null,
body.entryUrl?.trim() || null,
body.isMaintenance === undefined ? null : body.isMaintenance ? 1 : 0,
body.isListed === undefined ? null : body.isListed ? 1 : 0,
body.isActive === undefined ? null : body.isActive ? 1 : 0,
body.isEnabled === undefined ? null : body.isEnabled ? 1 : 0,
body.isVisible === undefined ? null : body.isVisible ? 1 : 0,
body.sortOrder === undefined ? null : Number(body.sortOrder),
admin.adminId,
now,
gameId
)
.run();
if (body.providerCode !== undefined || body.maxMultiplier !== undefined || body.multiplierVisible !== undefined || body.isSelfOwned !== undefined || body.isRecommended !== undefined) {
  const current = await c.env.DB.prepare('SELECT category_code,provider_code,is_self_owned,multiplier_visible,max_multiplier,provider_style_key FROM games WHERE id=?').bind(gameId).first<{ category_code: string; provider_code: string | null; is_self_owned: number; multiplier_visible: number; max_multiplier: number | null; provider_style_key: string | null }>();
  if (!current) return c.json({ error: 'GAME_NOT_FOUND' }, 404);
  let selfOwned = body.isSelfOwned === undefined ? Number(current.is_self_owned) === 1 : body.isSelfOwned;
  let providerCode = body.providerCode === undefined ? current.provider_code : (body.providerCode || null);
  let multiplierVisible = body.multiplierVisible === undefined ? Number(current.multiplier_visible) === 1 : body.multiplierVisible;
  let maxMultiplier = body.maxMultiplier === undefined ? current.max_multiplier : body.maxMultiplier;
  let styleKey = current.provider_style_key || 'default';
  if (current.category_code !== 'slots') { selfOwned = true; providerCode = null; multiplierVisible = false; maxMultiplier = null; styleKey = 'bwin999-owned'; }
  else if (selfOwned) { providerCode = null; multiplierVisible = false; maxMultiplier = null; styleKey = 'bwin999-owned'; }
  else {
    if (!providerCode || !/^[A-Z0-9_]{2,32}$/.test(providerCode)) return c.json({ error: 'SLOT_PROVIDER_REQUIRED' }, 400);
    const provider = await c.env.DB.prepare('SELECT style_key,multiplier_visible FROM game_providers WHERE provider_code=? AND is_enabled=1').bind(providerCode).first<{ style_key: string; multiplier_visible: number }>();
    if (!provider) return c.json({ error: 'GAME_PROVIDER_NOT_FOUND' }, 400);
    styleKey = provider.style_key;
    multiplierVisible = Number(provider.multiplier_visible) === 1;
    if (body.multiplierVisible !== undefined && body.multiplierVisible !== multiplierVisible) return c.json({ error: 'PROVIDER_MULTIPLIER_POLICY_LOCKED' }, 400);
    if (multiplierVisible && (!Number.isInteger(Number(maxMultiplier)) || Number(maxMultiplier) < 1000 || Number(maxMultiplier) > 10000)) return c.json({ error: 'INVALID_SLOT_MULTIPLIER' }, 400);
    if (!multiplierVisible) maxMultiplier = null;
  }
  await c.env.DB.prepare('UPDATE games SET provider_code=?,is_self_owned=?,multiplier_visible=?,max_multiplier=?,provider_style_key=?,is_recommended=COALESCE(?,is_recommended) WHERE id=?')
    .bind(providerCode, selfOwned ? 1 : 0, multiplierVisible ? 1 : 0, maxMultiplier, styleKey, body.isRecommended === undefined ? null : (body.isRecommended ? 1 : 0), gameId).run();
}
if (
body.theoreticalRtp !== undefined ||
body.configuredRtp !== undefined ||
body.supportsPlatformRtpEdit !== undefined
) {
const supportsEdit = body.supportsPlatformRtpEdit ? 1 : 0;
await c.env.DB
.prepare(
`UPDATE game_configs SET theoretical_rtp = COALESCE(?, theoretical_rtp), configured_rtp = ?, supports_platform_rtp_edit = ?, rtp_updated_at = ? WHERE game_id = ?`
)
.bind(
body.theoreticalRtp !== undefined ? Number(body.theoreticalRtp) : null,
supportsEdit === 1 && body.configuredRtp != null ? Number(body.configuredRtp) : null,
supportsEdit,
now,
gameId
)
.run();
}
await recordAuditLog(c.env.DB, admin.adminId, 'UPDATE_GAME', 'GAME', gameId, existing.name, body.name?.trim() || existing.name);
return c.json({ ok: true, id: gameId });
});
app.patch('/api/admin/games/:gameId/maintenance', async (c) => {
const admin = c.get('adminSession' as never) as { adminId: string };
const gameId = c.req.param('gameId');
const body = await c.req.json<{ isMaintenance: boolean }>();
const existing = await c.env.DB
.prepare('SELECT is_maintenance FROM games WHERE id = ?')
.bind(gameId)
.first<{ is_maintenance: number }>();
if (!existing) return c.json({ error: 'GAME_NOT_FOUND' }, 404);
await c.env.DB
.prepare('UPDATE games SET is_maintenance = ?, updated_by = ?, updated_at = ? WHERE id = ?')
.bind(body.isMaintenance ? 1 : 0, admin.adminId, new Date().toISOString(), gameId)
.run();
await recordAuditLog(
c.env.DB,
admin.adminId,
'TOGGLE_GAME_MAINTENANCE',
'GAME',
gameId,
String(existing.is_maintenance),
String(body.isMaintenance ? 1 : 0)
);
return c.json({ ok: true, gameId, isMaintenance: body.isMaintenance });
});
app.delete('/api/admin/games/:gameId', async (c) => {
const admin = c.get('adminSession' as never) as { adminId: string };
const gameId = c.req.param('gameId');
const existing = await c.env.DB
.prepare('SELECT id, code, is_active FROM games WHERE id = ?')
.bind(gameId)
.first<{ id: string; code: string; is_active: number }>();
if (!existing) return c.json({ error: 'GAME_NOT_FOUND' }, 404);
await c.env.DB
.prepare('UPDATE games SET is_active = 0, is_listed = 0, updated_by = ?, updated_at = ? WHERE id = ?')
.bind(admin.adminId, new Date().toISOString(), gameId)
.run();
await recordAuditLog(c.env.DB, admin.adminId, 'DEACTIVATE_GAME', 'GAME', gameId, String(existing.is_active), '0', existing.code);
return c.json({ ok: true, id: gameId, deactivated: true });
});
app.put('/api/admin/rewards/rules/:rewardType', async (c) => {
const admin = c.get('adminSession' as never) as { adminId: string };
const rewardType = c.req.param('rewardType');
const body = await c.req.json<{
name?: string;
ratePercent: number;
minQualifiedAmount: number;
maxRewardAmount: number;
isEnabled: boolean;
}>();
const existing = await c.env.DB
.prepare('SELECT id, rate_percent, is_enabled FROM reward_rules WHERE reward_type = ?')
.bind(rewardType)
.first<{ id: string; rate_percent: number; is_enabled: number }>();
if (!existing) return c.json({ error: 'REWARD_RULE_NOT_FOUND' }, 404);
const now = new Date().toISOString();
await c.env.DB
.prepare(
`UPDATE reward_rules SET name = COALESCE(?, name), rate_percent = ?, min_qualified_amount = ?, max_reward_amount = ?, is_enabled = ?, updated_at = ? WHERE reward_type = ?`
)
.bind(
body.name?.trim() || null,
Number(body.ratePercent),
Number(body.minQualifiedAmount),
Number(body.maxRewardAmount),
body.isEnabled ? 1 : 0,
now,
rewardType
)
.run();
await recordAuditLog(
c.env.DB,
admin.adminId,
'UPDATE_REWARD_RULE',
'REWARD_RULE',
existing.id,
`${existing.rate_percent}%/${existing.is_enabled}`,
`${Number(body.ratePercent)}%/${body.isEnabled ? 1 : 0}`
);
return c.json({ ok: true, rewardType });
});
app.post('/api/admin/rewards/run', async (c) => {
const admin = c.get('adminSession' as never) as { adminId: string };
const body = await c.req.json<{ rewardType?: 'REBATE' | 'LOSS_RETURN'; cycleDate?: string }>();
const cycleDate = body.cycleDate || getBangkokCycleDate(-1);
const rewardType = body.rewardType || 'LOSS_RETURN';
if (!/^\d{4}-\d{2}-\d{2}$/.test(cycleDate) || !Number.isFinite(Date.parse(`${cycleDate}T00:00:00Z`)) || new Date(`${cycleDate}T00:00:00Z`).toISOString().slice(0,10) !== cycleDate || cycleDate >= getBangkokCycleDate(0)) {
  return c.json({ error: 'INVALID_OR_UNFINISHED_CYCLE_DATE' }, 400);
}
const result = await runDailyRewardDispatch(c.env.DB, rewardType, cycleDate);
await recordAuditLog(c.env.DB, admin.adminId, 'RUN_REWARD_JOB', 'REWARD_JOB', cycleDate, null, rewardType);
return c.json(result);
});
app.put('/api/admin/rewards/loss-return/enabled', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const body = await c.req.json<{ enabled?: boolean }>();
  if (typeof body.enabled !== 'boolean') return c.json({ error: 'BOOLEAN_ENABLED_REQUIRED' }, 400);
  const old = await c.env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='loss_return_enabled'").first<{ setting_value: string }>();
  const now = new Date().toISOString();
  await c.env.DB.prepare("INSERT INTO platform_settings (setting_key,setting_value,updated_at,updated_by) VALUES ('loss_return_enabled',?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at,updated_by=excluded.updated_by")
    .bind(body.enabled ? '1' : '0', now, admin.adminId).run();
  await recordAuditLog(c.env.DB, admin.adminId, 'TOGGLE_LOSS_RETURN', 'PLATFORM_SETTING', 'loss_return_enabled', old?.setting_value || '1', body.enabled ? '1' : '0');
  return c.json({ ok: true, enabled: body.enabled });
});
app.put('/api/admin/rewards/loss-return/tiers/:tierId', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const tierId = c.req.param('tierId');
  const body = await c.req.json<{ minLoss?: number; maxLoss?: number | null; ratePercent?: number; enabled?: boolean }>();
  const minLoss = Number(body.minLoss);
  const maxLoss = body.maxLoss == null || String(body.maxLoss).trim() === '' ? null : Number(body.maxLoss);
  const rate = Number(body.ratePercent);
  if (!Number.isFinite(minLoss) || minLoss < 0 || (maxLoss !== null && (!Number.isFinite(maxLoss) || maxLoss < minLoss)) || !Number.isFinite(rate) || rate < 0 || rate > 100 || typeof body.enabled !== 'boolean') return c.json({ error: 'INVALID_LOSS_RETURN_TIER' }, 400);
  const existing = await c.env.DB.prepare('SELECT * FROM loss_return_tiers WHERE id=?').bind(tierId).first<Record<string, unknown>>();
  if (!existing) return c.json({ error: 'LOSS_RETURN_TIER_NOT_FOUND' }, 404);
  const others = await c.env.DB.prepare('SELECT id,min_loss,max_loss FROM loss_return_tiers WHERE id<>? AND is_enabled=1').bind(tierId).all<{ id: string; min_loss: number; max_loss: number | null }>();
  if (body.enabled) {
    const high = maxLoss === null ? Number.POSITIVE_INFINITY : maxLoss;
    for (const other of others.results || []) {
      const otherHigh = other.max_loss === null ? Number.POSITIVE_INFINITY : Number(other.max_loss);
      if (minLoss <= otherHigh && Number(other.min_loss) <= high) return c.json({ error: 'LOSS_RETURN_TIER_OVERLAP', conflictingTierId: other.id }, 409);
    }
  }
  await c.env.DB.prepare('UPDATE loss_return_tiers SET min_loss=?,max_loss=?,rate_percent=?,is_enabled=? WHERE id=?')
    .bind(minLoss, maxLoss, rate, body.enabled ? 1 : 0, tierId).run();
  await recordAuditLog(c.env.DB, admin.adminId, 'UPDATE_LOSS_RETURN_TIER', 'LOSS_RETURN_TIER', tierId, JSON.stringify(existing), JSON.stringify({ minLoss,maxLoss,ratePercent:rate,enabled:body.enabled }));
  return c.json({ ok: true, tierId });
});

app.post('/api/admin/rewards/dispatch', async (c) => {
  const admin = c.get('adminSession' as never) as { adminId: string };
  const body = await c.req.json<{ requestId?: string; recipientMode?: 'SINGLE' | 'ALL'; rewardType?: 'FREE' | 'ACTIVITY' | 'SURPRISE'; userId?: string; amount?: number; rewardName?: string; remark?: string }>();
  if (!body.requestId || !/^[A-Za-z0-9-]{16,80}$/.test(body.requestId)) return c.json({ error: 'INVALID_DISPATCH_REQUEST_ID' }, 400);
  const amount = Number(body.amount);
  const rewardName = String(body.rewardName || '').trim();
  const remark = String(body.remark || '').trim();
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000 || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-8) return c.json({ error: 'INVALID_REWARD_AMOUNT' }, 400);
  if (!rewardName || rewardName.length > 60 || remark.length > 240) return c.json({ error: 'INVALID_REWARD_NAME_OR_REMARK' }, 400);
  if (body.recipientMode !== 'SINGLE' && body.recipientMode !== 'ALL') return c.json({ error: 'INVALID_RECIPIENT_MODE' }, 400);
  const rewardType = body.rewardType || 'SURPRISE';
  if (!['FREE','ACTIVITY','SURPRISE'].includes(rewardType)) return c.json({ error: 'INVALID_REWARD_TYPE' }, 400);
  let recipientIds: string[];
  if (body.recipientMode === 'SINGLE') {
    if (!body.userId) return c.json({ error: 'USER_ID_REQUIRED' }, 400);
    const user = await c.env.DB.prepare("SELECT id FROM users WHERE id=? AND status='ACTIVE'").bind(body.userId).first<{ id: string }>();
    if (!user) return c.json({ error: 'ACTIVE_USER_NOT_FOUND' }, 404);
    recipientIds = [user.id];
  } else {
    const result = await c.env.DB.prepare("SELECT id FROM users WHERE status='ACTIVE' ORDER BY created_at ASC").all<{ id: string }>();
    recipientIds = (result.results || []).map((user) => user.id);
  }
  if (!recipientIds.length) return c.json({ error: 'NO_ACTIVE_RECIPIENTS' }, 409);
  const groupId = `gift-${body.requestId}`;
  const now = new Date().toISOString();
  const existing = await c.env.DB.prepare('SELECT * FROM reward_dispatch_groups WHERE id=?').bind(groupId).first<{ recipient_mode:string;recipient_ids_json:string;reward_type:string;amount:number;reward_name:string;remark:string;created_by:string }>();
  if (existing) {
    const savedIds = JSON.parse(existing.recipient_ids_json) as string[];
    if (existing.recipient_mode !== body.recipientMode || existing.reward_type !== rewardType || Number(existing.amount) !== amount || existing.reward_name !== rewardName || existing.remark !== remark || existing.created_by !== admin.adminId || (body.recipientMode === 'SINGLE' && savedIds[0] !== body.userId)) return c.json({ error: 'DISPATCH_REQUEST_ID_REUSED_WITH_DIFFERENT_PAYLOAD' }, 409);
    recipientIds = savedIds;
  } else {
    await c.env.DB.prepare('INSERT OR IGNORE INTO reward_dispatch_groups (id,recipient_mode,recipient_ids_json,reward_type,amount,reward_name,remark,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(groupId,body.recipientMode,JSON.stringify(recipientIds),rewardType,amount,rewardName,remark,admin.adminId,now).run();
    const saved = await c.env.DB.prepare('SELECT recipient_mode,recipient_ids_json,reward_type,amount,reward_name,remark,created_by FROM reward_dispatch_groups WHERE id=?').bind(groupId).first<{ recipient_mode:string;recipient_ids_json:string;reward_type:string;amount:number;reward_name:string;remark:string;created_by:string }>();
    if (!saved || saved.recipient_mode !== body.recipientMode || saved.reward_type !== rewardType || Number(saved.amount) !== amount || saved.reward_name !== rewardName || saved.remark !== remark || saved.created_by !== admin.adminId) return c.json({ error: 'DISPATCH_REQUEST_ID_REUSED_WITH_DIFFERENT_PAYLOAD' }, 409);
    recipientIds = JSON.parse(saved.recipient_ids_json) as string[];
  }
  const cycleDate = getBangkokDateString();
  for (let offset = 0; offset < recipientIds.length; offset += 25) {
    const statements: D1PreparedStatement[] = [];
    for (const userId of recipientIds.slice(offset, offset + 25)) {
      const rewardId = `rew-${body.requestId}-${userId}`;
      const dispatchKey = `MANUAL:${groupId}:${userId}`;
      statements.push(c.env.DB.prepare(`INSERT OR IGNORE INTO reward_records
        (id,dispatch_key,user_id,reward_type,cycle_date,base_amount,reward_amount,status,description,created_at,reward_name,reward_remark,created_by,dispatch_group_id)
        VALUES (?,?,?,?,?,0,?,'UNCLAIMED',?,?,?,?,?,?)`)
        .bind(rewardId,dispatchKey,userId,rewardType,cycleDate,amount,rewardName,now,rewardName,remark,admin.adminId,groupId));
      const inboxId = `msg-${body.requestId}-${userId}`;
      statements.push(c.env.DB.prepare(`INSERT OR IGNORE INTO inbox_messages (id,user_id,title,body,message_type,linked_reward_id,target_path,is_read,created_at)
        VALUES (?,?,?,?,'REWARD',?,'/rewards',0,?)`)
        .bind(inboxId,userId,rewardName,remark || 'คุณได้รับโบนัส กรุณาไปที่หน้ารางวัลเพื่อกดรับ',rewardId,now));
      statements.push(c.env.DB.prepare(`INSERT OR IGNORE INTO user_notifications (id,user_id,title,body,category,is_read,created_at,source_inbox_message_id)
        VALUES (?,?,?,?,'REWARD',0,?,?)`)
        .bind(`ntf-${body.requestId}-${userId}`,userId,rewardName,remark || 'คุณได้รับโบนัส กรุณาไปที่ศูนย์โบนัสเพื่อกดรับ',now,inboxId));
    }
    if (statements.length) await c.env.DB.batch(statements);
  }
  const created = await c.env.DB.prepare('SELECT COUNT(*) AS total FROM reward_records WHERE dispatch_group_id=?').bind(groupId).first<{total:number}>();
  c.executionCtx.waitUntil(queueTelegramUserNoticeBatch(c.env,c.env.DB,recipientIds,`CHANAD ส่งโบนัส ฿${amount.toFixed(2)} สำหรับ ${rewardName} กรุณาเข้าสู่ระบบเพื่อกดรับ`,`REWARD_DISPATCH:${groupId}:`));
  if (!existing) await recordAuditLog(c.env.DB,admin.adminId,'DISPATCH_MANUAL_REWARD','REWARD_GROUP',groupId,null,JSON.stringify({recipientMode:body.recipientMode,rewardType,recipientCount:recipientIds.length,amount,rewardName,remark}));
  return c.json({ok:true,groupId,recipientCount:recipientIds.length,createdCount:Number(created?.total||0),amount,rewardName,rewardType,idempotentReplay:Boolean(existing)});
});

const v9Deps = { recordAuditLog, notifyUser, hashPrivateIdentifier, finalizeDepositReview, finalizeWithdrawalReview, notifyTelegramUser: sendTelegramUserNotice };
registerV9Routes(app, v9Deps);
registerV10Routes(app, { recordAuditLog, notifyUser });
registerV104AffiliateRoutes(app);
app.post('/api/telegram/frontend-webhook', async (c) => {
  const secret = c.env.FRONTEND_BOT_WEBHOOK_SECRET;
  if (!secret || !constantTimeEqual(c.req.header('x-telegram-bot-api-secret-token') || '', secret)) return c.json({ error: 'UNAUTHORIZED_FRONTEND_BOT_WEBHOOK' }, 401);
  const update = await c.req.json<{message?:{message_id:number;text?:string;from?:{id:number;username?:string;first_name?:string};chat:{id:number;type?:string}}}>();
  const message = update.message;
  if (!message?.text || !message.from?.id || !message.chat?.id || message.chat.type !== 'private' || String(message.chat.id) !== String(message.from.id)) return c.json({ok:true,ignored:true});
  const text = message.text.trim();
  if (!/^\/start(?:\s|$)/.test(text)) {
    await sendFrontendTelegramText(c.env, message.chat.id, 'กรุณาเริ่มต้นผ่านปุ่ม Telegram Login บนเว็บไซต์ CHANAD หรือเปิด Mini App');
    return c.json({ok:true});
  }
  const startArg = text.split(/\s+/,2)[1] || '';
  const challenge = startArg.startsWith('auth_') ? startArg.slice(5) : null;
  let inviterId: string | null = null;
  if (!challenge && /^[A-Za-z0-9]{8}$/.test(startArg)) inviterId = (await c.env.DB.prepare('SELECT user_id FROM referral_codes WHERE code=?').bind(startArg.toUpperCase()).first<{user_id:string}>())?.user_id || null;
  if (challenge && !/^[a-f0-9]{48}$/.test(challenge)) {
    await sendFrontendTelegramText(c.env, message.chat.id, 'ลิงก์เข้าสู่ระบบไม่ถูกต้อง กรุณากลับไปเริ่ม Telegram Login ใหม่บน CHANAD');
    return c.json({ok:true,invalidChallenge:true});
  }
  let challengeRow: {id:string;purpose:string;user_id:string|null} | null = null;
  if (challenge) {
    challengeRow = await c.env.DB.prepare(`SELECT id,purpose,user_id FROM telegram_login_challenges WHERE challenge_hash=? AND status='PENDING' AND expires_at>?`).bind(await sha256Hex(challenge),new Date().toISOString()).first<{id:string;purpose:string;user_id:string|null}>();
    if (!challengeRow) { await sendFrontendTelegramText(c.env,message.chat.id,'ลิงก์เข้าสู่ระบบหมดอายุหรือถูกใช้แล้ว กรุณากลับไปเริ่มใหม่บน CHANAD'); return c.json({ok:true,expired:true}); }
  }
  const telegramId = String(message.from.id);
  if (challenge && challengeRow?.purpose === 'BIND') {
    const targetUserId = challengeRow.user_id;
    if (!targetUserId) return c.json({error:'TELEGRAM_BIND_TARGET_MISSING'},409);
    const byTelegram = await c.env.DB.prepare('SELECT user_id FROM telegram_user_links WHERE telegram_user_id=?').bind(telegramId).first<{user_id:string}>();
    const byAccount = await c.env.DB.prepare('SELECT telegram_user_id FROM telegram_user_links WHERE user_id=?').bind(targetUserId).first<{telegram_user_id:string}>();
    if ((byTelegram && byTelegram.user_id !== targetUserId) || (byAccount && byAccount.telegram_user_id !== telegramId)) {
      await sendFrontendTelegramText(c.env,message.chat.id,'บัญชี Telegram หรือ CHANAD นี้เชื่อมโยงกับบัญชีอื่นแล้ว ไม่สามารถผูกซ้ำได้');
      return c.json({error:'TELEGRAM_ACCOUNT_ALREADY_LINKED'},409);
    }
    const now = new Date().toISOString();
    if (!byTelegram) await c.env.DB.prepare(`INSERT INTO telegram_user_links(telegram_user_id,user_id,telegram_username,first_name,linked_at,last_seen_at) VALUES(?,?,?,?,?,?)`)
      .bind(telegramId,targetUserId,message.from.username || null,message.from.first_name || null,now,now).run();
    await c.env.DB.prepare(`UPDATE telegram_login_challenges SET status='COMPLETED',telegram_user_id=?,completed_at=? WHERE id=? AND status='PENDING'`).bind(telegramId,now,challengeRow.id).run();
    await sendFrontendTelegramText(c.env,message.chat.id,'เชื่อมโยงบัญชี CHANAD กับ Telegram สำเร็จแล้ว คุณสามารถเข้าสู่ระบบด้วย Telegram และรับการแจ้งเตือนโบนัสกับการถอนเงินได้');
    return c.json({ok:true,bound:true});
  }
  let link = await c.env.DB.prepare(`SELECT l.user_id,u.username,u.status FROM telegram_user_links l JOIN users u ON u.id=l.user_id WHERE l.telegram_user_id=?`).bind(telegramId).first<{user_id:string;username:string;status:string}>();
  let created = false;
  if (!link) {
    let username = '';
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    for (let attempt=0;attempt<20;attempt++) {
      const bytes = crypto.getRandomValues(new Uint8Array(9));
      username = Array.from(bytes).map((b)=>alphabet[b % alphabet.length]).join('');
      const exists = await c.env.DB.prepare('SELECT id FROM users WHERE lower(username)=lower(?)').bind(username).first();
      if (!exists) break;
      username = '';
    }
    if (!username) return c.json({error:'TELEGRAM_USERNAME_GENERATION_FAILED'},503);
    const userId = `usr-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const randomPassword = Array.from(crypto.getRandomValues(new Uint8Array(24))).map((b)=>b.toString(16).padStart(2,'0')).join('');
    const passwordHash = await hashSecretForStorage(randomPassword);
    const ownReferralCode = await generateReferralCode(c.env.DB);
    if (!ownReferralCode) return c.json({error:'REFERRAL_CODE_GENERATION_FAILED'},503);
    await c.env.DB.batch([
      c.env.DB.prepare(`INSERT INTO users(id,username,password_hash,status,vip_level,created_at,updated_at,telegram_password_setup_required) VALUES(?,?,?,'ACTIVE',0,?,?,1)`).bind(userId,username,passwordHash,now,now),
      c.env.DB.prepare(`INSERT INTO user_profiles(user_id,nickname,bound_name,avatar_id,unread_messages_count,updated_at) VALUES(?,?,NULL,'avatar-01',0,?)`).bind(userId,username,now),
      c.env.DB.prepare(`INSERT INTO wallet_accounts(user_id,currency,available_balance,frozen_balance,version,updated_at) VALUES(?,'THB',0,0,1,?)`).bind(userId,now),
      c.env.DB.prepare(`INSERT INTO user_security(user_id,trade_password_hash,failed_login_attempts,locked_until,updated_at) VALUES(?,NULL,0,NULL,?)`).bind(userId,now),
      c.env.DB.prepare(`INSERT INTO referral_codes(user_id,code,created_at) VALUES(?,?,?)`).bind(userId,ownReferralCode,now),
      ...(inviterId ? [c.env.DB.prepare(`INSERT INTO referral_bindings(invitee_id,inviter_id,bound_at) VALUES(?,?,?)`).bind(userId,inviterId,now)] : []),
      c.env.DB.prepare(`INSERT INTO telegram_user_links(telegram_user_id,user_id,telegram_username,first_name,linked_at,last_seen_at) VALUES(?,?,?,?,?,?)`).bind(telegramId,userId,message.from.username || null,message.from.first_name || null,now,now)
    ]);
    link = {user_id:userId,username,status:'ACTIVE'};
    created = true;
  } else {
    await c.env.DB.prepare(`UPDATE telegram_user_links SET telegram_username=?,first_name=?,last_seen_at=? WHERE telegram_user_id=?`).bind(message.from.username || null,message.from.first_name || null,new Date().toISOString(),telegramId).run();
  }
  if (link.status !== 'ACTIVE') { await sendFrontendTelegramText(c.env,message.chat.id,'บัญชีนี้ไม่สามารถเข้าสู่ระบบได้ในขณะนี้ กรุณาติดต่อฝ่ายบริการ CHANAD'); return c.json({ok:true,blocked:true}); }
  if (challenge) {
    await c.env.DB.prepare(`UPDATE telegram_login_challenges SET status='COMPLETED',user_id=?,telegram_user_id=?,completed_at=? WHERE challenge_hash=? AND status='PENDING' AND expires_at>?`)
      .bind(link.user_id,telegramId,new Date().toISOString(),await sha256Hex(challenge),new Date().toISOString()).run();
  }
  if (created) await sendFrontendRegistrationGuide(c.env,message.chat.id,link.username,new URL(c.req.url).origin);
  else await sendFrontendTelegramText(c.env,message.chat.id,`เข้าสู่ระบบ CHANAD สำเร็จ ชื่อผู้ใช้: ${link.username}\nกรุณาตั้งรหัสผ่านเข้าสู่ระบบในศูนย์ความปลอดภัย เพื่อป้องกันการสูญเสียบัญชี`);
  return c.json({ok:true,registered:created,loggedIn:!created,username:link.username});
});
app.post('/api/telegram/webhook', async (c) => {
const secretHeader = c.req.header('x-telegram-bot-api-secret-token');
const adminWebhookSecret = c.env.ADMIN_BOT_WEBHOOK_SECRET;
if (!adminWebhookSecret) {
return c.json({ error: 'WEBHOOK_SECRET_NOT_CONFIGURED' }, 503);
}
if (!secretHeader || !constantTimeEqual(secretHeader, adminWebhookSecret)) {
return c.json({ error: 'UNAUTHORIZED_WEBHOOK' }, 401);
}
const update = await c.req.json<{
message?: { message_id: number; text?: string; from?: { id: number }; chat: { id: number; type?: string } };
callback_query?: {
id: string;
data?: string;
from: { id: number };
message?: { chat: { id: number; type?: string } };
};
}>();
const incomingMessage = update.message;
if (incomingMessage?.text && incomingMessage.chat.type === 'private' && incomingMessage.from?.id !== undefined && String(incomingMessage.chat.id) === String(incomingMessage.from.id)) {
  await handleBotMessage(c.env, v9Deps, incomingMessage);
  return c.json({ ok: true, handledMessageId: incomingMessage.message_id });
}
const cb = update.callback_query;
if (!cb || !cb.data) {
return c.json({ ok: true });
}
if (cb.message?.chat.type !== 'private' || String(cb.message.chat.id) !== String(cb.from.id)) return c.json({ok:true,ignored:true});
const cbChatId = String(cb.message?.chat.id ?? '');
const cbSession = cbChatId ? await c.env.DB.prepare('SELECT admin_id FROM telegram_admin_sessions WHERE chat_id=? AND expires_at>?').bind(cbChatId, new Date().toISOString()).first<{ admin_id: string }>() : null;
if (!cbSession) {
await answerTelegramCallback(c.env, cb.id, 'คุณไม่มีสิทธิ์ดำเนินการนี้');
return c.json({ error: 'FORBIDDEN_TELEGRAM_ADMIN' }, 403);
}
const seen = await c.env.DB
.prepare('SELECT callback_query_id FROM telegram_callbacks WHERE callback_query_id = ?')
.bind(cb.id)
.first();
if (seen) {
await answerTelegramCallback(c.env, cb.id, 'รายการนี้ได้รับการดำเนินการแล้ว');
return c.json({ ok: true, idempotentReplay: true });
}
const parts = cb.data.split(':');
const adminTag = cbSession.admin_id;
let actionOutcome: unknown = { ignored: true };
if (parts.length === 3 && (parts[1] === 'APPROVE' || parts[1] === 'REJECT') && (parts[0] === 'dep' || parts[0] === 'wdr')) {
  if (c.env.ENABLE_REAL_PAYMENTS !== 'true') {
    await answerTelegramCallback(c.env, cb.id, 'ระบบชำระเงินจริงถูกปิดอยู่ในขณะนี้');
    return c.json({ ok: false, error: 'REAL_PAYMENTS_DISABLED' }, 503);
  }
  const isDeposit = parts[0] === 'dep';
  const detail = isDeposit
    ? await c.env.DB.prepare('SELECT d.order_no,d.requested_amount,d.payable_amount,d.payer_name,u.username FROM deposit_orders d JOIN users u ON u.id=d.user_id WHERE d.order_no=?').bind(parts[2]).first<{ order_no: string; requested_amount: number; payable_amount: number; payer_name: string; username: string }>()
    : await c.env.DB.prepare('SELECT w.order_no,w.amount,u.username FROM withdrawal_orders w JOIN users u ON u.id=w.user_id WHERE w.order_no=?').bind(parts[2]).first<{ order_no: string; amount: number; username: string }>();
  if (!detail) {
    await answerTelegramCallback(c.env, cb.id, 'ไม่พบคำสั่งซื้อ');
    return c.json({ error: 'ORDER_NOT_FOUND' }, 404);
  }
  await c.env.DB.prepare('DELETE FROM admin_confirmations WHERE expires_at<? OR used_at IS NOT NULL').bind(new Date().toISOString()).run();
  const confirmationId = crypto.randomUUID();
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 2 * 60 * 1000).toISOString();
  await c.env.DB.prepare('INSERT INTO admin_confirmations (id,admin_id,action_payload,expires_at,created_at) VALUES (?,?,?,?,?)')
    .bind(confirmationId, adminTag, cb.data, expiresAt, now).run();
  const actionLabel = parts[1] === 'APPROVE' ? (isDeposit ? 'อนุมัติและเพิ่มยอดฝากเงิน' : 'ยืนยันว่าการถอนเงินเสร็จสมบูรณ์') : (isDeposit ? 'ปฏิเสธคำขอฝากเงิน' : 'ปฏิเสธคำขอถอนเงิน');
  const amountLabel = isDeposit ? `จำนวนเงินที่ขอ ฿${(detail as {requested_amount:number}).requested_amount.toFixed(2)} / ยอดชำระจริง ฿${(detail as {payable_amount:number}).payable_amount.toFixed(2)}` : `จำนวนเงินถอน ฿${(detail as {amount:number}).amount.toFixed(2)}`;
  await notifyAdmins(c.env, `ยืนยันครั้งที่สอง: ${actionLabel}
ผู้ใช้: ${detail.username}
คำสั่งซื้อ: ${detail.order_no}
${amountLabel}

หลังยืนยัน ระบบจะเปลี่ยนสถานะเงินจริง การยืนยันนี้มีอายุ 2 นาที`, [[{ text: `ยืนยัน${actionLabel}`, callback_data: `confirm:${confirmationId}` }]]);
  await c.env.DB.prepare('INSERT INTO telegram_callbacks (callback_query_id,telegram_user_id,action_payload,processed_at,status) VALUES (?,?,?,?,?)')
    .bind(cb.id, cbChatId, cb.data, now, 'AWAITING_CONFIRMATION').run();
  await answerTelegramCallback(c.env, cb.id, 'ส่งคำขอยืนยันครั้งที่สองแล้ว กรุณาตรวจสอบจำนวนเงินและคำสั่งซื้อ');
  return c.json({ ok: true, awaitingConfirmation: true, confirmationId });
}
if (parts.length === 2 && parts[0] === 'confirm') {
  const confirmation = await c.env.DB.prepare('SELECT id,action_payload FROM admin_confirmations WHERE id=? AND admin_id=? AND used_at IS NULL AND expires_at>?')
    .bind(parts[1], adminTag, new Date().toISOString()).first<{ id: string; action_payload: string }>();
  if (!confirmation) {
    await answerTelegramCallback(c.env, cb.id, 'การยืนยันหมดอายุหรือถูกใช้ไปแล้ว');
    return c.json({ error: 'ADMIN_CONFIRMATION_EXPIRED_OR_USED' }, 409);
  }
  const consumed = await c.env.DB.prepare('UPDATE admin_confirmations SET used_at=? WHERE id=? AND admin_id=? AND used_at IS NULL AND expires_at>?')
    .bind(new Date().toISOString(), confirmation.id, adminTag, new Date().toISOString()).run();
  if (Number(consumed.meta?.changes || 0) !== 1) {
    await answerTelegramCallback(c.env, cb.id, 'การยืนยันนี้ถูกใช้ไปแล้ว');
    return c.json({ error: 'ADMIN_CONFIRMATION_ALREADY_USED' }, 409);
  }
  const action = confirmation.action_payload.split(':');
  if (c.env.ENABLE_REAL_PAYMENTS !== 'true') actionOutcome = { ok: false, error: 'REAL_PAYMENTS_DISABLED' };
  else if (action[0] === 'dep') actionOutcome = await finalizeDepositReview(c.env.DB, action[2], action[1] as 'APPROVE' | 'REJECT', adminTag, 'Confirmed twice via Telegram Bot');
  else if (action[0] === 'wdr') {
    actionOutcome = await finalizeWithdrawalReview(c.env.DB, action[2], action[1] as 'APPROVE' | 'REJECT', adminTag, 'Confirmed twice via Telegram Bot');
    const paid = actionOutcome as {ok?:boolean;status?:string};
    if (paid.ok && paid.status === 'PAID') {
      const member = await c.env.DB.prepare('SELECT user_id,amount FROM withdrawal_orders WHERE order_no=?').bind(action[2]).first<{user_id:string;amount:number}>();
      if (member) c.executionCtx.waitUntil(sendTelegramUserNotice(c.env,c.env.DB,member.user_id,`ถอนเงิน CHANAD สำเร็จ: ฿${Number(member.amount).toFixed(2)}。`,`WITHDRAWAL_PAID:${action[2]}`));
    }
  }
}
const outcome = actionOutcome as { ok?: boolean; error?: string };
if (outcome && outcome.ok === false && outcome.error !== 'ORDER_ALREADY_FINALIZED') {
await answerTelegramCallback(c.env, cb.id, outcome.error || 'ดำเนินการไม่สำเร็จ');
return c.json({ ok: false, handledCallbackId: cb.id, actionOutcome }, 409);
}
await c.env.DB
.prepare('INSERT OR IGNORE INTO telegram_callbacks (callback_query_id, telegram_user_id, action_payload, processed_at, status) VALUES (?, ?, ?, ?, ?)')
.bind(cb.id, cbChatId, cb.data, new Date().toISOString(), 'COMPLETED')
.run();
await answerTelegramCallback(c.env, cb.id, 'ดำเนินการแล้ว');
return c.json({ ok: true, handledCallbackId: cb.id, actionOutcome });
});
app.all('/api/*', (c) => c.json({ error: 'API_ROUTE_NOT_FOUND' }, 404));
app.all('*', async (c) => {
const res = await c.env.ASSETS.fetch(c.req.raw);
const p = new URL(c.req.url).pathname;
// Hashed build assets are immutable; images/games revalidate; HTML must always be fresh.
const headers = new Headers(res.headers);
if (/^\/assets\/index-[A-Za-z0-9_-]+\.(js|css)$/.test(p)) headers.set('cache-control', 'public, max-age=31536000, immutable');
else if (/\.(webp|png|jpg|jpeg|svg|avif|woff2?)$/i.test(p)) headers.set('cache-control', 'public, max-age=86400, stale-while-revalidate=604800');
else if (res.headers.get('content-type')?.includes('text/html')) headers.set('cache-control', 'no-cache');
return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
});
export default {
fetch: app.fetch,
async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
if (event.cron === '* * * * *' || event.cron === '*/1 * * * *') {
  ctx.waitUntil((async () => {
    const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const now = new Date().toISOString();
    const nowBangkok = formatBangkokTime(new Date());
    await env.DB.batch([
      env.DB.prepare("DELETE FROM withdrawal_orders WHERE status='CREATING' AND created_at < ?").bind(cutoff),
      env.DB.prepare("DELETE FROM user_sessions WHERE expires_at < ?").bind(now),
      env.DB.prepare("DELETE FROM admin_sessions WHERE expires_at < ?").bind(now),
      env.DB.prepare("UPDATE game_sessions SET status='EXPIRED' WHERE status='ACTIVE' AND expires_at < ?").bind(now),
      env.DB.prepare("UPDATE deposit_orders SET status='EXPIRED',updated_at=? WHERE status='PENDING_PAYMENT' AND expires_at_bkk < ?").bind(now,nowBangkok),
      env.DB.prepare("DELETE FROM api_rate_limits WHERE window_start < ?").bind(new Date(Date.now()-3*60000).toISOString()),
      env.DB.prepare("DELETE FROM captcha_challenges WHERE expires_at < ? OR consumed_at IS NOT NULL").bind(now),
      env.DB.prepare("DELETE FROM account_recovery_challenges WHERE expires_at < ? OR consumed_at IS NOT NULL").bind(now),
      env.DB.prepare("DELETE FROM account_recovery_ip_limits WHERE window_start < ?").bind(new Date(Date.now()-2*86400000).toISOString()),
      env.DB.prepare("DELETE FROM admin_confirmations WHERE expires_at < ? OR used_at IS NOT NULL").bind(now),
      env.DB.prepare("DELETE FROM admin_auth_attempts WHERE created_at < ?").bind(new Date(Date.now()-2*3600000).toISOString()),
      env.DB.prepare("DELETE FROM telegram_login_challenges WHERE expires_at < ? OR status IN ('CONSUMED','EXPIRED')").bind(now),
      env.DB.prepare("DELETE FROM telegram_admin_login_challenges WHERE expires_at < ?").bind(now),
      env.DB.prepare("DELETE FROM telegram_login_ip_limits WHERE window_start < ?").bind(new Date(Date.now()-2*86400000).toISOString()),
      env.DB.prepare("DELETE FROM telegram_initdata_replays WHERE expires_at < ?").bind(now),
      env.DB.prepare("UPDATE telegram_notification_outbox SET status='PENDING',processing_at=NULL WHERE status='PROCESSING' AND processing_at < ?").bind(new Date(Date.now()-5*60*1000).toISOString()),
      env.DB.prepare("UPDATE telegram_notification_outbox SET status='FAILED',last_error='MAX_ATTEMPTS' WHERE status='PENDING' AND attempts>=10"),
      env.DB.prepare("DELETE FROM auth_registration_attempts WHERE created_at < ?").bind(new Date(Date.now()-2*86400000).toISOString()),
      env.DB.prepare("DELETE FROM auth_login_attempts WHERE created_at < ?").bind(new Date(Date.now()-2*86400000).toISOString())
    ]);
    if (env.FRONTEND_BOT_TOKEN) {
      const pending = await env.DB.prepare(`SELECT user_id,message,idempotency_key FROM telegram_notification_outbox WHERE status='PENDING' AND attempts<10 AND next_attempt_at<=? ORDER BY created_at LIMIT 100`).bind(now).all<{user_id:string;message:string;idempotency_key:string}>();
      const jobs = pending.results || [];
      for (let offset=0; offset<jobs.length; offset+=10) await Promise.all(jobs.slice(offset,offset+10).map((job)=>sendTelegramUserNotice(env,env.DB,job.user_id,job.message,job.idempotency_key)));
    }
  })());
  return;
}
if (event.cron === '0 17 * * *') {
  const cycleDate = getBangkokCycleDate(-1);
  ctx.waitUntil(runDailyRewardDispatch(env.DB, 'LOSS_RETURN', cycleDate));
  ctx.waitUntil(runReferralCommission(env.DB, cycleDate).catch((e) => console.error('referral_commission_failed', String(e))));
}
}
};
