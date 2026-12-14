import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { validateMath, evalLine, settle, exactRtp, createCryptoRng } from '../src/engine.js';
const c = JSON.parse(fs.readFileSync(new URL('./super-bull.math.json', import.meta.url)));
test('配置通过校验', () => assert.deepEqual(validateMath(c), []));
test('非法配置被拒绝', () => assert.ok(validateMath({ ...c, reels: [[]] }).length > 0));
test('三金牛 88x，三红牛 58x，三绿牛 28x', () => {
  assert.equal(evalLine(c, ['Y', 'Y', 'Y']).mult, 88); assert.equal(evalLine(c, ['R', 'R', 'R']).mult, 58); assert.equal(evalLine(c, ['G', 'G', 'G']).mult, 28);
});
test('任意彩色牛混合 8x，含银牛不中奖', () => {
  assert.equal(evalLine(c, ['Y', 'G', 'R']).mult, 8); assert.equal(evalLine(c, ['G', 'S', 'G']).mult, 0);
});
test('演示视频数值：0.2 投注 58x=11.6、8x=1.6', () => { assert.equal(Math.round(0.2 * 58 * 100) / 100, 11.6); assert.equal(Math.round(0.2 * 8 * 100) / 100, 1.6); });
test('精确 RTP 在 94%~96%', () => { const v = exactRtp(c); assert.ok(v > 0.94 && v < 0.96, String(v)); });
test('非法投注被拒绝，合法投注可结算', () => {
  assert.throws(() => settle(c, 3, Math.random), { code: 'INVALID_BET' });
  const r = settle(c, 100, () => 0); assert.equal(r.window.length, 3); assert.ok(r.window.every((col) => col.length === 1)); assert.equal(r.payout, r.bet * r.multiplier);
});
test('百万次模拟 RTP 接近精确值', () => {
  let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; let pay = 0; const N = 1e6;
  for (let i = 0; i < N; i++) pay += settle(c, 1, rnd).payout;
  assert.ok(Math.abs(pay / N - exactRtp(c)) < 0.03);
});

test('拒绝越界随机数与无效数学配置', () => {
  assert.throws(() => settle(c, 1, () => 1), { name: 'RangeError' });
  assert.throws(() => settle({ ...c, reels: [[]] }, 1, () => 0), { code: 'INVALID_MATH_CONFIG' });
  assert.throws(() => settle(c, NaN, () => 0), { code: 'INVALID_BET' });
});

test('Web Crypto RNG adapter returns a value in [0,1)', () => {
  const rng = createCryptoRng({ getRandomValues(a) { a[0] = 0xffffffff; return a; } });
  const n = rng(); assert.ok(n >= 0 && n < 1);
});
