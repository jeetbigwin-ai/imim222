import React, { useCallback, useEffect, useState } from 'react';
import { sfx } from '../lib/sfx';

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
interface Lv { level: number; title: string; required_turnover: number; weekly_bonus: number; daily_spins: number }
interface Info { level: number; turnover: number; levels: Lv[]; current: Lv; next: Lv | null; weekKey: string; weeklyEnabled: boolean; weeklyClaimed: boolean; weeklyAmount: number; history: Array<{ week_key: string; vip_level: number; amount: number; claimed_at: string }> }
interface Props { userFetch: Fetcher; notify: (t: string, k?: 'success' | 'error' | 'warning') => void; onWalletChange: () => void | Promise<void>; goWheel: () => void }
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 });

export const VipPage: React.FC<Props> = ({ userFetch, notify, onWalletChange, goWheel }) => {
  const [info, setInfo] = useState<Info | null>(null);
  const [busy, setBusy] = useState(false);
  const [won, setWon] = useState<number | null>(null);
  const load = useCallback(async () => { const r = await userFetch('/api/user/vip'); if (r.ok) setInfo(await r.json()); }, [userFetch]);
  useEffect(() => { void load(); }, [load]);
  if (!info) return <section className="bw-card"><div className="bw-empty">กำลังโหลด…</div></section>;
  const pct = info.next ? Math.min(100, (info.turnover / info.next.required_turnover) * 100) : 100;
  const claim = async () => {
    setBusy(true);
    try {
      const r = await userFetch('/api/user/vip/weekly/claim', { method: 'POST' }); const d = await r.json();
      if (!r.ok) { notify(d.error === 'VIP_WEEKLY_ALREADY_CLAIMED' ? 'สัปดาห์นี้รับแล้ว' : d.error === 'VIP_LEVEL_TOO_LOW' ? 'ต้องเป็น VIP1 ขึ้นไป' : 'รับไม่สำเร็จ', 'error'); return; }
      sfx.bigWin(); setWon(Number(d.amount)); await onWalletChange(); await load();
    } finally { setBusy(false); }
  };
  return (
    <section className="bw-vip-page">
      <img className="bw-vip-hero-banner" src="/assets/banners/banner-vip.svg" alt="CHANAD VIP Club" />
      <div className={`bw-vip-card lv${info.level}`}>
        <img className="bw-vip-crown" src={`/assets/vip/vip-${String(info.level).padStart(2, '0')}.svg`} alt={`VIP ${info.level} badge`} />
        <div className="bw-vip-level">VIP{info.level}</div>
        <div className="bw-vip-sub">ยอดเดิมพันสะสม ฿{fmt(info.turnover)}</div>
        {info.next ? (<>
          <div className="bw-vip-bar"><span style={{ width: `${pct}%` }} /></div>
          <div className="bw-vip-next">อีก ฿{fmt(Math.max(0, info.next.required_turnover - info.turnover))} เพื่อเลื่อนเป็น VIP{info.next.level}</div>
        </>) : <div className="bw-vip-next">คุณอยู่ระดับสูงสุดแล้ว</div>}
      </div>

      <div className="bw-card bw-weekly">
        <div className="bw-card-h">ซองแดงประจำสัปดาห์</div>
        <div className="bw-weekly-body">
          <div className="bw-weekly-env">🧧</div>
          <div><div className="bw-weekly-amt">฿{fmt(info.weeklyAmount)}</div><div className="bw-weekly-s">{info.level < 1 ? 'เลื่อนเป็น VIP1 เพื่อรับซองแดงรายสัปดาห์' : info.weeklyClaimed ? 'สัปดาห์นี้รับแล้ว · รอสัปดาห์หน้า (จันทร์ 00:00)' : `สัปดาห์ ${info.weekKey} พร้อมรับ`}</div></div>
          <button type="button" className={`bw-gold-btn ${!info.weeklyClaimed && info.level >= 1 ? 'pulse' : ''}`} disabled={busy || info.weeklyClaimed || info.level < 1 || !info.weeklyEnabled} onClick={() => void claim()}>{info.weeklyClaimed ? 'รับแล้ว' : 'รับซองแดง'}</button>
        </div>
      </div>

      <div className="bw-card">
        <div className="bw-card-h">สิทธิ์ของแต่ละระดับ</div>
        <div className="bw-vip-note">สิทธิ์ VIP มี 2 อย่างเท่านั้น: ซองแดงรายสัปดาห์ และจำนวนสิทธิ์หมุนวงล้อรายวัน</div>
        <div className="bw-vip-table">
          <div className="r h"><span>ระดับ</span><span>ยอดเดิมพันสะสม</span><span>ซองแดง/สัปดาห์</span><span>วงล้อ/วัน</span></div>
          {info.levels.map((l) => (
            <div key={l.level} className={`r ${l.level === info.level ? 'on' : ''}`}><span>VIP{l.level}</span><span>฿{fmt(l.required_turnover)}</span><span>{l.weekly_bonus > 0 ? `฿${fmt(l.weekly_bonus)}` : '–'}</span><span>{l.daily_spins} ครั้ง</span></div>
          ))}
        </div>
        <button type="button" className="bw-gold-btn" style={{ marginTop: 12, width: '100%' }} onClick={goWheel}>ไปหมุนวงล้อ</button>
      </div>

      {info.history.length > 0 && <div className="bw-card"><div className="bw-card-h">ประวัติซองแดง</div>{info.history.map((h) => <div key={h.week_key} className="bw-hist-row"><span>{h.week_key}</span><span>VIP{h.vip_level}</span><span>฿{fmt(h.amount)}</span></div>)}</div>}

      {won !== null && (
        <div className="bw-modal-backdrop" onClick={() => setWon(null)}>
          <div className="bw-win-card win" onClick={(e) => e.stopPropagation()}>
            <div className="bw-confetti">{Array.from({ length: 28 }).map((_, i) => <i key={i} style={{ ['--i' as string]: i }} />)}</div>
            <div className="bw-win-emoji">🧧</div><div className="bw-win-head">รับซองแดงสำเร็จ</div>
            <div className="bw-win-amount">฿{won.toFixed(2)}</div><div className="bw-win-sub">เข้ากระเป๋าเงินของคุณแล้ว</div>
            <button type="button" className="bw-gold-btn" onClick={() => setWon(null)}>ตกลง</button>
          </div>
        </div>
      )}
    </section>
  );
};
