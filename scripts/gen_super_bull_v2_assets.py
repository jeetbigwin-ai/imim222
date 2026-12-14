#!/usr/bin/env python3
"""Super Bull 2.0: generates faceted-3D bull-head symbols (data.js) and synthesized audio (wav). No external assets."""
import json, math, sys, wave, pathlib
import numpy as np
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'games/super-bull')
SR = 22050
# ---------------------------------------------------------------- SYMBOLS
PAL = {
 'G': dict(hi='#62f08e', md='#12a84a', lo='#03401a', ln='#033d17', horn='silver', glow='#3dff7a'),
 'R': dict(hi='#ff6f62', md='#d0141f', lo='#5c040e', ln='#4d030c', horn='silver', glow='#ff4a3a'),
 'Y': dict(hi='#ffe266', md='#f2a808', lo='#7a4200', ln='#6a3b00', horn='gold',   glow='#ffcf3a'),
}
HORN = {
 'silver': ('#ffffff', '#c8cfd8', '#7b8591', '#3b424c'),
 'gold':   ('#fffbd0', '#ffd24a', '#c98a08', '#6f4300'),
}
def bull(k):
    p = PAL[k]; h = HORN[p['horn']]; i = 'b' + k
    def horn(flip):
        t = 'transform="translate(220 0) scale(-1 1)"' if flip else ''
        return f'''<g {t}>
<path d="M68 82C34 90 8 70 7 33 6 20 10 10 17 3 20 30 40 52 78 60Z" fill="url(#{i}h)" stroke="{h[3]}" stroke-width="2.2" stroke-linejoin="round"/>
<path d="M17 3C21 31 41 51 78 60L70 70C42 62 22 44 17 3Z" fill="#000" opacity=".16"/>
<path d="M18 9C27 34 44 48 72 56" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2.6" stroke-linecap="round"/>
<path d="M10 40C24 54 44 62 66 70M13 26C26 41 44 51 70 62" fill="none" stroke="{h[3]}" stroke-opacity=".38" stroke-width="1.6" stroke-linecap="round"/></g>'''
    def eye(flip):
        t = 'transform="translate(220 0) scale(-1 1)"' if flip else ''
        return f'''<g {t}><path d="M70 98C84 88 99 95 103 108 88 111 76 107 70 98Z" fill="#160804" stroke="#000" stroke-width="1.2"/>
<path d="M78 98C85 94 93 97 97 103" fill="none" stroke="#ffe27a" stroke-width="2.2" stroke-linecap="round"/><circle cx="93" cy="102" r="1.8" fill="#fff"/>
<path d="M66 90L104 106" stroke="{p['lo']}" stroke-width="7" stroke-linecap="round"/><path d="M68 87L100 100" stroke="{p['hi']}" stroke-opacity=".5" stroke-width="2" stroke-linecap="round"/></g>'''
    def ear(flip):
        t = 'transform="translate(220 0) scale(-1 1)"' if flip else ''
        return f'<g {t}><path d="M60 92C44 80 26 84 19 98 34 106 50 104 62 102Z" fill="url(#{i}b)" stroke="{p["ln"]}" stroke-width="2"/><path d="M52 94C42 88 32 90 28 97 38 100 46 99 54 98Z" fill="#000" opacity=".28"/></g>'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 200"><defs>
<linearGradient id="{i}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{p['hi']}"/><stop offset=".5" stop-color="{p['md']}"/><stop offset="1" stop-color="{p['lo']}"/></linearGradient>
<linearGradient id="{i}h" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{h[0]}"/><stop offset=".35" stop-color="{h[1]}"/><stop offset=".72" stop-color="{h[2]}"/><stop offset="1" stop-color="{h[3]}"/></linearGradient>
<radialGradient id="{i}r" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".5" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></radialGradient>
<linearGradient id="{i}m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{p['hi']}"/><stop offset="1" stop-color="{p['md']}"/></linearGradient>
<linearGradient id="{i}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffbd0"/><stop offset=".45" stop-color="#ffc928"/><stop offset="1" stop-color="#9a5a00"/></linearGradient></defs>
<ellipse cx="110" cy="186" rx="52" ry="8" fill="#000" opacity=".28"/>
{horn(0)}{horn(1)}{ear(0)}{ear(1)}
<path d="M110 30C152 30 172 50 169 88 167 114 156 136 144 154 137 166 124 172 110 172 96 172 83 166 76 154 64 136 53 114 51 88 48 50 68 30 110 30Z" fill="url(#{i}b)" stroke="{p['ln']}" stroke-width="3" stroke-linejoin="round"/>
<path d="M110 34L138 62 110 88 82 62Z" fill="#fff" opacity=".2"/><path d="M110 34L138 62 110 62Z" fill="#fff" opacity=".16"/>
<path d="M54 92L82 62 98 104 80 144Q62 124 54 92Z" fill="#000" opacity=".15"/><path d="M166 92L138 62 122 104 140 144Q158 124 166 92Z" fill="#000" opacity=".2"/>
<path d="M98 104L110 88 122 104 118 146 102 146Z" fill="#fff" opacity=".13"/>
<path d="M60 70Q110 18 160 70" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3" stroke-linecap="round"/>
<path d="M110 30C152 30 172 50 169 88 167 114 156 136 144 154 137 166 124 172 110 172 96 172 83 166 76 154 64 136 53 114 51 88 48 50 68 30 110 30Z" fill="url(#{i}r)"/>
{eye(0)}{eye(1)}
<ellipse cx="110" cy="146" rx="37" ry="26" fill="url(#{i}m)" stroke="{p['ln']}" stroke-width="2.6"/>
<ellipse cx="110" cy="138" rx="28" ry="13" fill="#fff" opacity=".2"/>
<ellipse cx="96" cy="142" rx="5.5" ry="7.5" fill="#1a0707" transform="rotate(14 96 142)"/><ellipse cx="124" cy="142" rx="5.5" ry="7.5" fill="#1a0707" transform="rotate(-14 124 142)"/>
<path d="M93 157C91 190 129 190 127 157" fill="none" stroke="#6a3b00" stroke-width="8" stroke-linecap="round"/>
<path d="M93 157C91 188 129 188 127 157" fill="none" stroke="url(#{i}g)" stroke-width="5.5" stroke-linecap="round"/>
<path d="M96 168C99 181 108 184 114 184" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="1.6" stroke-linecap="round"/></svg>'''
BLANK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 200"></svg>'
# ---------------------------------------------------------------- AUDIO
def save(name, x, peak=.9):
    x = np.asarray(x, dtype=np.float64); m = np.max(np.abs(x)) or 1
    pcm = (x / m * peak * 32767).astype('<i2')
    with wave.open(str(OUT / 'audio' / name), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
def T(d): return np.arange(int(SR * d)) / SR
rng = np.random.default_rng(7)
def env(t, a=.005, r=.2): return np.minimum(1, t / a) * np.exp(-t / r)
def sine(f, t): return np.sin(2 * math.pi * f * t)
def bell(f, d=1.2, amp=1):
    t = T(d); return amp * env(t, .003, d / 4) * (sine(f, t) + .5 * sine(f * 2.76, t) * np.exp(-t * 6) + .3 * sine(f * 5.4, t) * np.exp(-t * 12))
def noise(d): return rng.standard_normal(int(SR * d))
def lowpass(x, fc):
    a = math.exp(-2 * math.pi * fc / SR); y = np.zeros_like(x); s = 0.
    for n in range(len(x)): s = (1 - a) * x[n] + a * s; y[n] = s
    return y
def bandpass(x, f1, f2): return lowpass(x, f2) - lowpass(x, f1)
def mix(parts, d):
    out = np.zeros(int(SR * d))
    for at, s, g in parts:
        i = int(at * SR); s = s[:max(0, len(out) - i)]; out[i:i + len(s)] += s * g
    return out
def coin(f=2600, d=.25):
    t = T(d); return env(t, .001, .05) * (sine(f, t) + .6 * sine(f * 1.5, t)) + env(t, .001, .02) * noise(d) * .15
def build_audio():
    (OUT / 'audio').mkdir(parents=True, exist_ok=True)
    t = T(.09); save('click.wav', env(t, .001, .02) * (sine(1900, t) + .5 * sine(1200, t)) + .25 * env(t, .001, .008) * noise(.09))
    # spin start: mechanical clunk + rising whoosh + ratchet
    d = .75; t = T(d); sw = bandpass(noise(d), 300, 3500) * np.sin(math.pi * np.minimum(1, t / d)) ** 1.5
    clunk = env(t, .002, .07) * (sine(110, t) + .5 * sine(220, t)) + env(t, .001, .03) * noise(d) * .4
    rat = sum(env(T(d), .001, .02) * 0 for _ in range(1)); rat = np.zeros_like(t)
    for k in range(9): s = int((.12 + k * .06) * SR); n = min(300, len(t) - s); rat[s:s + n] += np.exp(-np.arange(n) / 40) * sine(1800 + k * 90, np.arange(n) / SR) * .35
    save('spin-start.wav', sw * .55 + clunk * .9 + rat)
    # seamless reel loop (1.0 s): ratchet-ish whirr
    d = 1.0; t = T(d); w = .5 * sine(180, t) + .3 * sine(360, t) * (1 + .5 * sine(8, t)); tick = np.zeros_like(t)
    for k in range(16): s = int(k / 16 * SR); n = 260; tick[s:s + n] += np.exp(-np.arange(n) / 30) * sine(1500, np.arange(n) / SR) * .6
    save('reel-roll.wav', .5 * w + tick + .12 * bandpass(noise(d), 400, 2500), .6)
    d = .35; t = T(d); save('reel-stop.wav', env(t, .001, .09) * (sine(95, t) + .6 * sine(190, t)) + env(t, .001, .035) * sine(1250, t) * .6 + env(t, .001, .02) * noise(d) * .5)
    # idle loop 6s: soft pad + periodic glints (seamless via integer-cycle freqs)
    d = 6.0; t = T(d); pad = sum(sine(f, t) * g for f, g in [(220, .3), (330, .2), (440, .16), (554.4, .08)]) * (.55 + .45 * sine(1 / 3, t))
    glint = np.zeros_like(t)
    for at, f in [(.4, 1760), (1.9, 2093), (3.2, 1568), (4.5, 2349)]:
        s = bell(f, 1.4, .5); i = int(at * SR); n = min(len(s), len(glint) - i); glint[i:i + n] += s[:n]
    save('idle.wav', pad * .25 + glint, .55)
    # steam: two hisses
    def hiss(d):
        t = T(d); n = bandpass(noise(d), 1500, 6500); return n * np.minimum(1, t / .05) * np.exp(-t * 2.6) 
    save('steam.wav', mix([(0, hiss(.9), 1), (.8, hiss(1.0), 1.1), (0, env(T(.4), .01, .12) * sine(70, T(.4)) * .6, 1)], 1.9))
    coinc = lambda f: coin(f)
    save('coin.wav', coin(2900, .14), .55)
    save('win-small.wav', mix([(k * .09, bell(f, .9, .8), 1) for k, f in enumerate([784, 988, 1175, 1568])] + [(.35 + k * .07, coinc(2400 + 150 * (k % 3)), .45) for k in range(10)], 1.7))
    save('win-big.wav', mix([(k * .1, bell(f, 1.2, .8), 1) for k, f in enumerate([523, 659, 784, 1046, 1318, 1568])] + [(.5 + k * .06, coinc(2300 + 130 * (k % 4)), .4) for k in range(22)] + [(0, env(T(1.6), .01, .5) * (sine(130, T(1.6)) + .5 * sine(261, T(1.6))) * .6, 1)], 2.6))
    # jackpot: brass fanfare + chime run + coin shower
    def brass(f, d, at):
        t = T(d); s = sum(sine(f * h, t) / h for h in range(1, 8)) * np.minimum(1, t / .04) * np.exp(-np.maximum(0, t - d * .6) * 6); return (at, s, .45)
    notes = [(392, .22, 0), (392, .22, .24), (392, .22, .48), (523, .7, .72), (440, .22, 1.5), (523, .22, 1.74), (659, 1.3, 1.98)]
    parts = [brass(f, d, at) for f, d, at in notes] + [(2.0 + k * .07, bell(1046 * 2 ** (k % 7 / 7 * 2), 1.0, .6), 1) for k in range(14)] + [(.6 + k * .05, coinc(2200 + 170 * (k % 5)), .4) for k in range(60)]
    parts.append((0, env(T(3.6), .01, 1.2) * (sine(65, T(3.6)) + .5 * sine(130, T(3.6))) * .8, 1))
    save('win-jackpot.wav', mix(parts, 4.6))
if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    math_cfg = json.loads((OUT / 'math.json').read_text())
    sym = {k: bull(k) for k in 'GYR'}; sym['S'] = BLANK
    (OUT / 'data.js').write_text('window.SB_MATH=' + json.dumps(math_cfg, separators=(',', ':')) + ';\nwindow.SB_SYMBOLS=' + json.dumps(sym, separators=(',', ':')) + ';\n', encoding='utf-8')
    build_audio(); print('ok')
