import React, { useCallback, useEffect, useState } from 'react';
import { thaiError } from '../lib/errors';

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
type Info = { enabled: boolean; code?: string; invitees?: number; commissionTotal?: number; commissionCount?: number; hasInviter?: boolean; recent?: Array<{ day_bkk: string; amount: number }> };

export const ReferralPage: React.FC<{ userFetch: Fetcher; notify: (m: string, t?: 'success' | 'error') => void }> = ({ userFetch, notify }) => {
  const [info, setInfo] = useState<Info | null>(null); const [loading, setLoading] = useState(true); const [failed, setFailed] = useState(false); const [code, setCode] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setFailed(false);
    try { const r = await userFetch('/api/user/referral'); if (!r.ok) throw new Error(String(r.status)); setInfo(await r.json()); } catch { setFailed(true); } finally { setLoading(false); }
  }, [userFetch]);
  useEffect(() => { void load(); }, [load]);
  if (loading) return <section className="ui-card"><div className="bw-skeleton" style={{ height: 120 }} /></section>;
  if (failed || !info) return <section className="ui-card"><p>โหลดข้อมูลไม่สำเร็จ</p><button className="ui-btn" onClick={() => void load()}>ลองใหม่</button></section>;
  if (!info.enabled) return <section className="ui-card"><h2 style={{ margin: '0 0 8px', fontSize: 16 }}>เชิญเพื่อน</h2><p style={{ color: '#9aa0aa' }}>ระบบเชิญเพื่อนยังไม่เปิดให้บริการ</p></section>;
  const copy = async () => { try { await navigator.clipboard.writeText(info.code || ''); notify('คัดลอกรหัสเชิญแล้ว', 'success'); } catch { notify('คัดลอกไม่สำเร็จ', 'error'); } };
  const bind = async () => {
    const r = await userFetch('/api/user/referral/bind', { method: 'POST', body: JSON.stringify({ code: code.trim().toUpperCase() }) }); const d = await r.json().catch(() => ({}));
    if (!r.ok) { notify(thaiError(d.error), 'error'); return; } notify('ผูกรหัสเชิญสำเร็จ', 'success'); setCode(''); void load();
  };
  return (
    <section className="ui-card">
      <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>เชิญเพื่อน รับค่าคอมมิชชั่น</h2>
      <div className="bw-refcode"><small>รหัสเชิญของคุณ</small><b>{info.code}</b><button className="ui-btn" onClick={() => void copy()}>คัดลอก</button></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, margin: '12px 0' }}>
        <div className="ui-card" style={{ margin: 0 }}><small>เพื่อนที่เชิญ</small><div style={{ fontSize: 22, fontWeight: 800 }}>{info.invitees}</div></div>
        <div className="ui-card" style={{ margin: 0 }}><small>คอมมิชชั่นสะสม</small><div style={{ fontSize: 22, fontWeight: 800 }}>฿{Number(info.commissionTotal || 0).toFixed(2)}</div></div>
      </div>
      {!info.hasInviter && <div style={{ display: 'flex', gap: 8 }}><input className="ui-input" value={code} maxLength={8} placeholder="กรอกรหัสเชิญของเพื่อน" onChange={(e) => setCode(e.target.value.toUpperCase())} /><button className="ui-btn" disabled={code.trim().length !== 8} onClick={() => void bind()}>ผูกรหัส</button></div>}
      {(info.recent || []).length > 0 && <div style={{ marginTop: 12 }}>{info.recent!.map((x) => <div key={x.day_bkk} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid #ffffff14' }}><span>{x.day_bkk}</span><b>+฿{Number(x.amount).toFixed(2)}</b></div>)}</div>}
    </section>
  );
};
