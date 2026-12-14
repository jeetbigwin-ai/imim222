import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bangkokDate, shiftBangkokDate, bangkokDayRange, bangkokWeekKey, spinsFromAmount, pickWheelPrize, secureRandomInt,
  levelForTurnover, rescueReward, validateRescueTiers, parseBotCommand, isWriteCommand, describeBotCommand
} from '../../worker/src/services/v9Logic.ts';

const tiers = [
  { min_loss: 500, max_loss: 4999.99, rate_percent: 5 },
  { min_loss: 5000, max_loss: 29999.99, rate_percent: 6 },
  { min_loss: 30000, max_loss: 99999.99, rate_percent: 7 },
  { min_loss: 100000, max_loss: 499999.99, rate_percent: 8 },
  { min_loss: 500000, max_loss: null, rate_percent: 10 }
];

test('rescue-loss: five stepped tiers pay the unified rate on exact boundaries', () => {
  assert.deepEqual(rescueReward(499.99, tiers), { rate: 0, amount: 0 });
  assert.deepEqual(rescueReward(500, tiers), { rate: 5, amount: 25 });
  assert.deepEqual(rescueReward(4999.99, tiers), { rate: 5, amount: 250 });
  assert.deepEqual(rescueReward(5000, tiers), { rate: 6, amount: 300 });
  assert.deepEqual(rescueReward(30000, tiers), { rate: 7, amount: 2100 });
  assert.deepEqual(rescueReward(100000, tiers), { rate: 8, amount: 8000 });
  assert.deepEqual(rescueReward(500000, tiers), { rate: 10, amount: 50000 });
  assert.deepEqual(rescueReward(2_000_000, tiers), { rate: 10, amount: 200000 });
  assert.deepEqual(rescueReward(-50, tiers), { rate: 0, amount: 0 });
});

test('rescue-loss: tier validation enforces exactly five ordered non-overlapping tiers', () => {
  assert.equal(validateRescueTiers(tiers), null);
  assert.equal(validateRescueTiers(tiers.slice(0, 4)), 'RESCUE_TIERS_MUST_BE_FIVE');
  assert.equal(validateRescueTiers(tiers.map((t, i) => (i === 1 ? { ...t, min_loss: 4000 } : t))), 'TIER_OVERLAP');
  assert.equal(validateRescueTiers(tiers.map((t, i) => (i === 4 ? { ...t, max_loss: 9e9 } : t))), 'LAST_TIER_MUST_BE_OPEN_ENDED');
  assert.equal(validateRescueTiers(tiers.map((t, i) => (i === 2 ? { ...t, rate_percent: 101 } : t))), 'INVALID_RATE');
});

test('Bangkok dates, day ranges and ISO week keys are UTC+7 correct', () => {
  assert.equal(bangkokDate(new Date('2026-12-11T17:00:00Z')), '2026-12-12');
  assert.equal(bangkokDate(new Date('2026-12-11T16:59:59Z')), '2026-12-11');
  assert.equal(shiftBangkokDate('2026-03-01', -1), '2026-02-28');
  assert.deepEqual(bangkokDayRange('2026-12-12'), { startUtc: '2026-12-11T17:00:00.000Z', endUtc: '2026-12-12T17:00:00.000Z' });
  assert.equal(bangkokWeekKey(new Date('2026-12-12T02:00:00Z')), '2026-W50');
  // Sunday 23:30 Bangkok still belongs to the week ending that day; Monday 00:00 starts the next one.
  assert.equal(bangkokWeekKey(new Date('2026-12-13T16:30:00Z')), '2026-W50');
  assert.equal(bangkokWeekKey(new Date('2026-12-13T17:00:00Z')), '2026-W51');
  assert.equal(bangkokWeekKey(new Date('2026-12-30T00:00:00Z')), '2026-W53');
});

test('wheel spins: 400 THB deposit = 1 spin, 3000 THB turnover = 1 spin, capped', () => {
  assert.equal(spinsFromAmount(399.99, 400, 20), 0);
  assert.equal(spinsFromAmount(400, 400, 20), 1);
  assert.equal(spinsFromAmount(1250, 400, 20), 3);
  assert.equal(spinsFromAmount(2999, 3000, 20), 0);
  assert.equal(spinsFromAmount(9000, 3000, 20), 3);
  assert.equal(spinsFromAmount(1_000_000, 400, 20), 20);
  assert.equal(spinsFromAmount(NaN, 400, 20), 0);
  assert.equal(spinsFromAmount(1000, 0, 20), 0);
});

test('wheel pick is weighted and deterministic for a given roll', () => {
  const w = [{ prize_key: 'P8', weight: 1 }, { prize_key: 'NONE', weight: 9999 }];
  assert.equal(pickWheelPrize(w, 0), 'P8');
  assert.equal(pickWheelPrize(w, 1), 'NONE');
  assert.equal(pickWheelPrize(w, 9999), 'NONE');
  assert.throws(() => pickWheelPrize(w, 10000), /INVALID_WHEEL_ROLL/);
  assert.throws(() => pickWheelPrize([{ prize_key: 'NONE', weight: 0 }], 0), /WHEEL_WEIGHTS_NOT_CONFIGURED/);
});

test('wheel VIP0 distribution: 99.99% thanks-for-playing over 200k simulated spins', () => {
  const w = [{ prize_key: 'P8', weight: 1 }, { prize_key: 'NONE', weight: 9999 }];
  let wins = 0; const n = 200000;
  for (let i = 0; i < n; i++) if (pickWheelPrize(w, secureRandomInt(10000)) !== 'NONE') wins++;
  assert.ok(wins / n < 0.0008, `VIP0 win rate ${wins / n}`);
});

test('wheel VIP5 empirical rate matches configured weights within tolerance', () => {
  const w = [['P8', 1500], ['P18', 600], ['P38', 250], ['P88', 80], ['P188', 20], ['P588', 5], ['NONE', 7545]].map(([prize_key, weight]) => ({ prize_key, weight }));
  const counts = {}; const n = 300000;
  for (let i = 0; i < n; i++) { const k = pickWheelPrize(w, secureRandomInt(10000)); counts[k] = (counts[k] || 0) + 1; }
  assert.ok(Math.abs(counts.P8 / n - 0.15) < 0.006);
  assert.ok(Math.abs(counts.NONE / n - 0.7545) < 0.008);
});

test('secureRandomInt is in range and rejects invalid bounds', () => {
  for (let i = 0; i < 1000; i++) { const v = secureRandomInt(7); assert.ok(v >= 0 && v < 7); }
  assert.throws(() => secureRandomInt(0));
  assert.throws(() => secureRandomInt(1.5));
});

test('VIP level follows cumulative turnover thresholds', () => {
  const levels = [[0, 0], [1, 20000], [2, 200000], [3, 1e6], [4, 3e7], [5, 3.5e7]].map(([level, required_turnover]) => ({ level, required_turnover }));
  assert.equal(levelForTurnover(levels, 0), 0);
  assert.equal(levelForTurnover(levels, 19999.99), 0);
  assert.equal(levelForTurnover(levels, 20000), 1);
  assert.equal(levelForTurnover(levels, 999999), 2);
  assert.equal(levelForTurnover(levels, 3.5e7), 5);
  assert.equal(levelForTurnover(levels, 9e9), 5);
});

test('Telegram bot: login/logout and read commands', () => {
  assert.deepEqual(parseBotCommand('登录 S3cret-pass'), { kind: 'login', password: 'S3cret-pass' });
  assert.deepEqual(parseBotCommand('/login abc12345'), { kind: 'login', password: 'abc12345' });
  assert.deepEqual(parseBotCommand('退出'), { kind: 'logout' });
  assert.deepEqual(parseBotCommand('帮助'), { kind: 'help' });
  assert.deepEqual(parseBotCommand('今日数据'), { kind: 'today_summary' });
  assert.deepEqual(parseBotCommand('查充值'), { kind: 'pending_deposits' });
  assert.deepEqual(parseBotCommand('查提现'), { kind: 'pending_withdrawals' });
  assert.deepEqual(parseBotCommand('转盘数据'), { kind: 'wheel_stats' });
  assert.deepEqual(parseBotCommand('查 alice'), { kind: 'user_lookup', identifier: 'alice' });
  assert.deepEqual(parseBotCommand('alice的账号信息'), { kind: 'user_lookup', identifier: 'alice' });
  assert.deepEqual(parseBotCommand('确认 a1b2c'), { kind: 'confirm', code: 'A1B2C' });
  assert.deepEqual(parseBotCommand('随便说点什么'), { kind: 'unknown' });
});

test('Telegram bot: natural-language write commands parse into confirmable actions', () => {
  assert.deepEqual(parseBotCommand('给alice加款100 活动补偿'), { kind: 'adjust_balance', identifier: 'alice', direction: 'CREDIT', amount: 100, reason: '活动补偿' });
  assert.deepEqual(parseBotCommand('加款 alice 88.5'), { kind: 'adjust_balance', identifier: 'alice', direction: 'CREDIT', amount: 88.5, reason: '机器人加款' });
  assert.deepEqual(parseBotCommand('alice扣款50 误派'), { kind: 'adjust_balance', identifier: 'alice', direction: 'DEBIT', amount: 50, reason: '误派' });
  assert.deepEqual(parseBotCommand('封号 bob01'), { kind: 'set_status', identifier: 'bob01', status: 'SUSPENDED' });
  assert.deepEqual(parseBotCommand('解封 bob01'), { kind: 'set_status', identifier: 'bob01', status: 'ACTIVE' });
  assert.deepEqual(parseBotCommand('设置VIP bob01 3'), { kind: 'set_vip', identifier: 'bob01', level: 3 });
  assert.deepEqual(parseBotCommand('发奖励 bob01 88 周末福利'), { kind: 'grant_reward', identifier: 'bob01', amount: 88, name: '周末福利' });
  assert.deepEqual(parseBotCommand('全员发奖励 50 感恩回馈'), { kind: 'grant_reward_all', amount: 50, name: '感恩回馈' });
  assert.deepEqual(parseBotCommand('通过充值 DEP202612120001'), { kind: 'review_order', orderType: 'deposit', decision: 'APPROVE', orderNo: 'DEP202612120001' });
  assert.deepEqual(parseBotCommand('拒绝提现 WDR202612120009'), { kind: 'review_order', orderType: 'withdrawal', decision: 'REJECT', orderNo: 'WDR202612120009' });
  assert.deepEqual(parseBotCommand('发公告 维护通知|今晚2点维护'), { kind: 'post_announcement', title: '维护通知', body: '今晚2点维护' });
  for (const text of ['给alice加款100', '封号 bob01', '设置VIP bob01 3', '全员发奖励 50 x']) assert.equal(isWriteCommand(parseBotCommand(text)), true, text);
  for (const text of ['查 alice', '今日数据', '帮助', '确认 AAAA']) assert.equal(isWriteCommand(parseBotCommand(text)), false, text);
  assert.match(describeBotCommand(parseBotCommand('给alice加款100 补偿')), /加款 alice ฿100\.00/);
});
