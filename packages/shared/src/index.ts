export type GameCategoryCode = 'slots' | 'lottery';
export type GameIntegrationType =
| 'PLATFORM_MANAGED'
| 'EXTERNAL_IFRAME'
| 'EXTERNAL_PROVIDER_STUB';
export type DepositOrderStatus =
| 'PENDING_PAYMENT'
| 'USER_CONFIRMED_PAYMENT'
| 'PENDING_PROOF'
| 'PENDING_MANUAL_REVIEW'
| 'APPROVED'
| 'REJECTED'
| 'CANCELLED'
| 'EXPIRED';
export type WithdrawalOrderStatus =
| 'PENDING_REVIEW'
| 'PROCESSING'
| 'PAID'
| 'REJECTED'
| 'CANCELLED';
export type RewardType = 'REBATE' | 'LOSS_RETURN' | 'CHECKIN' | 'PROMOTION';
export interface VipTierConfig {
level: number;
title: string;
requiredTurnoverThb: number;
dailyRebateBonusRate: number;
monthlySalaryThb: number;
withdrawalDailyLimitThb: number;
}
export const VIP_TIERS: VipTierConfig[] = [
{ level: 1, title: 'สมาชิกบรอนซ์ VIP1', requiredTurnoverThb: 0, dailyRebateBonusRate: 0.4, monthlySalaryThb: 0, withdrawalDailyLimitThb: 50000 },
{ level: 5, title: 'สมาชิกโกลด์ VIP5', requiredTurnoverThb: 200000, dailyRebateBonusRate: 0.5, monthlySalaryThb: 88, withdrawalDailyLimitThb: 100000 },
{ level: 10, title: 'สมาชิกซิลเวอร์ VIP10', requiredTurnoverThb: 1000000, dailyRebateBonusRate: 0.6, monthlySalaryThb: 288, withdrawalDailyLimitThb: 200000 },
{ level: 22, title: 'สมาชิกอัลติเมต VIP22', requiredTurnoverThb: 30000000, dailyRebateBonusRate: 0.8, monthlySalaryThb: 1888, withdrawalDailyLimitThb: 1000000 },
{ level: 23, title: 'สมาชิกคราวน์ VIP23', requiredTurnoverThb: 35000000, dailyRebateBonusRate: 1.0, monthlySalaryThb: 3888, withdrawalDailyLimitThb: 2000000 }
];
export function formatBangkokTime(date = new Date()): string {
const bkkDate = new Date(date.getTime() + 7 * 3600 * 1000);
const pad = (n: number) => String(n).padStart(2, '0');
return `${bkkDate.getUTCFullYear()}-${pad(bkkDate.getUTCMonth() + 1)}-${pad(bkkDate.getUTCDate())} ${pad(bkkDate.getUTCHours())}:${pad(bkkDate.getUTCMinutes())}:${pad(bkkDate.getUTCSeconds())} UTC+7`;
}
export function getBangkokDateString(date = new Date()): string {
const bkkDate = new Date(date.getTime() + 7 * 3600 * 1000);
const pad = (n: number) => String(n).padStart(2, '0');
return `${bkkDate.getUTCFullYear()}-${pad(bkkDate.getUTCMonth() + 1)}-${pad(bkkDate.getUTCDate())}`;
}
export function computeExactPayableAmount(baseAmount: number, orderSeed: number): string {
const cents = ((Math.abs(orderSeed) % 99) + 1) / 100;
return (Number(baseAmount) + cents).toFixed(2);
}
