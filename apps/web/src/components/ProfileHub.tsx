import React from 'react';

const P: Record<string, React.ReactNode> = {
  rewards: <><path d="M8 4h8v5a4 4 0 0 1-8 0Z"/><path d="M8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M9 20h6M10 17h4"/></>,
  checkin: <><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16M9 15l2 2 4-4"/></>,
  wheel: <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1.6"/><path d="M12 4v16M4 12h16M6.3 6.3l11.4 11.4M17.7 6.3 6.3 17.7"/></>,
  rebate: <><ellipse cx="12" cy="7" rx="6" ry="3"/><path d="M6 7v5c0 1.7 2.7 3 6 3s6-1.3 6-3V7M6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5"/></>,
  deposit: <><path d="M12 4v9M8.5 9.5 12 13l3.5-3.5M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/></>,
  withdraw: <><path d="M12 14V5M8.5 8.5 12 5l3.5 3.5M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/></>,
  transactions: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2Z"/><path d="M9 8h6M9 12h6"/></>,
  wallet: <><path d="M3 7h15a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3Z"/><path d="M3 7l12-3v3M17 13.5h2"/></>,
  'bank-cards': <><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10.5h18M7 15h4"/></>,
  security: <><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6Z"/><path d="m9 12 2 2 4-4"/></>,
  vip: <><path d="m4 8 4 4 4-6 4 6 4-4-2 10H6Z"/><path d="M6 21h12"/></>,
  referral: <><circle cx="10" cy="8" r="3.5"/><path d="M3.5 20a6.5 6.5 0 0 1 13 0M18 8v6M15 11h6"/></>,
  notifications: <><path d="M4 5h16v11H9l-4 4v-4H4Z"/><path d="M8 9.5h8M8 12.5h5"/></>,
  support: <><path d="M4 13v-1a8 8 0 0 1 16 0v1"/><rect x="3" y="13" width="4" height="6" rx="1.5"/><rect x="17" y="13" width="4" height="6" rx="1.5"/><path d="M19 19v1a2 2 0 0 1-2 2h-4"/></>,
  'profile-edit': <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  logout: <><path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M15 8l4 4-4 4M19 12H9"/></>
};
export const HubIcon: React.FC<{ name: string }> = ({ name }) => (
  <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[name]}</svg>
);

const ITEMS: Array<[string, string]> = [
  ['rewards', 'รางวัลของฉัน'], ['checkin', 'เช็กอิน'], ['wheel', 'วงล้อนำโชค'], ['rebate', 'เงินคืน'],
  ['deposit', 'ฝากเงิน'], ['withdraw', 'ถอนเงิน'], ['transactions', 'ประวัติธุรกรรม'], ['wallet', 'กระเป๋าเงิน'],
  ['bank-cards', 'บัญชีธนาคาร'], ['security', 'ความปลอดภัยของบัญชี'], ['vip', 'ศูนย์ VIP'], ['referral', 'ชวนเพื่อน'],
  ['notifications', 'ข้อความ'], ['support', 'แอดมินออนไลน์'], ['profile-edit', 'บัญชีของฉัน'], ['logout', 'ออกจากระบบ']
];

interface Props {
  profile: Record<string, unknown>; vipLevel: number | string; balance: string; unread: number;
  onNav: (page: string) => void; onAvatar: () => void; onRefresh: () => void; onLogout: () => void;
}
/** Member center: avatar card + icon-and-label grid (drawn line icons, no external assets). */
export const ProfileHub: React.FC<Props> = ({ profile, vipLevel, balance, unread, onNav, onAvatar, onRefresh, onLogout }) => (
  <section className="rz-hub">
    <div className="rz-hub-card">
      <img className="rz-hub-palm" src="/assets/island/palm.svg" alt="" aria-hidden="true" />
      <div className="rz-hub-top">
        <button type="button" className="rz-hub-avatar" onClick={onAvatar} aria-label="เปลี่ยนรูปโปรไฟล์">
          <img decoding="async" src={String(profile.avatar_url || '/assets/avatars/avatar-01.svg')} alt="" width={68} height={68} />
        </button>
        <div className="rz-hub-id">
          <b>{String(profile.username || '')}</b>
          <span>ชื่อเล่น: {String(profile.nickname || '')} <button type="button" className="rz-hub-pen" onClick={() => onNav('profile-edit')} aria-label="แก้ไขข้อมูล">✎</button></span>
          <span className="rz-hub-vip">VIP {vipLevel}</span>
        </div>
      </div>
      <div className="rz-hub-bal"><strong>฿ {balance}</strong><button type="button" className="rz-hub-refresh" onClick={onRefresh} aria-label="รีเฟรชยอดเงิน">↻</button></div>
      <div className="rz-hub-pills">
        <button type="button" onClick={() => onNav('deposit')}>ฝาก</button>
        <button type="button" onClick={() => onNav('withdraw')}>ถอน</button>
        <button type="button" onClick={() => onNav('bank-cards')}>บัญชีธนาคาร</button>
      </div>
    </div>
    <div className="rz-hub-title"><span>ศูนย์บริการสมาชิก</span><i /></div>
    <div className="rz-hub-grid">
      {ITEMS.map(([k, label]) => (
        <button key={k} type="button" className="rz-hub-item" onClick={() => (k === 'logout' ? onLogout() : onNav(k))}>
          <span className="rz-hub-ico"><HubIcon name={k} />{k === 'notifications' && unread > 0 && <em>{unread > 99 ? '99+' : unread}</em>}</span>
          <span className="rz-hub-lb">{label}</span>
        </button>
      ))}
    </div>
  </section>
);
