import React, { useEffect, useState } from 'react';
import { useMiniBusy } from '../lib/busy';

/** Small loader (reference video): dark translucent block + thin ring. For in-page actions such as check-in or claiming. */
export const MiniLoading: React.FC<{ text?: string }> = ({ text = 'กำลังดาวน์โหลด' }) => {
  const busy = useMiniBusy();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!busy) { setShow(false); return; }
    const t = window.setTimeout(() => setShow(true), 160); // avoid flicker on instant calls
    return () => window.clearTimeout(t);
  }, [busy]);
  if (!show) return null;
  return (
    <div className="rz-mini" role="status" aria-live="polite" aria-busy="true">
      <div className="rz-mini-box"><span className="rz-mini-ring" /><span>{text}</span></div>
    </div>
  );
};
