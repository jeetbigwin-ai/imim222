/** Pure, dependency-free V9 business logic (unit-tested without a database). */

export const WHEEL_PRIZE_KEYS = ['P8', 'P18', 'P38', 'P88', 'P188', 'P588', 'NONE'] as const;
export type WheelPrizeKey = (typeof WHEEL_PRIZE_KEYS)[number];

/** Bangkok (UTC+7) calendar date for a timestamp. */
export function bangkokDate(date = new Date()): string {
  const shifted = new Date(date.getTime() + 7 * 3600 * 1000);
  return shifted.toISOString().slice(0, 10);
}

export function shiftBangkokDate(day: string, days: number): string {
  const base = new Date(`${day}T00:00:00+07:00`);
  return bangkokDate(new Date(base.getTime() + days * 86400000));
}

/** UTC window [start,end) covering one Bangkok calendar day. */
export function bangkokDayRange(day: string): { startUtc: string; endUtc: string } {
  const start = new Date(`${day}T00:00:00+07:00`);
  return { startUtc: start.toISOString(), endUtc: new Date(start.getTime() + 86400000).toISOString() };
}

/** Monday-based Bangkok week key, e.g. 2026-W50 (ISO-8601 week). */
export function bangkokWeekKey(date = new Date()): string {
  const local = new Date(date.getTime() + 7 * 3600 * 1000);
  const d = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Spins earned from an amount: one spin per full `unit`, capped. */
export function spinsFromAmount(amount: number, unit: number, cap: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(unit) || unit <= 0 || amount < unit) return 0;
  return Math.max(0, Math.min(Math.floor(cap), Math.floor(amount / unit)));
}

export interface WheelWeight { prize_key: string; weight: number }

/** Deterministic weighted pick: `roll` is an integer in [0,total). */
export function pickWheelPrize(weights: WheelWeight[], roll: number): string {
  const total = weights.reduce((sum, w) => sum + Math.max(0, w.weight), 0);
  if (total <= 0) throw new Error('WHEEL_WEIGHTS_NOT_CONFIGURED');
  if (!Number.isInteger(roll) || roll < 0 || roll >= total) throw new Error('INVALID_WHEEL_ROLL');
  let cursor = 0;
  for (const w of weights) {
    cursor += Math.max(0, w.weight);
    if (roll < cursor) return w.prize_key;
  }
  throw new Error('WHEEL_ROLL_OUT_OF_RANGE');
}

/** Unbiased integer in [0,max) from crypto randomness (rejection sampling). */
export function secureRandomInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0 || max > 0xffffffff) throw new Error('INVALID_RANDOM_RANGE');
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % max;
  }
}

export interface VipLevelRow { level: number; required_turnover: number }
/** Highest level whose cumulative-turnover threshold is satisfied. */
export function levelForTurnover(levels: VipLevelRow[], turnover: number): number {
  let result = 0;
  for (const row of [...levels].sort((a, b) => a.level - b.level)) {
    if (turnover >= Number(row.required_turnover)) result = row.level;
  }
  return result;
}

export interface RescueTier { min_loss: number; max_loss: number | null; rate_percent: number }
export function rescueReward(netLoss: number, tiers: RescueTier[]): { rate: number; amount: number } {
  if (!Number.isFinite(netLoss) || netLoss <= 0) return { rate: 0, amount: 0 };
  const loss = Number(netLoss.toFixed(2));
  const tier = tiers.find((t) => loss >= Number(t.min_loss) && (t.max_loss === null || loss <= Number(t.max_loss)));
  const rate = Number(tier?.rate_percent || 0);
  return { rate, amount: rate > 0 ? Number((loss * rate / 100).toFixed(2)) : 0 };
}

/** Validates a stepped tier set: ordered, no overlaps, last tier open-ended. */
export function validateRescueTiers(tiers: RescueTier[]): string | null {
  if (tiers.length !== 5) return 'RESCUE_TIERS_MUST_BE_FIVE';
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    if (!Number.isFinite(t.min_loss) || t.min_loss < 0) return 'INVALID_MIN_LOSS';
    if (!Number.isFinite(t.rate_percent) || t.rate_percent < 0 || t.rate_percent > 100) return 'INVALID_RATE';
    if (i < tiers.length - 1) {
      if (t.max_loss === null || !Number.isFinite(t.max_loss) || t.max_loss < t.min_loss) return 'INVALID_MAX_LOSS';
      if (tiers[i + 1].min_loss <= t.max_loss) return 'TIER_OVERLAP';
      if (i > 0 && t.min_loss <= tiers[i - 1].min_loss) return 'TIERS_NOT_ASCENDING';
    } else if (t.max_loss !== null) return 'LAST_TIER_MUST_BE_OPEN_ENDED';
  }
  return null;
}

export type BotCommand =
  | { kind: 'login'; password: string }
  | { kind: 'logout' }
  | { kind: 'confirm'; code: string }
  | { kind: 'cancel' }
  | { kind: 'help' }
  | { kind: 'today_summary' }
  | { kind: 'pending_deposits' }
  | { kind: 'pending_withdrawals' }
  | { kind: 'wheel_stats' }
  | { kind: 'user_lookup'; identifier: string }
  | { kind: 'adjust_balance'; identifier: string; direction: 'CREDIT' | 'DEBIT'; amount: number; reason: string }
  | { kind: 'set_status'; identifier: string; status: 'ACTIVE' | 'SUSPENDED' }
  | { kind: 'set_vip'; identifier: string; level: number }
  | { kind: 'grant_reward'; identifier: string; amount: number; name: string }
  | { kind: 'grant_reward_all'; amount: number; name: string }
  | { kind: 'review_order'; orderType: 'deposit' | 'withdrawal'; decision: 'APPROVE' | 'REJECT'; orderNo: string }
  | { kind: 'post_announcement'; title: string; body: string }
  | { kind: 'unknown' };

const NUM = '(\\d+(?:\\.\\d{1,2})?)';
const ID = '([A-Za-z0-9_\\-.@]{2,64})';

/** Natural-language Chinese admin phrases → typed commands. Writes always need a confirm step. */
export function parseBotCommand(input: string): BotCommand {
  const text = input.trim().replace(/\s+/g, ' ').replace(/[，。；]/g, (m) => (m === '，' ? ',' : m === '。' ? '.' : ';'));
  if (!text) return { kind: 'help' };
  let m: RegExpMatchArray | null;
  if ((m = text.match(/^\/?(?:login|登录|登入)\s+(.+)$/i))) return { kind: 'login', password: m[1].trim() };
  if (/^\/?(?:logout|退出|登出)$/i.test(text)) return { kind: 'logout' };
  if ((m = text.match(/^(?:确认|confirm)\s*([A-Za-z0-9]{4,8})$/i))) return { kind: 'confirm', code: m[1].toUpperCase() };
  if (/^(?:取消|cancel)$/i.test(text)) return { kind: 'cancel' };
  if (/^\/?(?:start|help)$|^(?:帮助|菜单|指令)$/i.test(text)) return { kind: 'help' };
  if (/^(?:今日数据|今日概况|今天数据|今日报表)$/.test(text)) return { kind: 'today_summary' };
  if (/^(?:查充值|查询充值|待处理充值|待审充值)$/.test(text)) return { kind: 'pending_deposits' };
  if (/^(?:查提现|查询提现|待处理提现|待审提现)$/.test(text)) return { kind: 'pending_withdrawals' };
  if (/^(?:转盘数据|转盘统计)$/.test(text)) return { kind: 'wheel_stats' };

  if ((m = text.match(new RegExp(`^(?:给)?${ID}\\s*(?:加款|上分|充值|加)\\s*${NUM}(?:\\s*(?:原因|备注)?[:：]?\\s*(.*))?$`)))
    || (m = text.match(new RegExp(`^(?:加款|上分)\\s*${ID}\\s*${NUM}(?:\\s*(.*))?$`)))) {
    const [, a, b, reason] = m;
    return { kind: 'adjust_balance', identifier: a, direction: 'CREDIT', amount: Number(b), reason: (reason || '机器人加款').trim() || '机器人加款' };
  }
  if ((m = text.match(new RegExp(`^(?:给)?${ID}\\s*(?:扣款|下分|扣)\\s*${NUM}(?:\\s*(?:原因|备注)?[:：]?\\s*(.*))?$`)))
    || (m = text.match(new RegExp(`^(?:扣款|下分)\\s*${ID}\\s*${NUM}(?:\\s*(.*))?$`)))) {
    const [, a, b, reason] = m;
    return { kind: 'adjust_balance', identifier: a, direction: 'DEBIT', amount: Number(b), reason: (reason || '机器人扣款').trim() || '机器人扣款' };
  }
  if ((m = text.match(new RegExp(`^(?:封号|冻结账号|封禁|停用)\\s*${ID}$`))) || (m = text.match(new RegExp(`^${ID}\\s*(?:封号|封禁)$`))))
    return { kind: 'set_status', identifier: m[1], status: 'SUSPENDED' };
  if ((m = text.match(new RegExp(`^(?:解封|解冻|启用)\\s*${ID}$`))) || (m = text.match(new RegExp(`^${ID}\\s*解封$`))))
    return { kind: 'set_status', identifier: m[1], status: 'ACTIVE' };
  if ((m = text.match(new RegExp(`^(?:设置|设为|调整)?\\s*VIP\\s*${ID}\\s*(\\d)$`, 'i'))) || (m = text.match(new RegExp(`^${ID}\\s*(?:设置|设为|调整)?\\s*VIP\\s*(\\d)$`, 'i'))))
    return { kind: 'set_vip', identifier: m[1], level: Number(m[2]) };
  if ((m = text.match(new RegExp(`^(?:全员|全部|所有人)(?:发奖励|发彩金|派奖)\\s*${NUM}\\s*(.*)$`))))
    return { kind: 'grant_reward_all', amount: Number(m[1]), name: (m[2] || '平台奖励').trim() || '平台奖励' };
  if ((m = text.match(new RegExp(`^(?:发奖励|发彩金|派奖)\\s*${ID}\\s*${NUM}\\s*(.*)$`))))
    return { kind: 'grant_reward', identifier: m[1], amount: Number(m[2]), name: (m[3] || '平台奖励').trim() || '平台奖励' };
  if ((m = text.match(/^(通过|同意|拒绝|驳回)(充值|提现)\s*([A-Za-z0-9_-]{6,64})$/)))
    return { kind: 'review_order', orderType: m[2] === '充值' ? 'deposit' : 'withdrawal', decision: m[1] === '通过' || m[1] === '同意' ? 'APPROVE' : 'REJECT', orderNo: m[3] };
  if ((m = text.match(/^(?:发公告|发布公告)\s*(.+?)\s*[|｜]\s*(.+)$/s))) return { kind: 'post_announcement', title: m[1].trim(), body: m[2].trim() };

  let identifier = '';
  const prefix = text.match(/^(?:查|查询|用户|账号)(?:账号|用户)?\s+(.+)$/);
  if (prefix?.[1]) identifier = prefix[1].trim();
  else {
    const suffix = text.match(/^(.+?)的(?:账号信息|账户信息|资料)$/);
    if (suffix?.[1]) identifier = suffix[1].trim();
  }
  if (identifier && identifier.length <= 80 && !/[\r\n]/.test(identifier) && !/^(充值|提现)$/.test(identifier)) return { kind: 'user_lookup', identifier };
  return { kind: 'unknown' };
}

export function isWriteCommand(cmd: BotCommand): boolean {
  return ['adjust_balance', 'set_status', 'set_vip', 'grant_reward', 'grant_reward_all', 'review_order', 'post_announcement'].includes(cmd.kind);
}

export function describeBotCommand(cmd: BotCommand): string {
  switch (cmd.kind) {
    case 'adjust_balance': return `${cmd.direction === 'CREDIT' ? '加款' : '扣款'} ${cmd.identifier} ฿${cmd.amount.toFixed(2)}（${cmd.reason}）`;
    case 'set_status': return `${cmd.status === 'SUSPENDED' ? '封号' : '解封'} ${cmd.identifier}`;
    case 'set_vip': return `设置 ${cmd.identifier} 为 VIP${cmd.level}`;
    case 'grant_reward': return `向 ${cmd.identifier} 发放奖励「${cmd.name}」฿${cmd.amount.toFixed(2)}`;
    case 'grant_reward_all': return `向全部正常会员发放奖励「${cmd.name}」฿${cmd.amount.toFixed(2)}`;
    case 'review_order': return `${cmd.decision === 'APPROVE' ? '通过' : '拒绝'}${cmd.orderType === 'deposit' ? '充值' : '提现'}订单 ${cmd.orderNo}`;
    case 'post_announcement': return `发布公告「${cmd.title}」`;
    default: return cmd.kind;
  }
}
