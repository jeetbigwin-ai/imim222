import React, { useEffect, useRef, useState } from 'react';
import { HubIcon } from './ProfileHub';

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
interface Overview { score: number; level: 'HIGH' | 'MEDIUM' | 'LOW'; flags: Record<string, boolean>; lastLoginAt: string | null }
const LEVEL: Record<string, string> = { HIGH: 'สูง', MEDIUM: 'กลาง', LOW: 'ต่ำ' };
const Bolt: React.FC<{ on: boolean }> = ({ on }) => (
  <svg viewBox="0 0 24 32" width="22" height="30" className={`rz-bolt${on ? ' on' : ''}`} aria-hidden="true"><path d="M14 1 3 18h7l-2 13 13-19h-8Z" /></svg>
);

/** Account-security score: ring sweeps 0→100, then settles on the real score; bolts light up in sequence. */
export const SecurityScore: React.FC<{ userFetch: Fetcher; onNav: (target: string) => void; onLogout: () => void }> = ({ userFetch, onNav, onLogout }) => {
  const [ov, setOv] = useState<Overview | null>(null);
  const [shown, setShown] = useState(0);
  const [lit, setLit] = useState(0);
  const raf = useRef(0);

  useEffect(() => { let on = true; void (async () => { try { const r = await userFetch('/api/user/security/overview'); if (r.ok && on) setOv(await r.json()); } catch { /* keep empty */ } })(); return () => { on = false; }; }, [userFetch]);

  useEffect(() => {
    if (!ov) return;
    const target = ov.score;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setShown(target); setLit(Math.ceil(target / 20)); return; }
    const up = 900, down = 700, t0 = performance.now();
    const ease = (x: number) => 1 - Math.pow(1 - x, 3);
    const tick = (now: number) => {
      const t = now - t0;
      if (t < up) setShown(Math.round(ease(t / up) * 100));
      else if (t < up + down) setShown(Math.round(100 - ease((t - up) / down) * (100 - target)));
      else { setShown(target); return; }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    const want = Math.ceil(target / 20); const timers: number[] = [];
    for (let i = 1; i <= want; i++) timers.push(window.setTimeout(() => setLit(i), 260 * i));
    return () => { cancelAnimationFrame(raf.current); timers.forEach(clearTimeout); };
  }, [ov]);

  const R = 52, C = 2 * Math.PI * R;
  const f = ov?.flags || {};
  const rows: Array<{ key: string; icon: string; title: string; desc: string; done: boolean; act: () => void }> = [
    { key: 'profile', icon: 'profile-edit', title: 'ข้อมูลของฉัน', desc: 'รบกวนกรอกข้อมูลส่วนตัวให้ครบถ้วน', done: Boolean(f.profile), act: () => onNav('profile-edit') },
    { key: 'loginPassword', icon: 'security', title: 'เปลี่ยนรหัสผ่านใหม่', desc: 'แนะนำประกอบด้วยตัวอักษรและตัวเลข', done: Boolean(f.loginPassword), act: () => onNav('#sec-login-pwd') },
    { key: 'tradePin', icon: 'wallet', title: 'รหัสผ่านถอนเงิน', desc: 'ตั้งรหัสถอนเพื่อเพิ่มความปลอดภัยในการดำเนินงานกองทุน', done: Boolean(f.tradePin), act: () => onNav('#sec-trade-pin') },
    { key: 'bankCard', icon: 'bank-cards', title: 'เพิ่มบัญชีธนาคาร', desc: 'กรุณาใช้บัญชีธนาคารที่ใช้งานจริง', done: Boolean(f.bankCard), act: () => onNav('bank-cards') },
    { key: 'recovery', icon: 'notifications', title: 'อีเมล / Telegram กู้คืนบัญชี', desc: 'ผูกอย่างน้อยหนึ่งช่องทางเพื่อกู้คืนบัญชี', done: Boolean(f.recovery), act: () => onNav('#sec-recovery') }
  ];
  return (
    <div className="rz-sec">
      <div className="rz-sec-card">
        <div className="rz-ring">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <defs><linearGradient id="rzg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3fb7a8" /><stop offset="1" stopColor="#0e7c86" /></linearGradient></defs>
            <circle cx="60" cy="60" r={R} className="rz-ring-bg" />
            <circle cx="60" cy="60" r={R} className="rz-ring-fg" strokeDasharray={C} strokeDashoffset={C * (1 - shown / 100)} transform="rotate(-90 60 60)" />
          </svg>
          <b>{shown}<small>%</small></b>
        </div>
        <div className="rz-sec-info">
          <div className="rz-sec-lv">คะแนนความปลอดภัยบัญชี: <em>{ov ? LEVEL[ov.level] : '…'}</em></div>
          <div className="rz-bolts">{[1, 2, 3, 4, 5].map((i) => <Bolt key={i} on={i <= lit} />)}</div>
          <div className="rz-sec-meta">เวลาที่ล็อกอินครั้งก่อน: {ov?.lastLoginAt ? new Date(ov.lastLoginAt).toLocaleString('th-TH') : '—'}</div>
        </div>
        <i className="rz-sec-wave" aria-hidden="true" />
      </div>
      <div className="rz-sec-list">
        {rows.map((r) => (
          <button key={r.key} type="button" className="rz-sec-row" onClick={r.act}>
            <span className="rz-sec-ico"><HubIcon name={r.icon} /></span>
            <span className="rz-sec-tx"><b>{r.title}{r.done && <i className="rz-ok" aria-label="เสร็จสมบูรณ์">✓</i>}</b><small>{r.desc}</small></span>
            <span className="rz-chev" aria-hidden="true">›</span>
          </button>
        ))}
        <button type="button" className="rz-sec-row" onClick={onLogout}>
          <span className="rz-sec-ico"><HubIcon name="logout" /></span>
          <span className="rz-sec-tx"><b>ออกจากระบบ</b><small>ออกจากระบบอย่างปลอดภัย</small></span>
        </button>
      </div>
    </div>
  );
};
