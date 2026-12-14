import React, { useEffect, useRef, useState } from 'react';
import { sfx } from '../lib/sfx';

export interface LoginAnnouncement {
  id: string;
  title_th?: string;
  body_th?: string;
  banner_asset?: string | null;
  login_popup?: number;
  announcement_number?: string;
}

export const LoginAnnouncementPopup: React.FC<{ item: LoginAnnouncement; onClose: (doNotShowAgain: boolean) => void }> = ({ item, onClose }) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [suppress, setSuppress] = useState(false);
  useEffect(() => { sfx.tap(); closeRef.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className="bw-modal-backdrop" role="dialog" aria-modal="true" aria-label="Announcement">
      <div className="bw-ann-popup bw-ann-image-only">
        {item.banner_asset ? <img className="bw-ann-banner" src={item.banner_asset} alt="" decoding="async" /> : <div className="bw-ann-image-missing">รูปประกาศรอการตั้งค่าจากผู้ดูแลระบบ</div>}
        <div className="bw-ann-actions">
          <label className="bw-ann-suppress"><input type="checkbox" checked={suppress} onChange={(e) => setSuppress(e.target.checked)} />以后不显示此公告</label>
          <button ref={closeRef} type="button" className="bw-gold-btn" onClick={() => onClose(suppress)}>确认</button>
        </div>
      </div>
    </div>
  );
};
