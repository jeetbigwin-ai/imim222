import React, { useCallback, useEffect, useState } from 'react';
import { sfx } from '../lib/sfx';

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
interface Tier { min_loss: number; max_loss: number | null; rate_percent: number }
interface Rec { id: string; cycle_date: string; base_amount: number; reward_amount: number; status: string; claimed_at: string | null }
interface State { enabled: boolean; tiers: Tier[]; todayLoss: number; records: Rec[]; unclaimed: Rec[] }
interface Props { userFetch: Fetcher; notify: (t: string, k?: 'success' | 'error' | 'warning') => void; onWalletChange: () => void | Promise<void> }
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

function useCountdown() {
  const [s, setS] = useState('');
  useEffect(() => {
    const tick = () => {
      const now = new Date(Date.now() + 7 * 3600000); // Bangkok wall clock in UTC fields
      const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime();
      const h = Math.floor(next / 3600000), m = Math.floor((next % 3600000) / 60000), sec = Math.floor((next % 60000) / 1000);
      setS([h, m, sec].map((x) => String(x).padStart(2, '0')).join(':'));
    };
    tick(); const id = window.setInterval(tick, 1000); return () => window.clearInterval(id);
  }, []);
  return s;
}

export const RescuePage: React.FC<Props> = ({ userFetch, notify, onWalletChange }) => {
  const [st, setSt] = useState<State | null>(null);
  const [busy, setBusy] = useState('');
  const [won, setWon] = useState<number | null>(null);
  const countdown = useCountdown();
  const load = useCallback(async () => { const r = await userFetch('/api/user/rescue'); if (r.ok) setSt(await r.json()); }, [userFetch]);
  useEffect(() => { void load(); }, [load]);

  const claim = async (rec: Rec) => {
    setBusy(rec.id);
    try {
      const r = await userFetch(`/api/rewards/${rec.id}/claim`, { method: 'POST' }); const d = await r.json();
      if (!r.ok) { notify('รับเงินช่วยเหลือไม่สำเร็จ กรุณาลองใหม่', 'error'); return; }
      sfx.bigWin(); setWon(Number(d.claimedAmount)); await onWalletChange(); await load();
    } finally { setBusy(''); }
  };
  const rate = st?.tiers.slice().reverse().find((t) => (st?.todayLoss ?? 0) >= t.min_loss && (t.max_loss === null || st!.todayLoss <= t.max_loss))?.rate_percent ?? 0;
  const projected = Math.floor(((st?.todayLoss ?? 0) * rate) / 100 * 100) / 100;

  return (
    <section className="bw-rescue-page">
      <div className="bw-rescue-hero">
        <div className="bw-rescue-badge">🛟</div>
        <div>
          <div className="bw-rescue-title">เงินช่วยเหลือขาดทุน</div>
          <div className="bw-rescue-sub">ขาดทุนวันนี้ รับเงินคืนทุกเที่ยงคืน</div>
        </div>
        <div className="bw-rescue-count"><span>แจกในอีก</span><b>{countdown}</b></div>
      </div>

      {st && !st.enabled && <div className="bw-wheel-off">กิจกรรมปิดชั่วคราว</div>}

      {st && st.unclaimed.length > 0 && (
        <div className="bw-rescue-claim-list">
          {st.unclaimed.map((u) => (
            <div key={u.id} className="bw-rescue-claim">
              <div><div className="k">เงินช่วยเหลือของวันที่ {u.cycle_date}</div><div className="v">฿{fmt(u.reward_amount)}</div><div className="s">ยอดขาดทุน ฿{fmt(u.base_amount)}</div></div>
              <button type="button" className="bw-gold-btn pulse" disabled={busy === u.id} onClick={() => void claim(u)}>รับทันที</button>
            </div>
          ))}
        </div>
      )}

      <div className="bw-card">
        <div className="bw-card-h">ขาดทุนวันนี้ (ยังไม่สิ้นสุดวัน)</div>
        <div className="bw-rescue-today"><b>฿{fmt(st?.todayLoss ?? 0)}</b><span>{rate > 0 ? `อัตราปัจจุบัน ${rate}% ≈ ฿${fmt(projected)}` : 'ยังไม่ถึงเกณฑ์ขั้นต่ำ'}</span></div>
        <div className="bw-rescue-note">ระบบคำนวณจากยอดขาดทุนสุทธิของเกมทั้งหมด และโอนให้อัตโนมัติเวลา 00:00 น. (เวลาไทย) ของวันถัดไป</div>
      </div>

      <div className="bw-card">
        <div className="bw-card-h">อัตราเงินช่วยเหลือ 5 ขั้น</div>
        <div className="bw-tier-table">
          <div className="bw-tier-row head"><span>ขาดทุนต่อวัน</span><span>อัตรา</span></div>
          {st?.tiers.map((t, i) => (
            <div key={i} className={`bw-tier-row ${rate === t.rate_percent && (st.todayLoss >= t.min_loss) ? 'on' : ''}`}>
              <span>{t.max_loss === null ? `฿${fmt(t.min_loss)} ขึ้นไป` : `฿${fmt(t.min_loss)} – ฿${fmt(t.max_loss)}`}</span><b>{t.rate_percent}%</b>
            </div>
          ))}
        </div>
      </div>

      <div className="bw-card">
        <div className="bw-card-h">ประวัติ</div>
        {st && st.records.length === 0 && <div className="bw-empty">ยังไม่มีประวัติ</div>}
        {st?.records.map((r) => (
          <div key={r.id} className="bw-hist-row"><span>{r.cycle_date}</span><span>฿{fmt(r.reward_amount)}</span><em className={r.status === 'CLAIMED' ? 'ok' : 'wait'}>{r.status === 'CLAIMED' ? 'รับแล้ว' : 'รอรับ'}</em></div>
        ))}
      </div>

      {won !== null && (
        <div className="bw-modal-backdrop" onClick={() => setWon(null)}>
          <div className="bw-win-card win" onClick={(e) => e.stopPropagation()}>
            <div className="bw-confetti">{Array.from({ length: 28 }).map((_, i) => <i key={i} style={{ ['--i' as string]: i }} />)}</div>
            <div className="bw-win-emoji">💸</div><div className="bw-win-head">รับเงินช่วยเหลือสำเร็จ</div>
            <div className="bw-win-amount">฿{won.toFixed(2)}</div><div className="bw-win-sub">เข้ากระเป๋าเงินของคุณแล้ว</div>
            <button type="button" className="bw-gold-btn" onClick={() => setWon(null)}>ตกลง</button>
          </div>
        </div>
      )}
    </section>
  );
};

/** Full-screen animated notice shown once when yesterday's rescue money has been dispatched. */
export const RescuePopup: React.FC<{ amount: number; cycleDate: string; onGo: () => void; onClose: () => void }> = ({ amount, cycleDate, onGo, onClose }) => {
  useEffect(() => { sfx.alert(); const t = window.setTimeout(() => sfx.coin(), 500); return () => window.clearTimeout(t); }, []);
  return (
    <div className="bw-modal-backdrop" role="dialog" aria-modal="true" aria-label="เงินช่วยเหลือขาดทุนมาถึงแล้ว">
      <div className="bw-rescue-popup">
        <div className="bw-coins">{Array.from({ length: 18 }).map((_, i) => <i key={i} style={{ ['--i' as string]: i }}>🪙</i>)}</div>
        <div className="bw-rescue-ring"><span>🛟</span></div>
        <div className="bw-rescue-pop-h">เงินช่วยเหลือขาดทุนมาถึงแล้ว!</div>
        <div className="bw-rescue-pop-amt">฿{amount.toFixed(2)}</div>
        <div className="bw-rescue-pop-s">ของวันที่ {cycleDate} · กดรับได้ทันที</div>
        <button type="button" className="bw-gold-btn pulse" onClick={onGo}>ไปรับเงินเลย</button>
        <button type="button" className="bw-ghost-btn" onClick={onClose}>ไว้ทีหลัง</button>
      </div>
    </div>
  );
};
