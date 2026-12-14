(() => {
  'use strict';
  const MATH = window.SB_MATH, SYM = window.SB_SYMBOLS;
  const $ = (id) => document.getElementById(id);
  const BETS = MATH.bets;
  const S = { ready: false, busy: false, balance: 0, betIdx: 0, turbo: false, sound: true, auto: 0, fire: false, steam: false };
  let HOST = null;
  const ERR = {
    INSUFFICIENT_BALANCE: 'ยอดเงินไม่เพียงพอ กรุณาฝากเงินหรือลดเดิมพัน', GAME_SESSION_EXPIRED: 'เซสชันหมดอายุ กรุณาเปิดเกมใหม่อีกครั้ง',
    GAME_SETTLEMENT_DISABLED: 'ระบบเกมปิดปรับปรุงชั่วคราว', GAME_NOT_PUBLISHED: 'เกมนี้ปิดปรับปรุงชั่วคราว', USER_NOT_ACTIVE: 'บัญชีของคุณไม่สามารถเล่นเกมได้ในขณะนี้',
    INVALID_BET_AMOUNT: 'ยอดเดิมพันไม่ถูกต้อง', GAME_HOST_RATE_LIMITED: 'ส่งคำสั่งเร็วเกินไป กรุณารอสักครู่', GAME_ROUND_PROCESSING: 'กำลังประมวลผลรอบก่อนหน้า กรุณารอสักครู่',
    GAME_HOST_SESSION_TIMEOUT: 'หมดเวลารอการเชื่อมต่อแพลตฟอร์ม กรุณากลับหน้าหลักแล้วเข้าเกมใหม่', GAME_HOST_ORIGIN_REQUIRED: 'ไม่พบช่องทางเชื่อมต่อที่ปลอดภัยของ CHANAD',
    GAME_MUST_RUN_IN_SANDBOXED_IFRAME: 'กรุณาเปิดเกมผ่านหน้าหลัก CHANAD เท่านั้น', GAME_HOST_REQUEST_TIMEOUT: 'การเชื่อมต่อชั่วคราวล่าช้า ระบบกำลังตรวจสอบผลรอบเดิม',
    GAME_HOST_BRIDGE_CLOSED: 'เซสชันเกมถูกปิดแล้ว', HOST_NOT_READY: 'แพลตฟอร์มยังไม่พร้อม กรุณารอสักครู่'
  };
  const msg = (e) => ERR[(e && e.message) || e] || 'ระบบขัดข้อง กรุณาลองใหม่อีกครั้ง';
  const money = (n) => '฿' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const betTxt = (n) => '฿' + (Number.isInteger(n) ? n : n.toFixed(2));
  const winMoney = (n) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- host SDK ---------- */
  function call(action, payload = {}) {
    if (!S.ready || !HOST) return Promise.reject(new Error('HOST_NOT_READY'));
    if (action === 'balance') return HOST.getBalance();
    if (action === 'history') return HOST.getHistory(payload.limit || 20);
    if (action === 'round') return HOST.placeBet(payload.betAmount, payload.idempotencyKey, payload.boostEnabled === true);
    if (action === 'close') return HOST.close();
    return Promise.reject(new Error('GAME_ACTION_NOT_SUPPORTED'));
  }
  window.BWIN999GameSDK.connect().then((host) => { HOST = host; S.ready = true; boot(); }).catch((error) => { toast(msg(error)); });

  /* ---------- audio (bundled, generated) ---------- */
  const files = { click: 'click', start: 'spin-start', roll: 'reel-roll', stop: 'reel-stop', idle: 'idle', steam: 'steam', coin: 'coin', small: 'win-small', big: 'win-big', jackpot: 'win-jackpot' };
  const audio = {}; Object.entries(files).forEach(([k, f]) => { const a = new Audio('audio/' + f + '.wav'); a.preload = 'auto'; audio[k] = a; });
  function play(k, v = 1) { if (!S.sound) return; const a = audio[k].cloneNode(); a.volume = Math.max(0, Math.min(1, v)); a.play().catch(() => {}); return a; }
  const sfx = { click: () => play('click', .7), start: () => play('start', .9), stop: () => play('stop', .85), steam: () => play('steam', .9), coin: () => play('coin', .35), small: () => play('small'), big: () => play('big'), jackpot: () => play('jackpot'), error: () => play('stop', .35) };
  let idleOn = false;
  function idleStart() { if (!S.sound || idleOn || S.busy) return; idleOn = true; const a = audio.idle; a.loop = true; a.volume = .22; a.play().catch(() => { idleOn = false; }); }
  function idleStop() { idleOn = false; audio.idle.pause(); }
  function rollStart() { if (!S.sound) return; const a = audio.roll; a.currentTime = 0; a.loop = true; a.volume = .5; a.play().catch(() => {}); }
  function rollStop() { audio.roll.pause(); audio.roll.currentTime = 0; }
  document.addEventListener('pointerdown', (e) => {
    if (!idleOn && !S.busy) idleStart();
    const b = e.target.closest && e.target.closest('button'); if (b && !b.disabled && b.id !== 'btn-spin') sfx.click();
  }, { passive: true });

  /* ---------- art ---------- */
  const IMG = {}; ['G', 'Y', 'R'].forEach((k) => { IMG[k] = URL.createObjectURL(new Blob([SYM[k]], { type: 'image/svg+xml' })); });
  document.querySelectorAll('.ic').forEach((el) => { el.style.backgroundImage = 'url(' + IMG[el.dataset.k] + ')'; });
  (function coinPile() {
    let s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2a0"/><stop offset=".5" stop-color="#e5a21e"/><stop offset="1" stop-color="#8a5200"/></linearGradient></defs><rect width="400" height="300" fill="#2a1a0c"/>';
    const cs = []; for (let i = 0; i < 150; i++) cs.push([rnd(-10, 410), rnd(10, 300), rnd(16, 30)]); cs.sort((a, b) => a[1] - b[1]);
    cs.forEach(([x, y, r]) => { const rot = rnd(-35, 35), sh = rnd(.45, .85); s += `<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${rot.toFixed(0)}) scale(1 ${sh.toFixed(2)})"><ellipse cy="${(r * .22).toFixed(1)}" rx="${r}" ry="${r}" fill="#5a3300"/><ellipse rx="${r}" ry="${r}" fill="url(#c)" stroke="#7a4600" stroke-width="1.5"/><ellipse rx="${(r * .68).toFixed(1)}" ry="${(r * .68).toFixed(1)}" fill="none" stroke="#a86a00" stroke-width="1.6"/></g>`; });
    $('game').querySelector('.coins').style.backgroundImage = 'url(' + URL.createObjectURL(new Blob([s + '</svg>'], { type: 'image/svg+xml' })) + ')';
  })();

  /* ---------- geometry: 3 reels x 1 row, partial neighbours above / below ---------- */
  let U = 4, H = 168, P = 132;
  const frame = $('frame'), reelsEl = $('reels'); let R = [];
  const COLORS = ['G', 'Y', 'R'], rc = () => COLORS[(Math.random() * 3) | 0];
  const rf = () => (rnd(0, 1) < .14 ? 'S' : rc());
  function measure() { U = $('game').clientWidth / 100; H = frame.clientHeight; P = U * 33; }
  function cellEl(sym, i) {
    const d = document.createElement('div'); d.className = 'cl'; d.style.top = (i * P) + 'px'; d.style.height = P + 'px';
    if (sym !== 'S') { const im = document.createElement('img'); im.src = IMG[sym]; im.alt = ''; im.draggable = false; d.appendChild(im); }
    return d;
  }
  function off(el, dy, anim) { el.style.transition = anim ? '' : 'none'; el.style.transform = dy ? `translateY(${dy}px)` : ''; }
  /* static reel: [top, centre, bottom]; blank centre => neighbours drift toward the payline at random offsets */
  function setStatic(r, sym, tn, bn, animate) {
    r.strip.innerHTML = ''; r.sym = sym; r.tn = tn; r.bn = bn;
    r.cells = [cellEl(tn, 0), cellEl(sym, 1), cellEl(bn, 2)]; r.cells.forEach((c) => r.strip.appendChild(c));
    r.strip.style.transform = `translate3d(0,${H / 2 - 1.5 * P}px,0)`;
    if (sym === 'S') {
      const dT = P - (U * 13 + rnd(-4, 6) * U), dB = -(P - (U * 13 + rnd(-4, 6) * U));
      if (animate) { void r.strip.offsetWidth; requestAnimationFrame(() => { off(r.cells[0], dT, true); off(r.cells[2], dB, true); }); } else { off(r.cells[0], dT); off(r.cells[2], dB); }
    }
  }
  function buildReels(view) {
    measure(); reelsEl.innerHTML = ''; R = [];
    for (let i = 0; i < 3; i++) {
      const reel = document.createElement('div'); reel.className = 'reel'; const strip = document.createElement('div'); strip.className = 'strip';
      reel.appendChild(strip); reelsEl.appendChild(reel); const r = { reel, strip, cells: [], sym: 'S' }; R.push(r); setStatic(r, view[i], rc(), rc());
    }
  }
  const view = () => R.map((r) => r.sym);
  addEventListener('resize', () => { if (!R.length) return; const v = view(); buildReels(v); sizeFx(); });

  /* ---------- reel spin ---------- */
  function spinReel(r, final, dur, nFill, onStop) {
    const tn = rc(), bn = rc(), cur = r.cells.map((c) => c);
    r.strip.innerHTML = ''; const list = [r.tn, r.sym, r.bn]; for (let i = 0; i < nFill; i++) list.push(rf()); list.push(tn, final, bn);
    list.forEach((s, i) => r.strip.appendChild(cellEl(s, i)));
    const fi = list.length - 2, s0 = H / 2 - 1.5 * P, e0 = H / 2 - (fi + .5) * P;
    r.reel.classList.add('spinning');
    return new Promise((resolve) => {
      const t0 = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur); let e = 1 - Math.pow(1 - p, 3.2); let y = s0 + (e0 - s0) * e;
        if (p > .86) { const q = (p - .86) / .14; y += Math.sin(Math.PI * q) * U * 1.5; }
        r.strip.style.transform = `translate3d(0,${y}px,0)`;
        if (p < 1) { if (p > .9) r.reel.classList.remove('spinning'); requestAnimationFrame(step); }
        else { r.reel.classList.remove('spinning'); setStatic(r, final, tn, bn, true); onStop(); resolve(); }
      };
      requestAnimationFrame(step);
    });
  }

  /* ---------- paytable linkage ---------- */
  const rows = [...document.querySelectorAll('.pay')];
  function linkRows(syms) {
    rows.forEach((row) => {
      const id = row.dataset.rule, ics = row.querySelectorAll('.ic'); let n = 0;
      for (const s of syms) { if (s === undefined) break; const ok = id === 'ANY' ? s !== 'S' : s === id[0]; if (!ok) break; n++; }
      row.classList.toggle('p1', n === 1 && id !== 'ANY'); row.classList.toggle('p2', n === 2);
      ics.forEach((ic, k) => ic.classList.toggle('l1', k === 0 && n >= 1)); ics.forEach((ic, k) => ic.classList.toggle('l2', k === 1 && n >= 2));
    });
  }
  const clearRows = () => rows.forEach((r) => { r.className = r.className.replace(/\b(p1|p2|hit|jp)\b/g, '').trim(); r.querySelectorAll('.ic').forEach((i) => i.classList.remove('l1', 'l2')); });
  async function runReels(win) {
    const base = reduce ? 250 : S.turbo ? 520 : 1000, gap = reduce ? 40 : S.turbo ? 140 : 380, got = [];
    sfx.start(); idleStop(); rollStart();
    await Promise.all([0, 1, 2].map((i) => spinReel(R[i], win[i], base + i * gap, S.turbo ? 8 : 16 + i * 5, () => { sfx.stop(); got[i] = win[i]; linkRows(got); if (i === 2) rollStop(); })));
    rollStop();
  }

  /* ---------- particles: flame, steam, coins ---------- */
  const fx = $('fx'), fctx = fx.getContext('2d'); let parts = [], raf = 0, last = 0;
  function sizeFx() { const c = $('game').querySelector('.cab'); c.appendChild(fx); const r = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); fx.style.width = r.width + 'px'; fx.style.height = r.height + 'px'; fx.width = r.width * d; fx.height = r.height * d; fctx.setTransform(d, 0, 0, d, 0, 0); }
  const fxBox = () => fx.getBoundingClientRect();
  function reelBox(i) { const a = R[i].reel.getBoundingClientRect(), f = fxBox(); return { x: a.left - f.left, y: a.top - f.top, w: a.width, h: a.height }; }
  function startFx() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loopFx); } }
  function emitFlame(big) { for (let i = 0; i < 3; i++) { const b = reelBox(i), n = big ? 4 : 2; for (let k = 0; k < n; k++) if (rnd(0, 1) < .55) parts.push({ t: "f", x: b.x + b.w * rnd(.12, .88), y: b.y + b.h * rnd(.62, .9), vx: rnd(-.25, .25) * U, vy: -rnd(.6, 1.5) * U * (big ? 1.4 : 1), s: rnd(1.4, 3.2) * U * (big ? 1.3 : 1), life: rnd(22, 38), a: 0 }); } }
  function emitSteam() { for (let i = 0; i < 3; i++) { const b = reelBox(i), w = b.w * .94, h = w * .909, cy = b.y + b.h / 2, ny = cy - h / 2 + h * .71; [.436, .564].forEach((nx, k) => { const dir = k ? 1 : -1; parts.push({ t: 's', x: b.x + b.w / 2 + (nx - .5) * w, y: ny, vx: dir * rnd(.3, 1.1) * U * .5, vy: rnd(.3, .9) * U * .5, s: rnd(1.4, 2.4) * U, g: rnd(.07, .14) * U, life: rnd(34, 58), a: 0 }); }); } }
  function coinBurst(n, tx, ty) { const f = fxBox(), b = reelBox(1), cx = b.x + b.w / 2 + (b.w * 1.1) * 0, cy = b.y + b.h / 2; for (let i = 0; i < n; i++) parts.push({ t: 'c', x: cx + rnd(-1.4, 1.4) * b.w, y: cy + rnd(-.1, .1) * b.h, vx: rnd(-2.2, 2.2) * U * .5, vy: -rnd(1.4, 3.6) * U * .6, g: rnd(.12, .2) * U, s: rnd(1.6, 2.6) * U, a: rnd(0, 6), va: rnd(-.4, .4), life: rnd(50, 90) }); }
  function loopFx(now) {
    const dt = Math.min(2, (now - last) / 16.7); last = now; const w = fx.width, h = fx.height; fctx.clearRect(0, 0, w, h);
    if (S.fire) emitFlame(S.fire === 2); if (S.steam && rnd(0, 1) < .9) emitSteam();
    parts = parts.filter((p) => p.life > 0 && p.y < h + 30);
    for (const p of parts) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.t === 'f') { p.a = Math.max(0, p.life / 46); p.s *= .985; const g = fctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s); g.addColorStop(0, `rgba(255,244,170,${p.a})`); g.addColorStop(.45, `rgba(255,150,30,${p.a * .85})`); g.addColorStop(1, 'rgba(255,50,0,0)'); fctx.globalCompositeOperation = 'lighter'; fctx.fillStyle = g; fctx.beginPath(); fctx.arc(p.x, p.y, p.s, 0, 7); fctx.fill(); fctx.globalCompositeOperation = 'source-over'; }
      else if (p.t === 's') { p.vy += p.g * .02 * dt; p.vx *= .985; p.s += .35 * dt * (U / 4); p.a = Math.min(.55, p.life / 60); const g = fctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s); g.addColorStop(0, `rgba(255,255,255,${p.a})`); g.addColorStop(.6, `rgba(235,240,245,${p.a * .6})`); g.addColorStop(1, 'rgba(230,236,242,0)'); fctx.fillStyle = g; fctx.beginPath(); fctx.arc(p.x, p.y, p.s, 0, 7); fctx.fill(); }
      else { p.vy += p.g * dt; p.a += p.va * dt; fctx.save(); fctx.translate(p.x, p.y); fctx.scale(Math.abs(Math.cos(p.a)) * .8 + .2, 1); fctx.globalAlpha = Math.min(1, p.life / 25); const g = fctx.createRadialGradient(-p.s * .3, -p.s * .3, 1, 0, 0, p.s); g.addColorStop(0, '#fff7c4'); g.addColorStop(.6, '#f6b81c'); g.addColorStop(1, '#a86a00'); fctx.fillStyle = g; fctx.beginPath(); fctx.arc(0, 0, p.s, 0, 7); fctx.fill(); fctx.strokeStyle = '#7a4600'; fctx.lineWidth = 1; fctx.stroke(); fctx.restore(); }
    }
    raf = (parts.length || S.fire || S.steam) ? requestAnimationFrame(loopFx) : 0;
  }

  /* ---------- UI ---------- */
  function setBalance(v) { S.balance = Number(v); $('balance').textContent = money(S.balance); }
  function setBet() { $('bet-val').textContent = betTxt(BETS[S.betIdx]); $('bet-dn').disabled = S.busy || S.betIdx === 0; $('bet-up').disabled = S.busy || S.betIdx === BETS.length - 1; }
  function lock(b) { S.busy = b; const sp = $('btn-spin'); sp.classList.toggle('busy', b); setBet(); $('btn-auto').disabled = b && !S.auto; sp.disabled = !S.ready || (b && !S.auto); }
  function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 3200); }
  function countUp(to, ms, cb) {
    const t0 = performance.now(); let lastTick = 0;
    return new Promise((res) => { const f = (n) => { const p = Math.min(1, (n - t0) / ms), v = to * (1 - Math.pow(1 - p, 2.2)); cb(v); if (n - lastTick > 85 && p < 1) { lastTick = n; sfx.coin(); } p < 1 ? requestAnimationFrame(f) : res(); }; requestAnimationFrame(f); });
  }
  const modal = (id, show) => { $(id).hidden = !show; };
  document.querySelectorAll('.close-modal').forEach((b) => b.addEventListener('click', () => { b.closest('.modal').hidden = true; }));
  document.querySelectorAll('.modal').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; }));
  async function openHistory() {
    modal('modal-hist', true); const ul = $('history'); ul.innerHTML = '<li class="empty">กำลังโหลด…</li>';
    try {
      const r = await call('history', { limit: 20 }); ul.innerHTML = '';
      if (!r.rounds || !r.rounds.length) { ul.innerHTML = '<li class="empty">ยังไม่มีประวัติการเล่น</li>'; return; }
      r.rounds.forEach((x) => {
        const li = document.createElement('li'); const win = Number(x.payout_amount) > 0; li.className = win ? 'w' : 'l';
        const d = new Date(x.created_at); const tm = isNaN(d) ? '' : d.toLocaleTimeString('th-TH', { hour12: false });
        const a = document.createElement('span'); a.textContent = tm + ' · ' + betTxt(Number(x.bet_amount));
        const b = document.createElement('span'); b.textContent = win ? '+' + money(x.payout_amount) : 'ไม่ได้รางวัล'; li.append(a, b); ul.appendChild(li);
      });
    } catch (e) { ul.innerHTML = ''; const li = document.createElement('li'); li.className = 'empty'; li.textContent = msg(e); ul.appendChild(li); }
  }

  /* ---------- win feedback (in-page only, no popup) ---------- */
  async function celebrate(res) {
    const o = res.outcome, pay = Number(res.payoutAmount), rule = (o.result && o.result.rule) || o.code;
    const tier = rule === 'Y3' ? 3 : rule === 'R3' ? 2 : rule === 'G3' ? 1 : 0, jp = tier === 3, k = S.turbo ? .55 : 1;
    const cells = R.map((r) => r.cells[1]), plaque = $('plaque'), msgEl = $('msg'), amt = $('amt');
    const row = rows.find((x) => x.dataset.rule === rule); if (row) row.classList.add('hit', ...(jp ? ['jp'] : []));
    if (jp) {                                   // 1) bulls snort steam (sfx) -> 2) jackpot sfx + fire
      cells.forEach((c) => c.classList.add('snort')); S.steam = true; startFx(); sfx.steam(); await sleep(1900 * k); S.steam = false;
      frame.classList.add('shake'); sfx.jackpot(); cells.forEach((c) => c.classList.add('fire', 'jp')); S.fire = 2; startFx(); coinBurst(40); await sleep(1900 * k);
    } else {
      (tier === 2 ? sfx.big : sfx.small)(); cells.forEach((c) => c.classList.add('fire')); S.fire = 1; startFx(); await sleep([850, 1000, 1350][tier] * k);
    }
    S.fire = 0; frame.classList.remove('shake');
    cells.forEach((c) => c.classList.add('vanish'));            // 3) reels clear, amount lands on the payline, plaque counts up
    amt.textContent = winMoney(pay); amt.classList.add('show'); plaque.classList.add('cnt'); coinBurst([20, 30, 44, 70][tier]);
    const dur = [1100, 1500, 2000, 3000][tier] * k; let cb = 0;
    const coinTimer = setInterval(() => coinBurst(5 + tier * 2), 260 * k);
    await countUp(pay, dur, (v) => { msgEl.textContent = 'ผลรวมรางวัล ' + winMoney(v); $('win-amt').textContent = winMoney(v); });
    clearInterval(coinTimer); msgEl.textContent = 'ผลรวมรางวัล ' + winMoney(pay); await sleep(450 * k);
    amt.classList.remove('show'); cells.forEach((c) => c.classList.remove('vanish', 'fire', 'jp', 'snort')); await sleep(380 * k);
    plaque.classList.remove('cnt'); msgEl.textContent = 'โชคดี!';
  }
  async function placeWithRetry(bet, key) {
    for (let a = 0; ; a++) { try { return await call('round', { betAmount: bet, idempotencyKey: key, boostEnabled: false }); } catch (e) { if (e.message === 'GAME_HOST_REQUEST_TIMEOUT' && a < 2) continue; throw e; } }
  }
  async function spin() {
    if (S.busy || !S.ready) return false;
    const bet = BETS[S.betIdx];
    if (S.balance < bet) { sfx.error(); toast(ERR.INSUFFICIENT_BALANCE); return false; }
    lock(true); idleStop(); clearRows(); $('win-amt').textContent = winMoney(0);
    const before = S.balance; setBalance(before - bet);
    const key = 'sb' + crypto.randomUUID().replace(/-/g, '');
    let res;
    try { const req = placeWithRetry(bet, key); req.catch(() => {}); res = await req; }
    catch (e) { sfx.error(); toast(msg(e)); setBalance(before); lock(false); call('balance').then((b) => setBalance(b.availableBalance)).catch(() => {}); idleStart(); return false; }
    try {
      const win = res.outcome.result.window; if (!Array.isArray(win) || win.length !== 3 || win.some((c) => !Array.isArray(c) || !c.length)) throw new Error('BAD_RESULT');
      const line = win.map((c) => (c.length === 1 ? c[0] : c[1]));
      await runReels(line);
      if (Number(res.payoutAmount) > 0) { await celebrate(res); }
      else { await sleep(S.turbo ? 80 : 300); clearRows(); }
      if (Number.isFinite(Number(res.balanceAfter))) setBalance(res.balanceAfter); else setBalance((await call('balance')).availableBalance);
    } catch (e) { rollStop(); toast(msg(e)); call('balance').then((b) => setBalance(b.availableBalance)).catch(() => {}); }
    clearRows(); lock(false); if (!S.auto) idleStart(); return true;
  }
  async function autoLoop(n) {
    S.auto = n; $('btn-spin').classList.add('stop'); lock(false); $('btn-spin').disabled = false;
    while (S.auto > 0) { const ok = await spin(); if (!ok) break; S.auto--; if (S.auto > 0) await sleep(S.turbo ? 120 : 350); }
    S.auto = 0; $('btn-spin').classList.remove('stop'); lock(false); idleStart();
  }

  /* ---------- wiring ---------- */
  $('btn-spin').addEventListener('click', () => { if (S.auto) { S.auto = 0; $('btn-spin').classList.remove('stop'); toast('หยุดหมุนอัตโนมัติแล้ว'); return; } spin(); });
  $('bet-up').addEventListener('click', () => { if (S.busy) return; S.betIdx = Math.min(BETS.length - 1, S.betIdx + 1); setBet(); });
  $('bet-dn').addEventListener('click', () => { if (S.busy) return; S.betIdx = Math.max(0, S.betIdx - 1); setBet(); });
  $('btn-auto').addEventListener('click', () => { if (S.busy) return; modal('modal-auto', true); });
  document.querySelectorAll('#modal-auto [data-n]').forEach((b) => b.addEventListener('click', () => { modal('modal-auto', false); autoLoop(Number(b.dataset.n)); }));
  $('btn-turbo').addEventListener('click', (e) => { S.turbo = !S.turbo; e.currentTarget.setAttribute('aria-pressed', String(S.turbo)); });
  $('btn-sound').addEventListener('click', (e) => { S.sound = !S.sound; if (S.sound) idleStart(); else { idleStop(); rollStop(); } e.currentTarget.setAttribute('aria-pressed', String(S.sound)); $('snd-on').hidden = !S.sound; $('snd-off').hidden = S.sound; });
  $('btn-hist').addEventListener('click', openHistory);
  $('btn-close').addEventListener('click', () => { if (S.busy) { toast('กรุณารอให้รอบปัจจุบันเสร็จสิ้น'); return; } S.auto = 0; parent.postMessage({ type: 'BWIN999_GAME_CLOSE' }, '*'); });
  document.addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat && !S.busy) { e.preventDefault(); spin(); } });
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  /* ---------- boot ---------- */
  const t0 = performance.now(); let pct = 8; const fill = $('ld-fill'), pctEl = $('ld-pct'); const paint = () => { fill.style.width = pct + '%'; pctEl.textContent = String(Math.round(pct)); }; paint();
  const prog = setInterval(() => { pct = Math.min(S.ready ? 96 : 82, pct + 3 + Math.random() * 4); paint(); }, 160);
  setBet();
  async function boot() {
    try {
      const b = await call('balance'); setBalance(b.availableBalance);
      let i = BETS.length - 1; while (i > 0 && BETS[i] > Math.max(b.availableBalance, 0)) i--; S.betIdx = Math.min(i, BETS.indexOf(10) >= 0 ? BETS.indexOf(10) : 0);
      $('game').hidden = false; buildReels(['Y', 'Y', 'S']); sizeFx(); setBet(); lock(false);
      await sleep(Math.max(0, 1500 - (performance.now() - t0)));
      clearInterval(prog); pct = 100; paint(); $('ld-text').textContent = 'พร้อมแล้ว'; await sleep(250);
      $('loader').classList.add('out'); setTimeout(() => $('loader').remove(), 600); idleStart();
    } catch (e) { clearInterval(prog); $('ld-text').textContent = msg(e); }
  }
  setTimeout(() => { if (!S.ready) { clearInterval(prog); $('ld-text').textContent = 'ไม่สามารถเชื่อมต่อแพลตฟอร์มได้ กรุณาเปิดเกมจากหน้าหลักของ CHANAD'; } }, 10000);
})();
