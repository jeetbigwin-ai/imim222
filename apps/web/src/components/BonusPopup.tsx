import React, { useEffect } from 'react';
import { sfx } from '../lib/sfx';

/** Free-bonus / cashback claim popup — resort-themed gift reveal. */
export const BonusPopup: React.FC<{ amount: number; onClose: () => void }> = ({ amount, onClose }) => {
  useEffect(() => { sfx.tap(); }, []);
  return (
    <div className="rz-pop-backdrop" role="dialog" aria-modal="true" aria-label="โบนัส">
      <div className="rz-pop">
        <button type="button" className="rz-pop-x" aria-label="ปิด" onClick={onClose}>×</button>
        <div className="rz-gift" aria-hidden="true"><i className="rz-gift-lid" /><i className="rz-gift-box" /><i className="rz-gift-rib" /></div>
        <div className="rz-pop-card">
          <div className="rz-pop-t">ขอแสดงความยินดี</div>
          <div className="rz-pop-amt">฿{amount.toFixed(2)}</div>
          <div className="rz-pop-s">เงินคืนเข้ากระเป๋าของคุณแล้ว</div>
        </div>
        <button type="button" className="rz-pop-btn" onClick={onClose}>รับทันที</button>
      </div>
    </div>
  );
};
