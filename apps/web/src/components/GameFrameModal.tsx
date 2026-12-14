import React, { useEffect, useRef, useState } from 'react';
import { SplashLoader } from './SplashLoader';
import { attachGameSessionBridge } from '../services/gameHostBridge';

interface GameFrameModalProps {
  game: { code: string; name: string; entry_url: string };
  userToken: string;
  onClose: () => void;
}

export const GameFrameModal: React.FC<GameFrameModalProps> = ({ game, userToken, onClose }) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [status, setStatus] = useState('กำลังสร้างเซสชันเกมที่ปลอดภัย…');
  const [error, setError] = useState('');
  const [confirmExit, setConfirmExit] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setReady(true), 15000); return () => window.clearTimeout(t); }, []);

  useEffect(() => {
    let detach: (() => void) | undefined;
    let cancelled = false;
    const iframe = iframeRef.current;
    if (!iframe) return;
    const onGameClose = (event: MessageEvent) => {
      if (event.source === iframe.contentWindow && event.origin === 'null' && event.data?.type === 'BWIN999_GAME_CLOSE') {
        setConfirmExit(true);
      }
    };
    window.addEventListener('message', onGameClose);
    const onLoad = async () => {
      try {
        const closeBridge = await attachGameSessionBridge(game.code, userToken, iframe, setError);
        if (cancelled) { closeBridge(); return; }
        detach = closeBridge;
        setStatus('สร้างเซสชันที่ปลอดภัยแล้ว'); setReady(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'ไม่สามารถเริ่มเกมได้'); setReady(true);
      }
    };
    iframe.addEventListener('load', onLoad, { once: true });
    return () => { cancelled = true; iframe.removeEventListener('load', onLoad); window.removeEventListener('message', onGameClose); detach?.(); };
  }, [game.code, userToken]);

  const confirmClose = () => {
    setConfirmExit(false);
    setLeaving(true);
    window.setTimeout(onClose, 260);
  };

  return <div role="dialog" aria-modal="true" aria-label={game.name} className={leaving ? 'game-host-leaving' : ''} style={{ position: 'fixed', inset: 0, zIndex: 110, background: '#08090c', display: 'flex', flexDirection: 'column' }}>
    <header style={{ height: 52, flex: '0 0 52px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 14px', background: 'linear-gradient(100deg,#241016,#17191f)', borderBottom: '1px solid #9a7534' }}>
      <strong style={{ color: '#f3d27a', fontSize: 13 }}>{game.name}</strong>
      <button type="button" className="ui-btn" onClick={() => setConfirmExit(true)} style={{ background: '#5b2025', color: '#fff', border: '1px solid #c77b55' }}>กลับหน้าหลัก</button>
    </header>
    <SplashLoader visible={!ready} text="กำลังพาคุณเข้าสู่เกม…" />
    {error && <div style={{ padding: 10, color: '#fecaca', background: '#451a1a', fontSize: 12 }}>{error}</div>}
    <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
      <iframe ref={iframeRef} src={game.entry_url} title={game.name} sandbox="allow-scripts" referrerPolicy="strict-origin" style={{ width: '100%', height: '100%', border: 0, background: '#08090c' }} />
      <div style={{ position: 'absolute', bottom: 8, left: 8, color: '#888', fontSize: 10, pointerEvents: 'none' }}>{status}</div>
    </div>
    {confirmExit && <div role="presentation" onClick={() => setConfirmExit(false)} style={{ position: 'absolute', inset: 0, zIndex: 5, display: 'grid', placeItems: 'center', padding: 22, background: '#000b', backdropFilter: 'blur(8px)' }}>
      <section role="alertdialog" aria-modal="true" aria-labelledby="game-exit-title" onClick={e => e.stopPropagation()} style={{ width: 'min(100%,360px)', padding: 24, borderRadius: 22, textAlign: 'center', color: '#fff', background: 'linear-gradient(145deg,#401522,#17090d)', border: '1px solid #c99b45', boxShadow: '0 20px 60px #000b' }}>
        <div style={{ fontSize: 28, color: '#f6d77f' }}>✦</div>
        <strong id="game-exit-title" style={{ display: 'block', color: '#ffe5a0', fontSize: 18, margin: '8px 0' }}>ออกจากเกมหรือไม่?</strong>
        <p style={{ color: '#d7c6a3', fontSize: 13, margin: '0 0 18px' }}>กลับสู่หน้าหลักของ CHANAD</p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="ui-btn" onClick={() => setConfirmExit(false)} style={{ flex: 1, background: '#ffffff16', color: '#fff' }}>เล่นต่อ</button>
          <button type="button" className="ui-btn" onClick={confirmClose} style={{ flex: 1, background: 'linear-gradient(#ffe8a3,#c98b24)', color: '#341500' }}>ยืนยันออก</button>
        </div>
      </section>
    </div>}
    <style>{`.game-host-leaving{animation:chanadGameLeave .26s ease-in forwards}@keyframes chanadGameLeave{to{opacity:0;transform:scale(.985);filter:blur(5px)}}`}</style>
  </div>;
};
