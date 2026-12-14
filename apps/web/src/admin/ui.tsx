import React, { useCallback, useState } from 'react';

export type Rec = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Api = <T = Rec>(path: string, init?: { method?: string; body?: unknown }) => Promise<{ ok: boolean; status: number; data: T }>;

export const ERR_ZH: Record<string, string> = {
  INVALID_ADMIN_PASSWORD: '密码错误', ADMIN_AUTH_RATE_LIMITED: '尝试次数过多，请15分钟后再试', ADMIN_PASSWORD_NOT_CONFIGURED: '服务器未配置 Cloudflare Secret：ADMIN_PASSWORD',
  UNAUTHORIZED_ADMIN: '登录已失效，请重新登录', REAL_PAYMENTS_DISABLED: '真实支付开关未开启（ENABLE_REAL_PAYMENTS=false），无法审核订单',
  ORDER_ALREADY_FINALIZED: '该订单已被处理', ORDER_NOT_FOUND: '订单不存在', INSUFFICIENT_BALANCE: '用户余额不足', USER_NOT_FOUND: '用户不存在',
  INVALID_LEDGER_AMOUNT: '金额无效（最多两位小数且大于0）', REASON_REQUIRED: '必须填写原因', INVALID_IDEMPOTENCY_KEY: '请求号无效',
  RESCUE_TIERS_MUST_BE_FIVE: '救援亏损必须正好5档', TIER_OVERLAP: '档位区间重叠，请保证上一档上限 < 下一档下限', TIERS_NOT_ASCENDING: '档位下限必须递增',
  LAST_TIER_MUST_BE_OPEN_ENDED: '第5档上限必须留空（无上限）', INVALID_RATE: '比例必须在 0-100 之间', INVALID_MIN_LOSS: '下限无效', INVALID_MAX_LOSS: '上限无效',
  INVALID_WEIGHTS: '权重无效（需为非负整数且总和大于0）', INVALID_VIP_LEVEL_CONFIG: 'VIP 配置无效', TURNOVER_MUST_ASCEND: '流水门槛必须逐级递增', VIP0_MUST_REQUIRE_ZERO: 'VIP0 的流水门槛必须为 0',
  NO_REFUND_REASON_REQUIRED: '不退款驳回必须填写原因', INVALID_CYCLE_DATE: '日期无效', INVALID_OR_UNFINISHED_CYCLE_DATE: '只能补发已结束的日期',
  PASSWORD_LENGTH_8_TO_64: '密码长度需为 8-64 位', DEPOSIT_METHOD_FIELDS_REQUIRED: '请完整填写收款信息', INVALID_SUPPORT_URL: '客服链接无效（需为 https 的 t.me / wa.me 链接）',
  RISK_SETTING_OUT_OF_RANGE: '数值超出允许范围', PAYTABLE_RTP_MISMATCH: 'RTP 与赔付表不匹配', INVALID_RECIPIENT_MODE: '发放对象无效', ACTIVE_USER_NOT_FOUND: '未找到正常状态的用户'
};
export const errZh = (code?: string) => (code && ERR_ZH[code]) || (code ? `操作失败（${code}）` : '操作失败');

export const fmt = (n: unknown, d = 2) => Number(n || 0).toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d });
export const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Bangkok' }) : '-');
export const STATUS_ZH: Record<string, string> = {
  PENDING_PAYMENT: '待支付', PENDING_MANUAL_REVIEW: '待审核', APPROVED: '已通过', REJECTED: '已拒绝', EXPIRED: '已过期', CANCELLED: '已取消', USER_CONFIRMED_PAYMENT: '用户已确认',
  PENDING_REVIEW: '待审核', PAID: '已打款', REJECTED_NO_REFUND: '驳回(不退款)', CREATING: '创建中', ACTIVE: '正常', SUSPENDED: '已封号', UNCLAIMED: '待领取', CLAIMED: '已领取',
  PUBLISHED: '已发布', DRAFT: '草稿', ARCHIVED: '已归档', OPEN: '待处理', RESOLVED: '已解决', IGNORED: '已忽略', PENDING: '处理中'
};
export const zhStatus = (s?: string) => (s && STATUS_ZH[s]) || s || '-';
export const tagCls = (s?: string) => (['APPROVED', 'PAID', 'ACTIVE', 'CLAIMED', 'PUBLISHED', 'RESOLVED'].includes(String(s)) ? 'ok' : ['REJECTED', 'SUSPENDED', 'REJECTED_NO_REFUND', 'EXPIRED', 'CANCELLED'].includes(String(s)) ? 'bad' : 'warn');

export const Tag: React.FC<{ s?: string }> = ({ s }) => <span className={`adm-tag ${tagCls(s)}`}>{zhStatus(s)}</span>;
export const Card: React.FC<{ title?: string; right?: React.ReactNode; children: React.ReactNode }> = ({ title, right, children }) => (
  <div className="adm-card">{(title || right) && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}><h3 style={{ margin: 0 }}>{title}</h3>{right}</div>}{children}</div>
);
export const Field: React.FC<{ label: string; children: React.ReactNode; grow?: number }> = ({ label, children, grow }) => <label style={grow ? { flex: grow } : undefined}>{label}{children}</label>;
export const Stat: React.FC<{ k: string; v: React.ReactNode; s?: React.ReactNode }> = ({ k, v, s }) => <div className="adm-stat"><div className="k">{k}</div><div className="v">{v}</div>{s && <div className="s">{s}</div>}</div>;
export const Empty: React.FC<{ cols: number; text?: string }> = ({ cols, text }) => <tr><td colSpan={cols} style={{ textAlign: 'center', color: 'var(--mut)', padding: 24 }}>{text || '暂无数据'}</td></tr>;

/** Run an async action with a busy flag; any thrown error becomes a toast. */
export function useAction(toast: (m: string, ok?: boolean) => void) {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast(e instanceof Error ? e.message : '网络错误', false); } finally { setBusy(false); } }, [toast]);
  return { busy, run };
}
export const newRequestId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}-xxxxxxxx`);
