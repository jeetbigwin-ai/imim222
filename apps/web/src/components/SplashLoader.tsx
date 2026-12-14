import React from 'react';
interface Props { visible: boolean; error?: string | null; onRetry?: () => void; text?: string }
/** Big loader: full-screen Thai-island scene. For login, crash recovery, entering a game, logout. */
export const SplashLoader: React.FC<Props> = ({ visible, error, onRetry, text }) => {
  if (!visible && !error) return null;
  return (
    <div className="bw-splash rz-splash" role="status" aria-live="polite" aria-busy={!error}>
      <div className="rz-sun" aria-hidden="true" />
      <img className="rz-splash-palm" src="/assets/island/palm.svg" alt="" aria-hidden="true" />
      <div className="bw-splash-crest">
        <span className="bw-splash-orbit bw-splash-orbit-one" />
        <span className="bw-splash-orbit bw-splash-orbit-two" />
        <img src="/assets/brand/chanad-c-orb.svg" alt="CHANAD" width={76} height={76} />
      </div>
      <div className="bw-splash-word">CHANAD</div>
      {error ? (
        <div className="bw-splash-error">
          <p>โหลดไม่สำเร็จ: {error}</p>
          {onRetry && <button className="bw-gold-btn" onClick={onRetry}>ลองอีกครั้ง</button>}
        </div>
      ) : <div className="bw-splash-text">{text || 'กำลังเตรียมประสบการณ์ของคุณ…'}</div>}
      <div className="rz-sea" aria-hidden="true">
        <img className="rz-boat" src="/assets/island/longtail.svg" alt="" />
        <i className="rz-wave w1" /><i className="rz-wave w2" />
      </div>
    </div>
  );
};
