import type { Hono } from 'hono';
import type { Env } from './index';
import { applyLedgerEntry } from './services/ledgerService';
import { constantTimeEqual, hashSecretForStorage, issueAdminSession, resolveUserSession } from './services/authService';
import {
  bangkokDate, bangkokDayRange, bangkokWeekKey, describeBotCommand, isWriteCommand, levelForTurnover, parseBotCommand,
  pickWheelPrize, secureRandomInt, shiftBangkokDate, spinsFromAmount, validateRescueTiers,
  type BotCommand, type RescueTier
} from './services/v9Logic';
import { sendTelegramTextReply } from './bot/telegramBotService';

type DB = D1Database;
type AppT = Hono<{ Bindings: Env }>;

export interface V9Deps {
  recordAuditLog: (db: DB, adminId: string, action: string, targetType: string, targetId: string, before: string | null, after: string | null, remark?: string) => Promise<void>;
  notifyUser: (db: DB, userId: string, title: string, body: string, category?: string) => Promise<void>;
  hashPrivateIdentifier: (secret: string | undefined, value: string) => Promise<string>;
  finalizeDepositReview: (db: DB, orderNo: string, decision: 'APPROVE' | 'REJECT', adminId: string, remark?: string) => Promise<unknown>;
  finalizeWithdrawalReview: (db: DB, orderNo: string, decision: 'APPROVE' | 'REJECT', adminId: string, remark?: string, refundOnReject?: boolean) => Promise<unknown>;
  notifyTelegramUser: (env: Env, db: DB, userId: string, message: string, idempotencyKey: string) => Promise<void>;
}

const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const money = (v: unknown) => Number(num(v).toFixed(2));
const isMoney = (v: number) => Number.isFinite(v) && v > 0 && Math.abs(v * 100 - Math.round(v * 100)) < 1e-8;

async function getSetting(db: DB, key: string, fallback: string): Promise<string> {
  const row = await db.prepare('SELECT setting_value FROM platform_settings WHERE setting_key=?').bind(key).first<{ setting_value: string }>();
  return row?.setting_value ?? fallback;
}
async function setSetting(db: DB, key: string, value: string, by: string) {
  await db.prepare(`INSERT INTO platform_settings (setting_key,setting_value,updated_at,updated_by) VALUES (?,?,?,?)
    ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at,updated_by=excluded.updated_by`)
    .bind(key, value, new Date().toISOString(), by).run();
}

/** Raises (never lowers) a user's VIP level from cumulative turnover unless an admin pinned it. */
export async function syncVipLevel(db: DB, userId: string): Promise<{ level: number; turnover: number }> {
  const user = await db.prepare('SELECT vip_level,vip_manual FROM users WHERE id=?').bind(userId).first<{ vip_level: number; vip_manual: number }>();
  const total = await db.prepare('SELECT COALESCE(SUM(bet_amount),0) AS t FROM game_records WHERE user_id=?').bind(userId).first<{ t: number }>();
  const turnover = money(total?.t);
  if (!user) return { level: 0, turnover };
  if (Number(user.vip_manual) === 1) return { level: Number(user.vip_level), turnover };
  const levels = await db.prepare('SELECT level,required_turnover FROM vip_levels ORDER BY level').all<{ level: number; required_turnover: number }>();
  const target = levelForTurnover(levels.results || [], turnover);
  if (target > Number(user.vip_level)) {
    await db.prepare('UPDATE users SET vip_level=?,updated_at=? WHERE id=? AND vip_level<?').bind(target, new Date().toISOString(), userId, target).run();
    return { level: target, turnover };
  }
  return { level: Number(user.vip_level), turnover };
}

async function resolveUser(db: DB, identifier: string) {
  return db.prepare('SELECT id,username,status,vip_level FROM users WHERE id=? OR lower(username)=lower(?) LIMIT 1')
    .bind(identifier, identifier).first<{ id: string; username: string; status: string; vip_level: number }>();
}

export async function adminAdjustBalance(db: DB, deps: V9Deps, adminId: string, userId: string, direction: 'CREDIT' | 'DEBIT', amount: number, reason: string, requestId: string) {
  if (!isMoney(amount) || amount > 10_000_000) throw new Error('INVALID_LEDGER_AMOUNT');
  if (!reason.trim() || reason.length > 200) throw new Error('REASON_REQUIRED');
  if (!/^[A-Za-z0-9-]{8,80}$/.test(requestId)) throw new Error('INVALID_IDEMPOTENCY_KEY');
  const key = `admin-adjust:${requestId}`;
  const ledger = await applyLedgerEntry({
    db, userId, idempotencyKey: key, entryType: direction === 'CREDIT' ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT', amount,
    referenceType: 'ADMIN_ADJUSTMENT', referenceId: requestId, remark: `管理员调整：${reason}`,
    afterStatements: [db.prepare('INSERT OR IGNORE INTO admin_balance_adjustments (id,user_id,admin_id,direction,amount,reason,request_id,ledger_key,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(`adj-${crypto.randomUUID()}`, userId, adminId, direction, amount, reason.trim(), requestId, key, new Date().toISOString())]
  });
  if (!ledger.idempotentReplay) {
    await deps.recordAuditLog(db, adminId, direction === 'CREDIT' ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT', 'USER', userId, null, JSON.stringify({ amount, reason }));
    await deps.notifyUser(db, userId, direction === 'CREDIT' ? 'ยอดเงินถูกเพิ่มโดยผู้ดูแล' : 'ยอดเงินถูกปรับโดยผู้ดูแล', `${direction === 'CREDIT' ? 'เพิ่ม' : 'หัก'} ฿${amount.toFixed(2)} · ${reason}`, 'WALLET');
  }
  return ledger;
}

async function grantManualReward(db: DB, deps: V9Deps, adminId: string, userIds: string[], amount: number, name: string, remark: string, requestId: string) {
  const now = new Date().toISOString();
  const cycle = bangkokDate();
  for (let i = 0; i < userIds.length; i += 25) {
    const stmts: D1PreparedStatement[] = [];
    for (const uid of userIds.slice(i, i + 25)) {
      const rid = `rew-${requestId}-${uid}`;
      stmts.push(db.prepare(`INSERT OR IGNORE INTO reward_records (id,dispatch_key,user_id,reward_type,cycle_date,base_amount,reward_amount,status,description,created_at,reward_name,reward_remark,created_by,dispatch_group_id)
        VALUES (?,?,?,'ACTIVITY',?,0,?,'UNCLAIMED',?,?,?,?,?,?)`).bind(rid, `MANUAL:${requestId}:${uid}`, uid, cycle, amount, name, now, name, remark, adminId, `grp-${requestId}`));
      stmts.push(db.prepare(`INSERT OR IGNORE INTO user_notifications (id,user_id,title,body,category,is_read,created_at) VALUES (?,?,?,?, 'REWARD',0,?)`)
        .bind(`ntf-${requestId}-${uid}`, uid, name, remark || 'คุณได้รับโบนัส กรุณาไปที่ศูนย์โบนัสเพื่อกดรับ', now));
    }
    await db.batch(stmts);
  }
  await deps.recordAuditLog(db, adminId, 'GRANT_REWARD', 'REWARD_GROUP', `grp-${requestId}`, null, JSON.stringify({ count: userIds.length, amount, name }));
}

/* ------------------------------------------------------------------ wheel */

async function wheelContext(db: DB, userId: string) {
  const today = bangkokDate();
  const yesterday = shiftBangkokDate(today, -1);
  const range = bangkokDayRange(yesterday);
  const [enabled, depositUnit, turnoverUnit, cap] = await Promise.all([
    getSetting(db, 'wheel_enabled', '1'), getSetting(db, 'wheel_deposit_unit', '400'), getSetting(db, 'wheel_turnover_unit', '3000'), getSetting(db, 'wheel_channel_cap', '20')
  ]);
  const vip = await syncVipLevel(db, userId);
  const level = await db.prepare('SELECT daily_spins FROM vip_levels WHERE level=?').bind(vip.level).first<{ daily_spins: number }>();
  const dep = await db.prepare("SELECT COALESCE(SUM(requested_amount),0) AS t FROM deposit_orders WHERE user_id=? AND status='APPROVED' AND reviewed_at>=? AND reviewed_at<?").bind(userId, range.startUtc, range.endUtc).first<{ t: number }>();
  const tov = await db.prepare('SELECT COALESCE(SUM(bet_amount),0) AS t FROM game_records WHERE user_id=? AND created_at>=? AND created_at<?').bind(userId, range.startUtc, range.endUtc).first<{ t: number }>();
  const capN = Math.max(1, Math.floor(num(cap, 20)));
  const channels = [
    { channel: 'VIP' as const, spins: Math.min(capN, Number(level?.daily_spins ?? 1)), basis: vip.level, unit: 0 },
    { channel: 'DEPOSIT' as const, spins: spinsFromAmount(num(dep?.t), num(depositUnit, 400), capN), basis: money(dep?.t), unit: num(depositUnit, 400) },
    { channel: 'TURNOVER' as const, spins: spinsFromAmount(num(tov?.t), num(turnoverUnit, 3000), capN), basis: money(tov?.t), unit: num(turnoverUnit, 3000) }
  ];
  const grants = await db.prepare('SELECT channel,spins FROM wheel_grants WHERE user_id=? AND day_bkk=?').bind(userId, today).all<{ channel: string; spins: number }>();
  const claimed = new Map((grants.results || []).map((g) => [g.channel, Number(g.spins)]));
  const bal = await db.prepare('SELECT spins_granted,spins_used FROM wheel_balances WHERE user_id=? AND day_bkk=?').bind(userId, today).first<{ spins_granted: number; spins_used: number }>();
  return {
    today, enabled: enabled !== '0', vipLevel: vip.level, turnover: vip.turnover,
    channels: channels.map((c) => ({ ...c, claimed: claimed.has(c.channel), claimedSpins: claimed.get(c.channel) || 0 })),
    spinsLeft: Math.max(0, Number(bal?.spins_granted || 0) - Number(bal?.spins_used || 0)), spinsGranted: Number(bal?.spins_granted || 0)
  };
}

async function settlePendingSpins(db: DB, userId: string) {
  const rows = await db.prepare("SELECT id,amount FROM wheel_spins WHERE user_id=? AND status='PENDING' AND amount>0 ORDER BY created_at LIMIT 10").bind(userId).all<{ id: string; amount: number }>();
  for (const row of rows.results || []) await payWheelSpin(db, userId, row.id, Number(row.amount));
}
async function payWheelSpin(db: DB, userId: string, spinId: string, amount: number) {
  const now = new Date().toISOString();
  return applyLedgerEntry({
    db, userId, idempotencyKey: `wheel-spin:${spinId}`, entryType: 'REWARD_CLAIM', amount, referenceType: 'WHEEL_SPIN', referenceId: spinId, remark: 'Lucky wheel prize',
    afterStatements: [db.prepare("UPDATE wheel_spins SET status='PAID',paid_at=? WHERE id=? AND user_id=?").bind(now, spinId, userId)]
  });
}

/* --------------------------------------------------------------------- bot */

const BOT_HELP = [
  'CHANAD 管理机器人（中文自然语言）',
  '',
  '登录：登录 管理密码。退出：退出',
  '查询：查 用户名 / 今日数据 / 查充值 / 查提现 / 转盘数据',
  '加款：给alice加款100 备注  |  扣款：alice扣款50 原因',
  '账号：封号 alice / 解封 alice / 设置VIP alice 3',
  '奖励：发奖励 alice 88 活动奖励 / 全员发奖励 50 周末福利',
  '审核：通过充值 订单号 / 拒绝提现 订单号',
  '公告：发公告 标题|内容',
  '所有写操作都会先给出确认码，回复「确认 码」才会执行，2分钟内有效。'
].join('\n');


async function botSession(db: DB, chatId: string) {
  return db.prepare('SELECT admin_id FROM telegram_admin_sessions WHERE chat_id=? AND expires_at>?').bind(chatId, new Date().toISOString()).first<{ admin_id: string }>();
}

export async function listAdminChatIds(db: DB): Promise<string[]> {
  const rows = await db.prepare('SELECT chat_id FROM telegram_admin_sessions WHERE expires_at>?').bind(new Date().toISOString()).all<{ chat_id: string }>();
  return (rows.results || []).map((r) => r.chat_id);
}

async function executeBotAction(db: DB, env: Env, deps: V9Deps, adminId: string, cmd: BotCommand, requestId: string): Promise<string> {
  switch (cmd.kind) {
    case 'adjust_balance': {
      const u = await resolveUser(db, cmd.identifier); if (!u) return `未找到用户：${cmd.identifier}`;
      const r = await adminAdjustBalance(db, deps, adminId, u.id, cmd.direction, cmd.amount, cmd.reason, requestId);
      return `已${cmd.direction === 'CREDIT' ? '加款' : '扣款'} ${u.username} ฿${cmd.amount.toFixed(2)}，当前余额 ฿${Number(r.balanceAfter).toFixed(2)}`;
    }
    case 'set_status': {
      const u = await resolveUser(db, cmd.identifier); if (!u) return `未找到用户：${cmd.identifier}`;
      await db.prepare('UPDATE users SET status=?,updated_at=? WHERE id=?').bind(cmd.status, new Date().toISOString(), u.id).run();
      if (cmd.status === 'SUSPENDED') await db.prepare('DELETE FROM user_sessions WHERE user_id=?').bind(u.id).run();
      await deps.recordAuditLog(db, adminId, 'BOT_SET_STATUS', 'USER', u.id, u.status, cmd.status);
      return `${u.username} 已${cmd.status === 'SUSPENDED' ? '封号' : '解封'}`;
    }
    case 'set_vip': {
      if (cmd.level < 0 || cmd.level > 5) return 'VIP 等级必须在 0-5 之间';
      const u = await resolveUser(db, cmd.identifier); if (!u) return `未找到用户：${cmd.identifier}`;
      await db.prepare('UPDATE users SET vip_level=?,vip_manual=1,updated_at=? WHERE id=?').bind(cmd.level, new Date().toISOString(), u.id).run();
      await deps.recordAuditLog(db, adminId, 'BOT_SET_VIP', 'USER', u.id, String(u.vip_level), String(cmd.level));
      return `${u.username} 已设置为 VIP${cmd.level}（手动锁定，不再自动升级）`;
    }
    case 'grant_reward': {
      const u = await resolveUser(db, cmd.identifier); if (!u) return `未找到用户：${cmd.identifier}`;
      if (!isMoney(cmd.amount) || cmd.amount > 100000) return '奖励金额无效';
      await grantManualReward(db, deps, adminId, [u.id], cmd.amount, cmd.name, '', requestId);
      return `已向 ${u.username} 发放「${cmd.name}」฿${cmd.amount.toFixed(2)}，用户需在奖励中心领取`;
    }
    case 'grant_reward_all': {
      if (!isMoney(cmd.amount) || cmd.amount > 100000) return '奖励金额无效';
      const rows = await db.prepare("SELECT id FROM users WHERE status='ACTIVE'").all<{ id: string }>();
      const ids = (rows.results || []).map((r) => r.id);
      await grantManualReward(db, deps, adminId, ids, cmd.amount, cmd.name, '', requestId);
      return `已向 ${ids.length} 位正常会员发放「${cmd.name}」฿${cmd.amount.toFixed(2)}`;
    }
    case 'review_order': {
      if (env.ENABLE_REAL_PAYMENTS !== 'true') return '真实支付开关（ENABLE_REAL_PAYMENTS）未开启，无法审核订单';
      const r = cmd.orderType === 'deposit'
        ? await deps.finalizeDepositReview(db, cmd.orderNo, cmd.decision, adminId, '机器人审核')
        : await deps.finalizeWithdrawalReview(db, cmd.orderNo, cmd.decision, adminId, '机器人审核');
      const o = r as { ok?: boolean; error?: string; status?: string };
      if (o.ok && cmd.orderType === 'withdrawal' && o.status === 'PAID') {
        const member = await db.prepare('SELECT user_id,amount FROM withdrawal_orders WHERE order_no=?').bind(cmd.orderNo).first<{user_id:string;amount:number}>();
        if (member) await deps.notifyTelegramUser(env,db,member.user_id,`ถอนเงิน CHANAD สำเร็จ: ฿${Number(member.amount).toFixed(2)}。`,`WITHDRAWAL_PAID:${cmd.orderNo}`);
      }
      return o.ok ? `订单 ${cmd.orderNo} 处理完成：${o.status}` : `订单处理失败：${o.error || '未知错误'}`;
    }
    case 'post_announcement': {
      const now = new Date().toISOString();
      await db.prepare("INSERT INTO announcements (id,title_th,body_th,status,sort_order,created_at,updated_at) VALUES (?,?,?,'PUBLISHED',0,?,?)")
        .bind(`ann-${crypto.randomUUID()}`, cmd.title.slice(0, 100), cmd.body.slice(0, 5000), now, now).run();
      await deps.recordAuditLog(db, adminId, 'BOT_POST_ANNOUNCEMENT', 'ANNOUNCEMENT', cmd.title, null, cmd.body.slice(0, 200));
      return `公告「${cmd.title}」已发布。注意：玩家端公告请使用泰语内容。`;
    }
    default: return '不支持的操作';
  }
}

export async function handleBotMessage(env: Env, deps: V9Deps, msg: { message_id: number; text?: string; chat: { id: number } }) {
  const db = env.DB;
  const chatId = String(msg.chat.id);
  const reply = (t: string) => sendTelegramTextReply(env, chatId, t);
  const rawText = (msg.text || '').trim();
  const cmd = parseBotCommand(rawText);
  if (cmd.kind === 'login') {
    if (!env.ADMIN_PASSWORD) { await reply('服务器尚未配置管理密码（Cloudflare Secret：ADMIN_PASSWORD）。'); return; }
    const key = await deps.hashPrivateIdentifier(env.IP_HASH_SECRET, `tg-chat:${chatId}`);
    const cutoff = new Date(Date.now() - 15 * 60000).toISOString();
    const attempts = await db.prepare('SELECT COUNT(*) AS n FROM admin_auth_attempts WHERE ip_hash=? AND created_at>=?').bind(key, cutoff).first<{ n: number }>();
    if (Number(attempts?.n || 0) >= 8) { await reply('尝试次数过多，请15分钟后再试。'); return; }
    await db.prepare('INSERT INTO admin_auth_attempts (id,ip_hash,created_at) VALUES (?,?,?)').bind(`aat-${crypto.randomUUID()}`, key, new Date().toISOString()).run();
    const token = env.ADMIN_BOT_TOKEN;
    if (token) { try { await fetch(`https://api.telegram.org/bot${token}/deleteMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: msg.chat.id, message_id: msg.message_id }) }); } catch { /* ignore */ } }
    if (!constantTimeEqual(cmd.password, env.ADMIN_PASSWORD)) { await reply('密码错误。'); return; }
    const admin = await ensureAdmin(db);
    const now = new Date();
    await db.prepare('INSERT INTO telegram_admin_sessions (chat_id,admin_id,expires_at,created_at) VALUES (?,?,?,?) ON CONFLICT(chat_id) DO UPDATE SET admin_id=excluded.admin_id,expires_at=excluded.expires_at,created_at=excluded.created_at')
      .bind(chatId,admin.id,new Date(now.getTime()+12*3600000).toISOString(),now.toISOString()).run();
    await db.prepare('DELETE FROM admin_auth_attempts WHERE ip_hash=?').bind(key).run();
    await deps.recordAuditLog(db,admin.id,'BOT_LOGIN','TELEGRAM_CHAT',chatId,null,null);
    await reply('验证成功，机器人已启动。会话有效期 12 小时。发送「帮助」查看指令。');
    return;
  }
  const session = await botSession(db, chatId);
  if (!session) { await reply('请先登录：发送「登录 管理密码」'); return; }
  const adminId = session.admin_id;
  if (cmd.kind === 'logout') { await db.prepare('DELETE FROM telegram_admin_sessions WHERE chat_id=?').bind(chatId).run(); await reply('已退出。'); return; }
  if (cmd.kind === 'help') { await reply(BOT_HELP); return; }
  if (cmd.kind === 'cancel') { await db.prepare('UPDATE telegram_pending_actions SET used_at=? WHERE chat_id=? AND used_at IS NULL').bind(new Date().toISOString(), chatId).run(); await reply('已取消待确认操作。'); return; }
  if (cmd.kind === 'confirm') {
    const now = new Date().toISOString();
    const pending = await db.prepare('SELECT id,action_json,summary FROM telegram_pending_actions WHERE id=? AND chat_id=? AND used_at IS NULL AND expires_at>?').bind(`${chatId}:${cmd.code}`, chatId, now).first<{ id: string; action_json: string; summary: string }>();
    if (!pending) { await reply('确认码无效或已过期。'); return; }
    const used = await db.prepare('UPDATE telegram_pending_actions SET used_at=? WHERE id=? AND used_at IS NULL').bind(now, pending.id).run();
    if (Number(used.meta?.changes || 0) !== 1) { await reply('该操作已被执行。'); return; }
    const action = JSON.parse(pending.action_json) as BotCommand;
    try { await reply(await executeBotAction(db, env, deps, adminId, action, `bot${pending.id.replace(/[^A-Za-z0-9]/g, '')}${Date.now().toString(36)}`.slice(0, 60).padEnd(8, '0'))); }
    catch (e) { await reply(`执行失败：${e instanceof Error ? e.message : '未知错误'}`); }
    return;
  }
  if (isWriteCommand(cmd)) {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(3))).map((b) => b.toString(36).toUpperCase().padStart(2, '0')).join('').slice(0, 5);
    const exp = new Date(Date.now() + 2 * 60000).toISOString();
    await db.prepare('INSERT OR REPLACE INTO telegram_pending_actions (id,chat_id,admin_id,action_json,summary,expires_at,created_at) VALUES (?,?,?,?,?,?,?)')
      .bind(`${chatId}:${code}`, chatId, adminId, JSON.stringify(cmd), describeBotCommand(cmd), exp, new Date().toISOString()).run();
    await reply(`请确认操作：\n${describeBotCommand(cmd)}\n\n回复「确认 ${code}」执行，回复「取消」放弃（2分钟内有效）。`);
    return;
  }
  if (cmd.kind === 'user_lookup') {
    const u = await db.prepare(`SELECT u.id,u.username,u.status,u.vip_level,u.created_at,p.nickname,p.phone,w.available_balance,w.frozen_balance FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id LEFT JOIN wallet_accounts w ON w.user_id=u.id WHERE lower(u.username)=lower(?) OR u.id=? LIMIT 1`).bind(cmd.identifier, cmd.identifier).first<Record<string, unknown>>();
    await reply(u ? `用户：${u.username}\nID：${u.id}\n昵称：${u.nickname || '-'}\n状态：${u.status}\nVIP：${u.vip_level}\n手机：${u.phone || '-'}\n可用余额：฿${num(u.available_balance).toFixed(2)}\n冻结：฿${num(u.frozen_balance).toFixed(2)}\n注册：${u.created_at}` : `未找到用户：${cmd.identifier}`);
    return;
  }
  if (cmd.kind === 'pending_deposits') {
    const r = await db.prepare("SELECT d.order_no,u.username,d.requested_amount,d.status FROM deposit_orders d JOIN users u ON u.id=d.user_id WHERE d.status IN ('PENDING_PAYMENT','PENDING_MANUAL_REVIEW') ORDER BY d.created_at LIMIT 10").all<Record<string, unknown>>();
    await reply(`待处理充值（最多10条）\n${(r.results || []).map((x) => `${x.order_no} | ${x.username} | ฿${num(x.requested_amount).toFixed(2)} | ${x.status}`).join('\n') || '无'}`);
    return;
  }
  if (cmd.kind === 'pending_withdrawals') {
    const r = await db.prepare("SELECT w.order_no,u.username,w.amount,w.status FROM withdrawal_orders w JOIN users u ON u.id=w.user_id WHERE w.status IN ('PENDING_REVIEW') ORDER BY w.created_at LIMIT 10").all<Record<string, unknown>>();
    await reply(`待处理提现（最多10条）\n${(r.results || []).map((x) => `${x.order_no} | ${x.username} | ฿${num(x.amount).toFixed(2)} | ${x.status}`).join('\n') || '无'}`);
    return;
  }
  if (cmd.kind === 'today_summary') { const s = await dailySummary(db, bangkokDate()); await reply(summaryText(s)); return; }
  if (cmd.kind === 'wheel_stats') {
    const t = bangkokDate();
    const r = await db.prepare("SELECT COUNT(*) AS n,COALESCE(SUM(amount),0) AS paid FROM wheel_spins WHERE day_bkk=?").bind(t).first<{ n: number; paid: number }>();
    await reply(`今日转盘：抽奖 ${num(r?.n)} 次，派出 ฿${num(r?.paid).toFixed(2)}`);
    return;
  }
  await reply('没有听懂这个指令，发送「帮助」查看可用指令。');
}

async function dailySummary(db: DB, day: string) {
  const { startUtc, endUtc } = bangkokDayRange(day);
  const [users, dep, wd, bets, wheel] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS n FROM users WHERE created_at>=? AND created_at<?').bind(startUtc, endUtc).first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS n,COALESCE(SUM(requested_amount),0) AS a FROM deposit_orders WHERE status='APPROVED' AND reviewed_at>=? AND reviewed_at<?").bind(startUtc, endUtc).first<{ n: number; a: number }>(),
    db.prepare("SELECT COUNT(*) AS n,COALESCE(SUM(amount),0) AS a FROM withdrawal_orders WHERE status='PAID' AND reviewed_at>=? AND reviewed_at<?").bind(startUtc, endUtc).first<{ n: number; a: number }>(),
    db.prepare('SELECT COUNT(*) AS n,COALESCE(SUM(bet_amount),0) AS b,COALESCE(SUM(payout_amount),0) AS p,COUNT(DISTINCT user_id) AS u FROM game_records WHERE created_at>=? AND created_at<?').bind(startUtc, endUtc).first<{ n: number; b: number; p: number; u: number }>(),
    db.prepare('SELECT COALESCE(SUM(amount),0) AS a FROM wheel_spins WHERE day_bkk=?').bind(day).first<{ a: number }>()
  ]);
  return { day, newUsers: num(users?.n), depositCount: num(dep?.n), depositAmount: num(dep?.a), withdrawCount: num(wd?.n), withdrawAmount: num(wd?.a), betCount: num(bets?.n), bet: num(bets?.b), payout: num(bets?.p), players: num(bets?.u), wheelPaid: num(wheel?.a) };
}
function summaryText(s: Awaited<ReturnType<typeof dailySummary>>) {
  return `今日数据（泰国时间 ${s.day}）\n新会员：${s.newUsers}\n充值：${s.depositCount} 笔 / ฿${s.depositAmount.toFixed(2)}\n提现：${s.withdrawCount} 笔 / ฿${s.withdrawAmount.toFixed(2)}\n投注：${s.betCount} 注 / ฿${s.bet.toFixed(2)}\n派彩：฿${s.payout.toFixed(2)}\n游戏盈亏(平台)：฿${(s.bet - s.payout).toFixed(2)}\n活跃玩家：${s.players}\n转盘派奖：฿${s.wheelPaid.toFixed(2)}`;
}

async function ensureAdmin(db: DB) {
  const existing = await db.prepare("SELECT id,username,role_code FROM admin_users WHERE status='ACTIVE' ORDER BY is_primary DESC,created_at ASC LIMIT 1").first<{ id: string; username: string; role_code: string }>();
  if (existing) return existing;
  const id = `adm-${crypto.randomUUID()}`;
  await db.prepare("INSERT INTO admin_users (id,username,password_hash,role_code,status,created_at,is_primary) VALUES (?,?,?,?,?,?,1)")
    .bind(id, 'admin', 'ENV_PASSWORD_LOGIN', 'SUPER_ADMIN', 'ACTIVE', new Date().toISOString()).run();
  return { id, username: 'admin', role_code: 'SUPER_ADMIN' };
}

/* ------------------------------------------------------------------ routes */

export function registerV9Routes(app: AppT, deps: V9Deps) {
  const adminOf = (c: { get: (k: never) => unknown }) => c.get('adminSession' as never) as { adminId: string };

  // ---- fixed-password admin login (no Telegram identity involved)
  app.post('/api/admin/auth/login', async (c) => {
    const configured = c.env.ADMIN_PASSWORD;
    if (!configured) return c.json({ error: 'ADMIN_PASSWORD_NOT_CONFIGURED' }, 503);
    const body = await c.req.json<{ password?: string }>().catch(() => ({} as { password?: string }));
    const ip = c.req.header('cf-connecting-ip') || 'unknown';
    const ipHash = await deps.hashPrivateIdentifier(c.env.IP_HASH_SECRET, ip);
    const cutoff = new Date(Date.now() - 15 * 60000).toISOString();
    const attempts = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM admin_auth_attempts WHERE ip_hash=? AND created_at>=?').bind(ipHash, cutoff).first<{ n: number }>();
    if (Number(attempts?.n || 0) >= 10) return c.json({ error: 'ADMIN_AUTH_RATE_LIMITED' }, 429);
    await c.env.DB.prepare('INSERT INTO admin_auth_attempts (id,ip_hash,created_at) VALUES (?,?,?)').bind(`aat-${crypto.randomUUID()}`, ipHash, new Date().toISOString()).run();
    if (typeof body.password !== 'string' || !constantTimeEqual(body.password, configured)) return c.json({ error: 'INVALID_ADMIN_PASSWORD' }, 401);
    await c.env.DB.prepare('DELETE FROM admin_auth_attempts WHERE ip_hash=?').bind(ipHash).run();
    const admin = await ensureAdmin(c.env.DB);
    const session = await issueAdminSession(c.env.DB, admin.id, admin.role_code, 12);
    await deps.recordAuditLog(c.env.DB, admin.id, 'ADMIN_PASSWORD_LOGIN', 'ADMIN_USER', admin.id, null, null);
    return c.json({ ok: true, token: session.token, expiresAt: session.expiresAt, admin: { id: admin.id, username: admin.username, roleCode: admin.role_code } });
  });

  app.get('/api/admin/v9/dashboard', async (c) => {
    const db = c.env.DB;
    const today = bangkokDate();
    const days = Array.from({ length: 7 }, (_, i) => shiftBangkokDate(today, -(6 - i)));
    const series = [];
    for (const d of days) series.push(await dailySummary(db, d));
    const [users, pDep, pWd, wallet, risk, rescue] = await Promise.all([
      db.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>(),
      db.prepare("SELECT COUNT(*) AS n FROM deposit_orders WHERE status='PENDING_MANUAL_REVIEW'").first<{ n: number }>(),
      db.prepare("SELECT COUNT(*) AS n FROM withdrawal_orders WHERE status='PENDING_REVIEW'").first<{ n: number }>(),
      db.prepare('SELECT COALESCE(SUM(available_balance),0) AS a,COALESCE(SUM(frozen_balance),0) AS f FROM wallet_accounts').first<{ a: number; f: number }>(),
      db.prepare("SELECT COUNT(*) AS n FROM risk_events WHERE status='OPEN'").first<{ n: number }>().catch(() => ({ n: 0 })),
      db.prepare("SELECT COUNT(*) AS n,COALESCE(SUM(reward_amount),0) AS a FROM reward_records WHERE reward_type='LOSS_RETURN' AND status='UNCLAIMED'").first<{ n: number; a: number }>()
    ]);
    return c.json({ today: series[series.length - 1], series, totals: { users: num(users?.n), pendingDeposits: num(pDep?.n), pendingWithdrawals: num(pWd?.n), walletAvailable: money(wallet?.a), walletFrozen: money(wallet?.f), openRisk: num((risk as { n?: number })?.n), rescueUnclaimedCount: num(rescue?.n), rescueUnclaimedAmount: money(rescue?.a) } });
  });

  app.get('/api/admin/v9/users', async (c) => {
    const q = (c.req.query('q') || '').trim().slice(0, 60);
    const status = c.req.query('status') || '';
    const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 30)));
    const offset = Math.max(0, Number(c.req.query('offset') || 0));
    const like = `%${q.replace(/[%_]/g, '')}%`;
    const where = [q ? '(u.username LIKE ? OR p.nickname LIKE ? OR p.phone LIKE ? OR u.id=?)' : '1=1', status === 'ACTIVE' || status === 'SUSPENDED' ? 'u.status=?' : '1=1'].join(' AND ');
    const binds: unknown[] = [];
    if (q) binds.push(like, like, like, q);
    if (status === 'ACTIVE' || status === 'SUSPENDED') binds.push(status);
    const rows = await c.env.DB.prepare(`SELECT u.id,u.username,u.status,u.vip_level,u.vip_manual,u.created_at,p.nickname,p.bound_name,p.phone,w.available_balance,w.frozen_balance
      FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id LEFT JOIN wallet_accounts w ON w.user_id=u.id WHERE ${where} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`).bind(...binds, limit, offset).all();
    const total = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE ${where}`).bind(...binds).first<{ n: number }>();
    return c.json({ users: rows.results || [], total: num(total?.n) });
  });

  app.get('/api/admin/v9/users/:userId', async (c) => {
    const db = c.env.DB; const id = c.req.param('userId');
    const user = await db.prepare(`SELECT u.id,u.username,u.status,u.vip_level,u.vip_manual,u.created_at,p.nickname,p.bound_name,p.phone,w.available_balance,w.frozen_balance FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id LEFT JOIN wallet_accounts w ON w.user_id=u.id WHERE u.id=?`).bind(id).first();
    if (!user) return c.json({ error: 'USER_NOT_FOUND' }, 404);
    const [ledger, deposits, withdrawals, bets, banks, totals, wheel] = await Promise.all([
      db.prepare('SELECT entry_type,amount,balance_after,remark,created_at FROM wallet_ledger WHERE user_id=? ORDER BY created_at DESC LIMIT 30').bind(id).all(),
      db.prepare('SELECT order_no,requested_amount,status,created_at FROM deposit_orders WHERE user_id=? ORDER BY created_at DESC LIMIT 15').bind(id).all(),
      db.prepare('SELECT order_no,amount,status,created_at FROM withdrawal_orders WHERE user_id=? ORDER BY created_at DESC LIMIT 15').bind(id).all(),
      db.prepare('SELECT bet_amount,payout_amount,net_result,created_at FROM game_records WHERE user_id=? ORDER BY created_at DESC LIMIT 20').bind(id).all(),
      db.prepare('SELECT bank_or_wallet_name,account_number,account_holder_name,is_default FROM user_payment_accounts WHERE user_id=? AND deleted_at IS NULL').bind(id).all(),
      db.prepare(`SELECT (SELECT COALESCE(SUM(bet_amount),0) FROM game_records WHERE user_id=?) AS turnover,(SELECT COALESCE(SUM(payout_amount),0) FROM game_records WHERE user_id=?) AS payout,
        (SELECT COALESCE(SUM(requested_amount),0) FROM deposit_orders WHERE user_id=? AND status='APPROVED') AS deposits,(SELECT COALESCE(SUM(amount),0) FROM withdrawal_orders WHERE user_id=? AND status='PAID') AS withdrawals`).bind(id, id, id, id).first(),
      db.prepare('SELECT day_bkk,prize_key,amount,status FROM wheel_spins WHERE user_id=? ORDER BY created_at DESC LIMIT 10').bind(id).all()
    ]);
    return c.json({ user, ledger: ledger.results || [], deposits: deposits.results || [], withdrawals: withdrawals.results || [], bets: bets.results || [], banks: banks.results || [], totals, wheel: wheel.results || [] });
  });

  app.post('/api/admin/v9/users/:userId/adjust-balance', async (c) => {
    const admin = adminOf(c); const id = c.req.param('userId');
    const b = await c.req.json<{ direction?: string; amount?: number; reason?: string; requestId?: string }>();
    if (b.direction !== 'CREDIT' && b.direction !== 'DEBIT') return c.json({ error: 'INVALID_DIRECTION' }, 400);
    const user = await c.env.DB.prepare('SELECT id FROM users WHERE id=?').bind(id).first(); if (!user) return c.json({ error: 'USER_NOT_FOUND' }, 404);
    try {
      const r = await adminAdjustBalance(c.env.DB, deps, admin.adminId, id, b.direction, Number(b.amount), String(b.reason || ''), String(b.requestId || ''));
      return c.json({ ok: true, balanceAfter: r.balanceAfter, idempotentReplay: r.idempotentReplay });
    } catch (e) { const m = e instanceof Error ? e.message : 'ERROR'; return c.json({ error: m }, m === 'INSUFFICIENT_BALANCE' ? 409 : 400); }
  });

  app.post('/api/admin/v9/users/:userId/reset-password', async (c) => {
    const admin = adminOf(c); const id = c.req.param('userId');
    const b = await c.req.json<{ newPassword?: string }>().catch(() => ({} as { newPassword?: string }));
    const user = await c.env.DB.prepare('SELECT id FROM users WHERE id=?').bind(id).first(); if (!user) return c.json({ error: 'USER_NOT_FOUND' }, 404);
    const raw = b.newPassword?.trim() || Array.from(crypto.getRandomValues(new Uint8Array(6))).map((x) => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('') + String(10 + secureRandomInt(90));
    if (raw.length < 8 || raw.length > 64) return c.json({ error: 'PASSWORD_LENGTH_8_TO_64' }, 400);
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE users SET password_hash=?,updated_at=? WHERE id=?').bind(await hashSecretForStorage(raw), new Date().toISOString(), id),
      c.env.DB.prepare('DELETE FROM user_sessions WHERE user_id=?').bind(id)
    ]);
    await deps.recordAuditLog(c.env.DB, admin.adminId, 'RESET_USER_PASSWORD', 'USER', id, null, null);
    return c.json({ ok: true, password: raw });
  });

  app.post('/api/admin/v9/users/:userId/kick', async (c) => {
    const admin = adminOf(c); const id = c.req.param('userId');
    await c.env.DB.prepare('DELETE FROM user_sessions WHERE user_id=?').bind(id).run();
    await deps.recordAuditLog(c.env.DB, admin.adminId, 'KICK_USER', 'USER', id, null, null);
    return c.json({ ok: true });
  });

  app.post('/api/admin/v9/users/:userId/vip', async (c) => {
    const admin = adminOf(c); const id = c.req.param('userId');
    const b = await c.req.json<{ level?: number | null }>();
    const existing = await c.env.DB.prepare('SELECT vip_level,vip_manual FROM users WHERE id=?').bind(id).first<{ vip_level: number; vip_manual: number }>();
    if (!existing) return c.json({ error: 'USER_NOT_FOUND' }, 404);
    if (b.level === null || b.level === undefined) {
      await c.env.DB.prepare('UPDATE users SET vip_manual=0,updated_at=? WHERE id=?').bind(new Date().toISOString(), id).run();
      const synced = await syncVipLevel(c.env.DB, id);
      await deps.recordAuditLog(c.env.DB, admin.adminId, 'VIP_AUTO', 'USER', id, String(existing.vip_level), String(synced.level));
      return c.json({ ok: true, level: synced.level, auto: true });
    }
    const level = Number(b.level);
    if (!Number.isInteger(level) || level < 0 || level > 5) return c.json({ error: 'INVALID_VIP_LEVEL' }, 400);
    await c.env.DB.prepare('UPDATE users SET vip_level=?,vip_manual=1,updated_at=? WHERE id=?').bind(level, new Date().toISOString(), id).run();
    await deps.recordAuditLog(c.env.DB, admin.adminId, 'VIP_MANUAL', 'USER', id, String(existing.vip_level), String(level));
    return c.json({ ok: true, level, auto: false });
  });

  app.get('/api/admin/v9/finance', async (c) => {
    const days = Math.min(60, Math.max(1, Number(c.req.query('days') || 14)));
    const today = bangkokDate(); const out = [];
    for (let i = days - 1; i >= 0; i--) out.push(await dailySummary(c.env.DB, shiftBangkokDate(today, -i)));
    return c.json({ days: out });
  });

  // ---- VIP
  app.get('/api/admin/v9/vip', async (c) => {
    const levels = await c.env.DB.prepare('SELECT * FROM vip_levels ORDER BY level').all();
    const dist = await c.env.DB.prepare('SELECT vip_level,COUNT(*) AS n FROM users GROUP BY vip_level ORDER BY vip_level').all();
    const enabled = await getSetting(c.env.DB, 'vip_weekly_enabled', '1');
    return c.json({ levels: levels.results || [], distribution: dist.results || [], weeklyEnabled: enabled !== '0' });
  });
  app.put('/api/admin/v9/vip', async (c) => {
    const admin = adminOf(c);
    const b = await c.req.json<{ levels?: Array<{ level: number; title: string; requiredTurnover: number; weeklyBonus: number; dailySpins: number }>; weeklyEnabled?: boolean }>();
    if (b.levels) {
      if (b.levels.length !== 6) return c.json({ error: 'SIX_VIP_LEVELS_REQUIRED' }, 400);
      const sorted = [...b.levels].sort((x, y) => x.level - y.level);
      for (let i = 0; i < 6; i++) {
        const l = sorted[i];
        if (l.level !== i || !l.title?.trim() || l.title.length > 30 || !(num(l.requiredTurnover, -1) >= 0) || !(num(l.weeklyBonus, -1) >= 0) || !Number.isInteger(Number(l.dailySpins)) || l.dailySpins < 0 || l.dailySpins > 50) return c.json({ error: 'INVALID_VIP_LEVEL_CONFIG', level: i }, 400);
        if (i > 0 && num(l.requiredTurnover) <= num(sorted[i - 1].requiredTurnover)) return c.json({ error: 'TURNOVER_MUST_ASCEND', level: i }, 400);
        if (i > 0 && num(l.weeklyBonus) > 100000) return c.json({ error: 'WEEKLY_BONUS_TOO_LARGE' }, 400);
      }
      if (num(sorted[0].requiredTurnover) !== 0) return c.json({ error: 'VIP0_MUST_REQUIRE_ZERO' }, 400);
      const now = new Date().toISOString();
      await c.env.DB.batch(sorted.map((l) => c.env.DB.prepare('UPDATE vip_levels SET title=?,required_turnover=?,weekly_bonus=?,daily_spins=?,updated_at=? WHERE level=?').bind(l.title.trim(), money(l.requiredTurnover), money(l.weeklyBonus), Number(l.dailySpins), now, l.level)));
      await deps.recordAuditLog(c.env.DB, admin.adminId, 'UPDATE_VIP_LEVELS', 'VIP', 'all', null, JSON.stringify(sorted));
    }
    if (typeof b.weeklyEnabled === 'boolean') { await setSetting(c.env.DB, 'vip_weekly_enabled', b.weeklyEnabled ? '1' : '0', admin.adminId); await deps.recordAuditLog(c.env.DB, admin.adminId, 'TOGGLE_VIP_WEEKLY', 'VIP', 'weekly', null, String(b.weeklyEnabled)); }
    return c.json({ ok: true });
  });

  // ---- Rescue loss (救援亏损)
  app.get('/api/admin/v9/rescue', async (c) => {
    const tiers = await c.env.DB.prepare('SELECT id,min_loss,max_loss,rate_percent,sort_order,is_enabled FROM loss_return_tiers ORDER BY sort_order').all();
    const enabled = await getSetting(c.env.DB, 'loss_return_enabled', '1');
    const cycles = await c.env.DB.prepare('SELECT cycle_date,status,processed_count,started_at,finished_at FROM loss_return_cycles ORDER BY cycle_date DESC LIMIT 14').all();
    const stats = await c.env.DB.prepare("SELECT cycle_date,COUNT(*) AS n,COALESCE(SUM(reward_amount),0) AS total,SUM(CASE WHEN status='CLAIMED' THEN 1 ELSE 0 END) AS claimed FROM reward_records WHERE reward_type='LOSS_RETURN' GROUP BY cycle_date ORDER BY cycle_date DESC LIMIT 14").all();
    return c.json({ tiers: tiers.results || [], enabled: enabled !== '0', cycles: cycles.results || [], stats: stats.results || [], dispatchTime: '00:00 (UTC+7)' });
  });
  app.put('/api/admin/v9/rescue/tiers', async (c) => {
    const admin = adminOf(c);
    const b = await c.req.json<{ tiers?: Array<{ minLoss: number; maxLoss: number | null; ratePercent: number }> }>();
    const tiers: RescueTier[] = (b.tiers || []).map((t) => ({ min_loss: money(t.minLoss), max_loss: t.maxLoss === null || t.maxLoss === undefined || String(t.maxLoss) === '' ? null : money(t.maxLoss), rate_percent: Number(num(t.ratePercent).toFixed(2)) }));
    const err = validateRescueTiers(tiers);
    if (err) return c.json({ error: err }, 400);
    const before = await c.env.DB.prepare('SELECT min_loss,max_loss,rate_percent FROM loss_return_tiers ORDER BY sort_order').all();
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM loss_return_tiers'),
      ...tiers.map((t, i) => c.env.DB.prepare('INSERT INTO loss_return_tiers (id,min_loss,max_loss,rate_percent,sort_order,is_enabled) VALUES (?,?,?,?,?,1)').bind(`rescue-tier-${i + 1}`, t.min_loss, t.max_loss, t.rate_percent, i + 1))
    ]);
    await deps.recordAuditLog(c.env.DB, admin.adminId, 'UPDATE_RESCUE_TIERS', 'RESCUE', 'tiers', JSON.stringify(before.results), JSON.stringify(tiers));
    return c.json({ ok: true });
  });

  // ---- Dual check-in reward configuration (amounts default to zero until explicitly configured)
  app.get('/api/admin/v9/checkin', async (c) => {
    const rows = await c.env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ('checkin_normal_reward','checkin_gold_reward','checkin_vip_monthly_enabled')").all<{setting_key:string;setting_value:string}>();
    const values = Object.fromEntries((rows.results||[]).map(x=>[x.setting_key,x.setting_value]));
    const stats = await c.env.DB.prepare("SELECT checkin_type,COUNT(*) AS count,COALESCE(SUM(reward_amount),0) AS amount FROM checkin_records WHERE day_bkk=? GROUP BY checkin_type").bind(bangkokDate()).all();
    return c.json({settings:{normalReward:Number(values.checkin_normal_reward||0),goldReward:Number(values.checkin_gold_reward||0),vipMonthlyEnabled:values.checkin_vip_monthly_enabled==='1'},today:stats.results||[]});
  });
  app.put('/api/admin/v9/checkin', async (c) => {
    const admin = adminOf(c); const body = await c.req.json<{normalReward?:number;goldReward?:number;vipMonthlyEnabled?:boolean}>();
    for (const [key,value] of [['normalReward',body.normalReward],['goldReward',body.goldReward]] as const) {
      if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > 100000 || Math.round(value*100)!==value*100)) return c.json({error:'INVALID_CHECKIN_REWARD',field:key},400);
    }
    const now = new Date().toISOString(); const stmts=[] as D1PreparedStatement[];
    if(body.normalReward!==undefined) stmts.push(c.env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value,updated_at,updated_by) VALUES('checkin_normal_reward',?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at,updated_by=excluded.updated_by").bind(String(body.normalReward),now,admin.adminId));
    if(body.goldReward!==undefined) stmts.push(c.env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value,updated_at,updated_by) VALUES('checkin_gold_reward',?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at,updated_by=excluded.updated_by").bind(String(body.goldReward),now,admin.adminId));
    if(body.vipMonthlyEnabled!==undefined) stmts.push(c.env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value,updated_at,updated_by) VALUES('checkin_vip_monthly_enabled',?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at,updated_by=excluded.updated_by").bind(body.vipMonthlyEnabled?'1':'0',now,admin.adminId));
    if(stmts.length) await c.env.DB.batch(stmts);
    await deps.recordAuditLog(c.env.DB,admin.adminId,'UPDATE_CHECKIN_SETTINGS','CHECKIN','settings',null,JSON.stringify(body));
    return c.json({ok:true});
  });

  // ---- Wheel admin
  app.get('/api/admin/v9/wheel', async (c) => {
    const db = c.env.DB;
    const [prizes, weights, settings, today, week, recent] = await Promise.all([
      db.prepare('SELECT * FROM wheel_prizes ORDER BY sort_order').all(),
      db.prepare('SELECT vip_level,prize_key,weight FROM wheel_weights ORDER BY vip_level').all(),
      Promise.all(['wheel_enabled', 'wheel_deposit_unit', 'wheel_turnover_unit', 'wheel_channel_cap'].map((k) => getSetting(db, k, ''))),
      db.prepare('SELECT COUNT(*) AS n,COALESCE(SUM(amount),0) AS paid FROM wheel_spins WHERE day_bkk=?').bind(bangkokDate()).first<{ n: number; paid: number }>(),
      db.prepare('SELECT day_bkk,COUNT(*) AS n,COALESCE(SUM(amount),0) AS paid FROM wheel_spins WHERE day_bkk>=? GROUP BY day_bkk ORDER BY day_bkk DESC').bind(shiftBangkokDate(bangkokDate(), -6)).all(),
      db.prepare('SELECT s.id,s.day_bkk,s.vip_level,s.prize_key,s.amount,s.status,s.created_at,u.username FROM wheel_spins s JOIN users u ON u.id=s.user_id ORDER BY s.created_at DESC LIMIT 30').all()
    ]);
    return c.json({ prizes: prizes.results || [], weights: weights.results || [], settings: { enabled: settings[0] !== '0', depositUnit: num(settings[1], 400), turnoverUnit: num(settings[2], 3000), channelCap: num(settings[3], 20) }, today, week: week.results || [], recent: recent.results || [] });
  });
  app.put('/api/admin/v9/wheel/weights/:level', async (c) => {
    const admin = adminOf(c); const level = Number(c.req.param('level'));
    if (!Number.isInteger(level) || level < 0 || level > 5) return c.json({ error: 'INVALID_VIP_LEVEL' }, 400);
    const b = await c.req.json<{ weights?: Record<string, number> }>();
    const keys = ['P8', 'P18', 'P38', 'P88', 'P188', 'P588', 'NONE'];
    const w = keys.map((k) => ({ k, v: Math.round(num(b.weights?.[k], -1)) }));
    if (w.some((x) => x.v < 0 || x.v > 1_000_000) || w.reduce((s, x) => s + x.v, 0) <= 0) return c.json({ error: 'INVALID_WEIGHTS' }, 400);
    await c.env.DB.batch(w.map((x) => c.env.DB.prepare('INSERT INTO wheel_weights (vip_level,prize_key,weight) VALUES (?,?,?) ON CONFLICT(vip_level,prize_key) DO UPDATE SET weight=excluded.weight').bind(level, x.k, x.v)));
    await deps.recordAuditLog(c.env.DB, admin.adminId, 'UPDATE_WHEEL_WEIGHTS', 'WHEEL', `vip${level}`, null, JSON.stringify(b.weights));
    return c.json({ ok: true });
  });
  app.put('/api/admin/v9/wheel/settings', async (c) => {
    const admin = adminOf(c);
    const b = await c.req.json<{ enabled?: boolean; depositUnit?: number; turnoverUnit?: number; channelCap?: number }>();
    if (b.depositUnit !== undefined && !(num(b.depositUnit) >= 1)) return c.json({ error: 'INVALID_DEPOSIT_UNIT' }, 400);
    if (b.turnoverUnit !== undefined && !(num(b.turnoverUnit) >= 1)) return c.json({ error: 'INVALID_TURNOVER_UNIT' }, 400);
    if (b.channelCap !== undefined && !(Number.isInteger(Number(b.channelCap)) && Number(b.channelCap) >= 1 && Number(b.channelCap) <= 200)) return c.json({ error: 'INVALID_CHANNEL_CAP' }, 400);
    if (typeof b.enabled === 'boolean') await setSetting(c.env.DB, 'wheel_enabled', b.enabled ? '1' : '0', admin.adminId);
    if (b.depositUnit !== undefined) await setSetting(c.env.DB, 'wheel_deposit_unit', String(num(b.depositUnit)), admin.adminId);
    if (b.turnoverUnit !== undefined) await setSetting(c.env.DB, 'wheel_turnover_unit', String(num(b.turnoverUnit)), admin.adminId);
    if (b.channelCap !== undefined) await setSetting(c.env.DB, 'wheel_channel_cap', String(Number(b.channelCap)), admin.adminId);
    await deps.recordAuditLog(c.env.DB, admin.adminId, 'UPDATE_WHEEL_SETTINGS', 'WHEEL', 'settings', null, JSON.stringify(b));
    return c.json({ ok: true });
  });

  app.get('/api/admin/v9/bot', async (c) => {
    const sessions = await c.env.DB.prepare('SELECT chat_id,expires_at,created_at FROM telegram_admin_sessions WHERE expires_at>? ORDER BY created_at DESC').bind(new Date().toISOString()).all();
    return c.json({ tokenConfigured: Boolean(c.env.ADMIN_BOT_TOKEN), webhookSecretConfigured: Boolean(c.env.ADMIN_BOT_WEBHOOK_SECRET), frontendBotConfigured: Boolean(c.env.FRONTEND_BOT_TOKEN && c.env.FRONTEND_BOT_USERNAME), frontendBotWebhookSecretConfigured: Boolean(c.env.FRONTEND_BOT_WEBHOOK_SECRET), passwordConfigured: Boolean(c.env.ADMIN_PASSWORD), realPayments: c.env.ENABLE_REAL_PAYMENTS === 'true', sessions: sessions.results || [] });
  });
  app.post('/api/admin/v9/bot/revoke', async (c) => {
    const admin = adminOf(c);
    await c.env.DB.prepare('DELETE FROM telegram_admin_sessions').run();
    await deps.recordAuditLog(c.env.DB, admin.adminId, 'BOT_REVOKE_ALL', 'TELEGRAM', 'all', null, null);
    return c.json({ ok: true });
  });

  // ================================================================ player
  app.get('/api/user/vip', async (c) => {
    const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
    if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
    const vip = await syncVipLevel(c.env.DB, session.userId);
    const levels = await c.env.DB.prepare('SELECT level,title,required_turnover,weekly_bonus,daily_spins FROM vip_levels ORDER BY level').all<{ level: number; title: string; required_turnover: number; weekly_bonus: number; daily_spins: number }>();
    const week = bangkokWeekKey();
    const claimed = await c.env.DB.prepare('SELECT amount,claimed_at FROM vip_weekly_claims WHERE user_id=? AND week_key=?').bind(session.userId, week).first<{ amount: number; claimed_at: string }>();
    const history = await c.env.DB.prepare('SELECT week_key,vip_level,amount,claimed_at FROM vip_weekly_claims WHERE user_id=? ORDER BY claimed_at DESC LIMIT 12').bind(session.userId).all();
    const enabled = await getSetting(c.env.DB, 'vip_weekly_enabled', '1');
    const list = levels.results || [];
    const current = list.find((l) => l.level === vip.level);
    const next = list.find((l) => l.level === vip.level + 1) || null;
    return c.json({ level: vip.level, turnover: vip.turnover, levels: list, current, next, weekKey: week, weeklyEnabled: enabled !== '0', weeklyClaimed: Boolean(claimed), weeklyAmount: Number(current?.weekly_bonus || 0), history: history.results || [] });
  });
  app.post('/api/user/vip/weekly/claim', async (c) => {
    const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
    if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
    if ((await getSetting(c.env.DB, 'vip_weekly_enabled', '1')) === '0') return c.json({ error: 'VIP_WEEKLY_DISABLED' }, 409);
    const vip = await syncVipLevel(c.env.DB, session.userId);
    const row = await c.env.DB.prepare('SELECT weekly_bonus FROM vip_levels WHERE level=?').bind(vip.level).first<{ weekly_bonus: number }>();
    const amount = money(row?.weekly_bonus);
    if (vip.level < 1 || amount <= 0) return c.json({ error: 'VIP_LEVEL_TOO_LOW' }, 409);
    const week = bangkokWeekKey();
    const key = `vip-weekly:${session.userId}:${week}`;
    const done = await c.env.DB.prepare('SELECT 1 AS x FROM vip_weekly_claims WHERE user_id=? AND week_key=?').bind(session.userId, week).first();
    if (done) return c.json({ error: 'VIP_WEEKLY_ALREADY_CLAIMED' }, 409);
    const ledger = await applyLedgerEntry({
      db: c.env.DB, userId: session.userId, idempotencyKey: key, entryType: 'REWARD_CLAIM', amount, referenceType: 'VIP_WEEKLY', referenceId: `${session.userId}:${week}`, remark: `VIP${vip.level} weekly red packet ${week}`,
      afterStatements: [c.env.DB.prepare('INSERT OR IGNORE INTO vip_weekly_claims (user_id,week_key,vip_level,amount,ledger_key,claimed_at) VALUES (?,?,?,?,?,?)').bind(session.userId, week, vip.level, amount, key, new Date().toISOString())]
    });
    return c.json({ ok: true, amount, level: vip.level, weekKey: week, balanceAfter: ledger.balanceAfter });
  });

  app.get('/api/user/wheel', async (c) => {
    const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
    if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
    await settlePendingSpins(c.env.DB, session.userId);
    const ctx = await wheelContext(c.env.DB, session.userId);
    const prizes = await c.env.DB.prepare('SELECT prize_key,label,amount FROM wheel_prizes ORDER BY sort_order').all();
    const history = await c.env.DB.prepare('SELECT id,day_bkk,prize_key,amount,status,created_at FROM wheel_spins WHERE user_id=? ORDER BY created_at DESC LIMIT 20').bind(session.userId).all();
    return c.json({ ...ctx, prizes: prizes.results || [], history: history.results || [] });
  });
  app.post('/api/user/wheel/claim', async (c) => {
    const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
    if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
    const b = await c.req.json<{ channel?: string }>().catch(() => ({} as { channel?: string }));
    if (b.channel !== 'VIP' && b.channel !== 'DEPOSIT' && b.channel !== 'TURNOVER') return c.json({ error: 'INVALID_CHANNEL' }, 400);
    const ctx = await wheelContext(c.env.DB, session.userId);
    if (!ctx.enabled) return c.json({ error: 'WHEEL_DISABLED' }, 409);
    const ch = ctx.channels.find((x) => x.channel === b.channel)!;
    if (ch.claimed) return c.json({ error: 'WHEEL_CHANNEL_ALREADY_CLAIMED' }, 409);
    if (ch.spins <= 0) return c.json({ error: 'NO_SPINS_AVAILABLE' }, 409);
    const grantId = `wg-${crypto.randomUUID()}`; const now = new Date().toISOString();
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT OR IGNORE INTO wheel_grants (id,user_id,day_bkk,channel,spins,basis_amount,created_at) VALUES (?,?,?,?,?,?,?)').bind(grantId, session.userId, ctx.today, ch.channel, ch.spins, ch.basis, now),
      c.env.DB.prepare(`INSERT INTO wheel_balances (user_id,day_bkk,spins_granted,spins_used) SELECT ?,?,?,0 WHERE EXISTS (SELECT 1 FROM wheel_grants WHERE id=?)
        ON CONFLICT(user_id,day_bkk) DO UPDATE SET spins_granted=spins_granted+excluded.spins_granted`).bind(session.userId, ctx.today, ch.spins, grantId)
    ]);
    const granted = await c.env.DB.prepare('SELECT 1 AS x FROM wheel_grants WHERE id=?').bind(grantId).first();
    if (!granted) return c.json({ error: 'WHEEL_CHANNEL_ALREADY_CLAIMED' }, 409);
    return c.json({ ok: true, channel: ch.channel, spins: ch.spins });
  });
  app.post('/api/user/wheel/spin', async (c) => {
    const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
    if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
    const db = c.env.DB;
    if ((await getSetting(db, 'wheel_enabled', '1')) === '0') return c.json({ error: 'WHEEL_DISABLED' }, 409);
    await settlePendingSpins(db, session.userId);
    const today = bangkokDate();
    const take = await db.prepare('UPDATE wheel_balances SET spins_used=spins_used+1 WHERE user_id=? AND day_bkk=? AND spins_used<spins_granted').bind(session.userId, today).run();
    if (Number(take.meta?.changes || 0) !== 1) return c.json({ error: 'NO_SPINS_LEFT' }, 409);
    const spinId = `ws-${crypto.randomUUID()}`;
    try {
      const vip = await syncVipLevel(db, session.userId);
      const weights = await db.prepare('SELECT prize_key,weight FROM wheel_weights WHERE vip_level=?').bind(vip.level).all<{ prize_key: string; weight: number }>();
      const list = (weights.results || []).filter((w) => Number(w.weight) > 0);
      const total = list.reduce((s, w) => s + Number(w.weight), 0);
      const key = pickWheelPrize(list, secureRandomInt(total));
      const prize = await db.prepare('SELECT label,amount FROM wheel_prizes WHERE prize_key=?').bind(key).first<{ label: string; amount: number }>();
      const amount = key === 'NONE' ? 0 : money(prize?.amount);
      await db.prepare('INSERT INTO wheel_spins (id,user_id,day_bkk,vip_level,prize_key,amount,status,created_at,paid_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(spinId, session.userId, today, vip.level, key, amount, amount > 0 ? 'PENDING' : 'PAID', new Date().toISOString(), amount > 0 ? null : new Date().toISOString()).run();
      let balanceAfter: number | null = null;
      if (amount > 0) { const r = await payWheelSpin(db, session.userId, spinId, amount); balanceAfter = r.balanceAfter; }
      const left = await db.prepare('SELECT spins_granted-spins_used AS left FROM wheel_balances WHERE user_id=? AND day_bkk=?').bind(session.userId, today).first<{ left: number }>();
      return c.json({ ok: true, spinId, prizeKey: key, amount, balanceAfter, spinsLeft: num(left?.left) });
    } catch (e) {
      const stored = await db.prepare('SELECT 1 AS x FROM wheel_spins WHERE id=?').bind(spinId).first();
      if (!stored) await db.prepare('UPDATE wheel_balances SET spins_used=spins_used-1 WHERE user_id=? AND day_bkk=? AND spins_used>0').bind(session.userId, today).run();
      throw e;
    }
  });

  app.get('/api/user/rescue', async (c) => {
    const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
    if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
    const db = c.env.DB;
    const [tiers, enabled, records] = await Promise.all([
      db.prepare('SELECT min_loss,max_loss,rate_percent,sort_order FROM loss_return_tiers WHERE is_enabled=1 ORDER BY sort_order').all<RescueTier & { sort_order: number }>(),
      getSetting(db, 'loss_return_enabled', '1'),
      db.prepare("SELECT id,cycle_date,base_amount,reward_amount,status,created_at,claimed_at,popup_seen_at,description FROM reward_records WHERE user_id=? AND reward_type='LOSS_RETURN' ORDER BY created_at DESC LIMIT 20").bind(session.userId).all<{ id: string; status: string; popup_seen_at: string | null }>()
    ]);
    const today = bangkokDate(); const r = bangkokDayRange(today);
    const agg = await db.prepare('SELECT COALESCE(SUM(bet_amount),0) AS b,COALESCE(SUM(payout_amount),0) AS p FROM game_records WHERE user_id=? AND created_at>=? AND created_at<?').bind(session.userId, r.startUtc, r.endUtc).first<{ b: number; p: number }>();
    const todayLoss = Math.max(0, money(num(agg?.b) - num(agg?.p)));
    const list = records.results || [];
    return c.json({ enabled: enabled !== '0', tiers: tiers.results || [], todayLoss, records: list, unclaimed: list.filter((x) => x.status === 'UNCLAIMED'), popup: list.find((x) => x.status === 'UNCLAIMED' && !x.popup_seen_at) || null, dispatchTime: '00:00' });
  });
  app.post('/api/user/rescue/:rewardId/seen', async (c) => {
    const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
    if (!session) return c.json({ error: 'UNAUTHORIZED_USER' }, 401);
    await c.env.DB.prepare("UPDATE reward_records SET popup_seen_at=? WHERE id=? AND user_id=? AND reward_type='LOSS_RETURN' AND popup_seen_at IS NULL").bind(new Date().toISOString(), c.req.param('rewardId'), session.userId).run();
    return c.json({ ok: true });
  });
}
