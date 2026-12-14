// DOWIN 标准老虎机引擎（单线型）：服务端开奖、校验与结算。零依赖，Node 与 Cloudflare Worker 通用。
const r2 = (n) => Math.round(n * 100) / 100;

// Web Crypto RNG adapter for Cloudflare Workers / modern browsers / Node Web Crypto.
// Production callers should use this instead of Math.random().
export function createCryptoRng(cryptoProvider = globalThis.crypto) {
  if (!cryptoProvider || typeof cryptoProvider.getRandomValues !== 'function') {
    throw new TypeError('WEB_CRYPTO_REQUIRED');
  }
  const word = new Uint32Array(1);
  return () => {
    cryptoProvider.getRandomValues(word);
    return word[0] / 0x100000000;
  };
}


// 校验游戏数学配置，返回错误列表（空数组表示通过）
export function validateMath(c) {
  const e = [];
  if (!c || c.engine !== 'line-v1') return ['engine 必须为 line-v1'];
  if (!Array.isArray(c.reels) || c.reels.length !== 3) e.push('reels 必须是 3 条转轴');
  const syms = new Set((c.symbols || []));
  (c.reels || []).forEach((s, i) => { if (!Array.isArray(s) || !s.length || s.some((x) => !syms.has(x))) e.push(`转轴${i + 1}含未声明符号`); });
  if (!Array.isArray(c.bets) || !c.bets.length || c.bets.some((b) => !(b > 0))) e.push('bets 必须为正数数组');
  if (!Array.isArray(c.rules) || !c.rules.length) e.push('rules 不能为空');
  (c.rules || []).forEach((r) => {
    if (!r || typeof r.id !== 'string' || !Number.isFinite(r.mult) || r.mult < 0 || !['triple', 'anyOf'].includes(r.type)) e.push(`规则 ${r?.id ?? 'unknown'} 非法`);
    if (r?.type === 'triple' && !syms.has(r.symbol)) e.push(`规则 ${r.id} 引用了未声明符号`);
    if (r?.type === 'anyOf' && (!Array.isArray(r.set) || !r.set.length || r.set.some(x => !syms.has(x)))) e.push(`规则 ${r.id} 的 set 非法`);
  });
  return e;
}

export function evalLine(c, line) {
  for (const r of c.rules) {
    if (r.type === 'triple' && line.every((x) => x === r.symbol)) return { rule: r.id, mult: r.mult };
    if (r.type === 'anyOf' && line.every((x) => r.set.includes(x))) return { rule: r.id, mult: r.mult };
  }
  return { rule: null, mult: 0 };
}

// rand() 返回 [0,1)；生产环境必须传入 crypto 随机源
export function spin(c, rand) {
  if (typeof rand !== 'function') throw new TypeError('RNG_REQUIRED');
  const window = c.reels.map((s) => { const n = rand(); if (!Number.isFinite(n) || n < 0 || n >= 1) throw new RangeError('RNG_OUT_OF_RANGE'); const i = Math.floor(n * s.length); return [s[i]]; });
  return { window, ...evalLine(c, window.map((r) => r[0])) };
}

export function settle(c, bet, rand) {
  const errors = validateMath(c); if (errors.length) throw Object.assign(new Error('INVALID_MATH_CONFIG'), { code: 'INVALID_MATH_CONFIG', details: errors });
  if (!Number.isFinite(bet) || !c.bets.includes(bet)) throw Object.assign(new Error('INVALID_BET'), { code: 'INVALID_BET' });
  const r = spin(c, rand);
  return { bet, window: r.window, rule: r.rule, multiplier: r.mult, payout: r2(bet * r.mult) };
}

// 穷举全部停轴组合，得到精确 RTP
export function exactRtp(c) {
  const [a, b, d] = c.reels; let total = 0;
  for (const x of a) for (const y of b) for (const z of d) total += evalLine(c, [x, y, z]).mult;
  return total / (a.length * b.length * d.length);
}
