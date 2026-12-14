/** Tiny synthesized sound-effects engine (WebAudio, zero asset files). Respects a persisted mute switch. */
let ctx: AudioContext | null = null;
const KEY = 'chanad_sfx_muted_v1';
export function isMuted(): boolean { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } }
export function setMuted(v: boolean) { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* ignore */ } }
function audio(): AudioContext | null {
  if (isMuted()) return null;
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = ctx || new Ctor();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}
function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.12) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(); const g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, a.currentTime + start);
  g.gain.setValueAtTime(0.0001, a.currentTime + start);
  g.gain.exponentialRampToValueAtTime(gain, a.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + dur);
  o.connect(g).connect(a.destination); o.start(a.currentTime + start); o.stop(a.currentTime + start + dur + 0.02);
}
export const sfx = {
  tap: () => tone(660, 0, 0.06, 'triangle', 0.06),
  tick: () => tone(1250, 0, 0.03, 'square', 0.035),
  win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, 'triangle', 0.13)); },
  bigWin: () => { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, i * 0.08, 0.3, 'sawtooth', 0.09)); },
  lose: () => { tone(330, 0, 0.18, 'sine', 0.08); tone(247, 0.14, 0.26, 'sine', 0.08); },
  coin: () => { tone(1568, 0, 0.07, 'square', 0.05); tone(2093, 0.07, 0.12, 'square', 0.05); },
  alert: () => { tone(880, 0, 0.1, 'sine', 0.09); tone(1175, 0.12, 0.18, 'sine', 0.09); }
};
