import React, { useCallback, useEffect, useRef, useState } from 'react';
import { sfx } from '../lib/sfx';

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
interface Channel { channel: 'VIP' | 'DEPOSIT' | 'TURNOVER'; spins: number; basis: number; unit: number; claimed: boolean; claimedSpins: number }
interface Prize { prize_key: string; amount: number }
interface WheelState { enabled: boolean; vipLevel: number; spinsLeft: number; spinsGranted: number; channels: Channel[]; prizes: Prize[]; history: Array<{ id: string; day_bkk: string; prize_key: string; amount: number; created_at: string }> }
interface Props { userFetch: Fetcher; notify: (text: string, type?: 'success' | 'error' | 'warning') => void; onWalletChange: () => void | Promise<void> }

const COLORS = ['#d92d4b', '#f5a524', '#7c3aed', '#16a34a', '#2563eb', '#e11d8f', '#475569'];
const LABEL: Record<string, string> = { P8: '8', P18: '18', P38: '38', P88: '88', P188: '188', P588: '588', NONE: 'ขอบคุณ' };
const ERR: Record<string, string> = {
  NO_SPINS_LEFT: 'สิทธิ์หมุนวันนี้หมดแล้ว', WHEEL_DISABLED: 'กิจกรรมวงล้อปิดชั่วคราว', WHEEL_CHANNEL_ALREADY_CLAIMED: 'รับสิทธิ์ช่องทางนี้แล้ววันนี้',
  NO_SPINS_AVAILABLE: 'ยังไม่มีสิทธิ์ให้รับในช่องทางนี้', UNAUTHORIZED_USER: 'กรุณาเข้าสู่ระบบใหม่'
};
const CH_META: Record<Channel['channel'], { title: string; icon: string; hint: (c: Channel, lvl: number) => string }> = {
  VIP: { title: 'สิทธิ์ตามระดับ VIP', icon: '👑', hint: (_c, lvl) => `VIP${lvl} รับ ${lvl + 1} สิทธิ์ต่อวัน` },
  DEPOSIT: { title: 'ฝากเงินเมื่อวาน', icon: '💰', hint: (c) => `ยอดฝากเมื่อวาน ฿${c.basis.toLocaleString()} · ทุก ฿${c.unit} = 1 สิทธิ์` },
  TURNOVER: { title: 'ยอดเดิมพันเมื่อวาน', icon: '🎰', hint: (c) => `ยอดเดิมพันเมื่อวาน ฿${c.basis.toLocaleString()} · ทุก ฿${c.unit.toLocaleString()} = 1 สิทธิ์` }
};

export const WheelPage: React.FC<Props> = ({ userFetch, notify, onWalletChange }) => {
  const [state, setState] = useState<WheelState | null>(null);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<{ amount: number; key: string } | null>(null);
  const [busy, setBusy] = useState('');
  const tickTimer = useRef<number | null>(null);

  const load = useCallback(async () => {
    const r = await userFetch('/api/user/wheel');
    if (r.ok) setState(await r.json());
  }, [userFetch]);
  useEffect(() => { void load(); return () => { if (tickTimer.current) window.clearTimeout(tickTimer.current); }; }, [load]);

  const prizes = state?.prizes?.length ? state.prizes : ['P8', 'P18', 'P38', 'P88', 'P188', 'P588', 'NONE'].map((k) => ({ prize_key: k, amount: 0 }));
  const seg = 360 / prizes.length;

  const claim = async (channel: string) => {
    setBusy(channel); sfx.tap();
    try {
      const r = await userFetch('/api/user/wheel/claim', { method: 'POST', body: JSON.stringify({ channel }) });
      const d = await r.json();
      if (!r.ok) { notify(ERR[d.error] || 'รับสิทธิ์ไม่สำเร็จ', 'error'); return; }
      sfx.coin(); notify(`รับสิทธิ์หมุนวงล้อ ${d.spins} ครั้งแล้ว`, 'success'); await load();
    } finally { setBusy(''); }
  };

  const scheduleTicks = (total: number) => {
    const start = performance.now();
    const step = () => {
      const t = (performance.now() - start) / total; if (t >= 1) return;
      sfx.tick();
      tickTimer.current = window.setTimeout(step, 45 + 330 * t * t);
    };
    step();
  };

  const spin = async () => {
    if (spinning || !state || state.spinsLeft <= 0) return;
    setSpinning(true); setResult(null);
    const r = await userFetch('/api/user/wheel/spin', { method: 'POST' });
    const d = await r.json();
    if (!r.ok) { setSpinning(false); notify(ERR[d.error] || 'หมุนวงล้อไม่สำเร็จ', 'error'); await load(); return; }
    const idx = Math.max(0, prizes.findIndex((p) => p.prize_key === d.prizeKey));
    const jitter = (Math.random() - 0.5) * seg * 0.6;
    const target = 360 * 6 + (360 - (idx * seg + seg / 2)) + jitter;
    const next = rotation - (rotation % 360) + target;
    const DURATION = 5200;
    setRotation(next); scheduleTicks(DURATION);
    window.setTimeout(async () => {
      setSpinning(false); setResult({ amount: Number(d.amount), key: d.prizeKey });
      if (d.amount > 0) (d.amount >= 188 ? sfx.bigWin : sfx.win)(); else sfx.lose();
      await onWalletChange(); await load();
    }, DURATION + 150);
  };

  const R = 150; const cx = 160; const cy = 160;
  const polar = (deg: number, rad: number) => { const a = ((deg - 90) * Math.PI) / 180; return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)]; };

  return (
    <section className="bw-wheel-page">
      <div className="bw-wheel-hero">
        <div className="bw-wheel-title">วงล้อนำโชค</div>
        <div className="bw-wheel-sub">รางวัลสูงสุด ฿588 · เข้ากระเป๋าเงินทันที</div>
      </div>

      <div className="bw-wheel-stage">
        <div className="bw-wheel-lights">{Array.from({ length: 24 }).map((_, i) => <i key={i} style={{ ['--a' as string]: `${i * 15}deg`, animationDelay: `${(i % 2) * 0.4}s` }} />)}</div>
        <div className="bw-wheel-pointer" />
        <svg viewBox="0 0 320 320" className="bw-wheel-svg" style={{ transform: `rotate(${rotation}deg)`, transition: spinning ? 'transform 5.2s cubic-bezier(.12,.67,.1,1)' : 'none' }} aria-label="วงล้อนำโชค">
          <defs><radialGradient id="hub" cx="50%" cy="40%"><stop offset="0%" stopColor="#fff3c4" /><stop offset="100%" stopColor="#c8901f" /></radialGradient></defs>
          {prizes.map((p, i) => {
            const a0 = i * seg; const a1 = (i + 1) * seg; const [x0, y0] = polar(a0, R); const [x1, y1] = polar(a1, R);
            const [tx, ty] = polar(a0 + seg / 2, R * 0.66); const none = p.prize_key === 'NONE';
            return (
              <g key={p.prize_key}>
                <path d={`M${cx},${cy} L${x0},${y0} A${R},${R} 0 0 1 ${x1},${y1} Z`} fill={COLORS[i % COLORS.length]} stroke="#fff3c4" strokeWidth="2" />
                <text x={tx} y={ty} fill="#fff" fontWeight="900" fontSize={none ? 13 : 22} textAnchor="middle" dominantBaseline="middle" transform={`rotate(${a0 + seg / 2} ${tx} ${ty})`} style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,.35)', strokeWidth: 3 }}>
                  {none ? 'ขอบคุณ' : `฿${LABEL[p.prize_key]}`}
                </text>
              </g>
            );
          })}
          <circle cx={cx} cy={cy} r="34" fill="url(#hub)" stroke="#fff3c4" strokeWidth="3" />
        </svg>
        <button type="button" className="bw-wheel-go" disabled={spinning || !state || state.spinsLeft <= 0 || !state.enabled} onClick={() => void spin()}>
          {spinning ? '…' : 'หมุน'}
        </button>
      </div>

      <div className="bw-wheel-left">สิทธิ์ที่เหลือวันนี้ <b>{state?.spinsLeft ?? 0}</b> ครั้ง</div>
      {state && !state.enabled && <div className="bw-wheel-off">กิจกรรมวงล้อปิดชั่วคราว</div>}

      <div className="bw-wheel-channels">
        {state?.channels.map((c) => (
          <div key={c.channel} className={`bw-channel ${c.claimed ? 'done' : ''}`}>
            <div className="bw-channel-icon">{CH_META[c.channel].icon}</div>
            <div className="bw-channel-body">
              <div className="bw-channel-title">{CH_META[c.channel].title}</div>
              <div className="bw-channel-hint">{CH_META[c.channel].hint(c, state.vipLevel)}</div>
            </div>
            <button type="button" disabled={c.claimed || c.spins <= 0 || busy === c.channel || !state.enabled} onClick={() => void claim(c.channel)} className="bw-gold-btn small">
              {c.claimed ? `รับแล้ว ${c.claimedSpins}` : c.spins > 0 ? `รับ ${c.spins} สิทธิ์` : 'ยังไม่มีสิทธิ์'}
            </button>
          </div>
        ))}
      </div>
      <div className="bw-wheel-rules">
        <b>กติกา</b>
        <ol>
          <li>สิทธิ์ที่รับแล้วใช้ได้ภายในวันนั้น (เวลาไทย) และจะรีเซ็ตเวลา 00:00 น.</li>
          <li>ฝากเงินเมื่อวานครบ ฿400 = 1 สิทธิ์ · ยอดเดิมพันเมื่อวานครบ ฿3,000 = 1 สิทธิ์</li>
          <li>VIP0 ได้ 1 สิทธิ์/วัน, VIP1 ได้ 2 สิทธิ์ ... VIP5 ได้ 6 สิทธิ์/วัน</li>
          <li>ระดับ VIP ที่สูงขึ้นมีโอกาสได้รางวัลมากขึ้น เงินรางวัลเข้ากระเป๋าทันที</li>
        </ol>
      </div>
      {state && state.history.length > 0 && (
        <div className="bw-wheel-history"><b>ประวัติล่าสุด</b>
          {state.history.slice(0, 8).map((h) => <div key={h.id}><span>{h.day_bkk}</span><span>{h.amount > 0 ? `+฿${Number(h.amount).toFixed(2)}` : 'ขอบคุณที่ร่วมสนุก'}</span></div>)}
        </div>
      )}

      {result && (
        <div className="bw-modal-backdrop" role="dialog" aria-modal="true" onClick={() => setResult(null)}>
          <div className={`bw-win-card ${result.amount > 0 ? 'win' : 'lose'}`} onClick={(e) => e.stopPropagation()}>
            {result.amount > 0 && <div className="bw-confetti">{Array.from({ length: 28 }).map((_, i) => <i key={i} style={{ ['--i' as string]: i }} />)}</div>}
            <div className="bw-win-emoji">{result.amount > 0 ? '🎉' : '🍀'}</div>
            <div className="bw-win-head">{result.amount > 0 ? 'ยินดีด้วย!' : 'เสียดายจัง'}</div>
            <div className="bw-win-amount">{result.amount > 0 ? `฿${result.amount.toFixed(2)}` : 'ขอบคุณที่ร่วมสนุก'}</div>
            <div className="bw-win-sub">{result.amount > 0 ? 'เงินรางวัลเข้ากระเป๋าเงินของคุณแล้ว' : 'ลองใหม่อีกครั้งนะ โชคดีรออยู่'}</div>
            <button type="button" className="bw-gold-btn" onClick={() => setResult(null)}>ตกลง</button>
          </div>
        </div>
      )}
    </section>
  );
};
