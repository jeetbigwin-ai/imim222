#!/usr/bin/env python3
"""V10.1 symbol art. Original vector illustrations (no third-party artwork).
Writes the 12 lobby symbols to apps/web/public/assets/symbols/*.svg and the 4 Super Bull
symbols into apps/web/public/games/super-bull/data.js (SB_SYMBOLS only; SB_MATH is untouched).
Light source is top-left on every symbol: rim light, core gradient, ambient shade, specular."""
import json, pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent
OUT = root / 'apps/web/public/assets/symbols'

def wrap(body, pid, extra_defs='', glow=None):
    defs = f'''<linearGradient id="@gold" x1=".15" y1="0" x2=".85" y2="1"><stop offset="0" stop-color="#fffbe0"/><stop offset=".28" stop-color="#ffd95a"/><stop offset=".62" stop-color="#e29a16"/><stop offset="1" stop-color="#7a4607"/></linearGradient>
<linearGradient id="@goldD" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#fff0a0"/><stop offset=".5" stop-color="#d98d10"/><stop offset="1" stop-color="#6a3a05"/></linearGradient>
<radialGradient id="@shine" cx=".32" cy=".22" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<filter id="@ds" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="3.500" stdDeviation="3" flood-color="#000" flood-opacity=".55"/></filter>
<filter id="@bl"><feGaussianBlur stdDeviation="3"/></filter>{extra_defs}'''
    g = f'<ellipse cx="64" cy="118" rx="38" ry="6" fill="#000" opacity=".35" filter="url(#@bl)"/>'
    if glow: g = f'<circle cx="64" cy="62" r="56" fill="{glow}" opacity=".22" filter="url(#@bl)"/>' + g
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs>{defs}</defs>{g}'
            f'<g filter="url(#@ds)">{body}</g></svg>').replace('@', pid)

def star(cx, cy, r1, r2, n=5, rot=-90):
    import math
    pts = []
    for i in range(n * 2):
        r = r1 if i % 2 == 0 else r2
        a = math.radians(rot + i * 180 / n)
        pts.append(f'{cx + r * math.cos(a):.1f},{cy + r * math.sin(a):.1f}')
    return ' '.join(pts)

def spark(x, y, s, op=.95):
    return f'<path d="M{x} {y-s}L{x+s*.28:.1f} {y-s*.28:.1f}L{x+s} {y}L{x+s*.28:.1f} {y+s*.28:.1f}L{x} {y+s}L{x-s*.28:.1f} {y+s*.28:.1f}L{x-s} {y}L{x-s*.28:.1f} {y-s*.28:.1f}Z" fill="#fff" opacity="{op}"/>'

K = 'stroke="#2c1604" stroke-linejoin="round"'

def coin():
    b = f'''<circle cx="64" cy="62" r="52" fill="url(#@gold)" {K} stroke-width="3"/>
<circle cx="64" cy="62" r="44" fill="url(#@goldD)" stroke="#fff3b0" stroke-opacity=".7" stroke-width="1.500"/>
<circle cx="64" cy="62" r="39" fill="none" stroke="#7a4607" stroke-width="2" stroke-dasharray="2.500 4.500" opacity=".7"/>
<circle cx="64" cy="62" r="33" fill="url(#@gold)" stroke="#8a5408" stroke-width="1.500"/>
<polygon points="{star(64,62,24,10.5)}" fill="#c9780c" transform="translate(1.500 2.500)" opacity=".55"/>
<polygon points="{star(64,62,24,10.5)}" fill="#fff6c8" stroke="#8a5408" stroke-width="2" stroke-linejoin="round"/>
<polygon points="{star(64,62,15,6.5)}" fill="#ffd34d" opacity=".9"/>
<path d="M26 40A44 44 0 0 1 60 19" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="4" stroke-linecap="round"/>
<ellipse cx="44" cy="34" rx="14" ry="8" fill="url(#@shine)" transform="rotate(-35 44 34)"/>'''
    return wrap(b, 'coin', glow='#ffc933')

def gem():
    b = f'''<defs/>
<polygon points="40,28 88,28 76,52 52,52" fill="url(#@gT)" {K} stroke-width="2.200"/>
<polygon points="12,52 40,28 52,52" fill="#5bd0ff" {K} stroke-width="2.200"/>
<polygon points="116,52 88,28 76,52" fill="#2d6bd8" {K} stroke-width="2.200"/>
<polygon points="12,52 52,52 64,114" fill="#2aa6f0" {K} stroke-width="2.200"/>
<polygon points="52,52 76,52 64,114" fill="url(#@gP)" {K} stroke-width="2.200"/>
<polygon points="76,52 116,52 64,114" fill="#1b46b4" {K} stroke-width="2.200"/>
<polygon points="40,28 52,52 12,52" fill="#fff" opacity=".28"/>
<polygon points="52,52 64,114 36,76" fill="#fff" opacity=".16"/>
<path d="M44 33h40" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".85"/>
{spark(30,38,9)}{spark(98,64,6,.8)}{spark(70,92,5,.7)}'''
    d = '''<linearGradient id="@gT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9fbff"/><stop offset="1" stop-color="#7fdcff"/></linearGradient>
<linearGradient id="@gP" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8be4ff"/><stop offset="1" stop-color="#2a78e8"/></linearGradient>'''
    return wrap(b.replace('<defs/>', ''), 'gem', d, glow='#46b8ff')

def crown():
    b = f'''<path d="M20 90 10 34l30 24 24-34 24 34 30-24-10 56z" fill="url(#@gold)" {K} stroke-width="3"/>
<path d="M20 90 10 34l30 24 24-34v66z" fill="#fff" opacity=".18"/>
<path d="M64 24l24 34 30-24-10 56H64z" fill="#7a4607" opacity=".22"/>
<rect x="18" y="86" width="92" height="20" rx="6" fill="url(#@gold)" {K} stroke-width="3"/>
<rect x="18" y="86" width="92" height="7" rx="3.500" fill="#fff" opacity=".4"/>
<circle cx="10" cy="32" r="6.500" fill="url(#@gold)" {K} stroke-width="2.200"/><circle cx="64" cy="22" r="7.500" fill="url(#@gold)" {K} stroke-width="2.200"/><circle cx="118" cy="32" r="6.500" fill="url(#@gold)" {K} stroke-width="2.200"/>
<ellipse cx="64" cy="70" rx="9" ry="11" fill="url(#@ruby)" stroke="#3a0612" stroke-width="2"/>
<circle cx="38" cy="76" r="6" fill="url(#@sap)" stroke="#0a1f55" stroke-width="2"/><circle cx="90" cy="76" r="6" fill="url(#@sap)" stroke="#0a1f55" stroke-width="2"/>
<g fill="url(#@ruby)" stroke="#3a0612" stroke-width="1.500"><circle cx="32" cy="96" r="4.500"/><circle cx="64" cy="96" r="4.500"/><circle cx="96" cy="96" r="4.500"/></g>
<ellipse cx="61" cy="64" rx="3" ry="4.500" fill="#fff" opacity=".7"/>{spark(24,52,7)}{spark(102,46,5,.8)}'''
    d = '''<radialGradient id="@ruby" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffb3b3"/><stop offset=".5" stop-color="#e0243a"/><stop offset="1" stop-color="#6a0a1b"/></radialGradient>
<radialGradient id="@sap" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#b9d8ff"/><stop offset=".5" stop-color="#2d6bd8"/><stop offset="1" stop-color="#0c2a78"/></radialGradient>'''
    return wrap(b, 'crown', d, glow='#ffc933')

def bell():
    b = f'''<path d="M64 12c-5 0-8 3-8 7v6h16v-6c0-4-3-7-8-7z" fill="url(#@gold)" {K} stroke-width="2.500"/>
<path d="M32 92c9-9 10-24 12-38 2-16 10-26 20-26s18 10 20 26c2 14 3 29 12 38z" fill="url(#@gold)" {K} stroke-width="3"/>
<path d="M44 54c-2 14-3 29-12 38h10c8-10 9-24 10-38z" fill="#fff" opacity=".28"/>
<path d="M84 54c2 14 3 29 12 38H86c-8-10-9-24-10-38z" fill="#7a4607" opacity=".28"/>
<path d="M46 50c10-6 26-6 36 0" fill="none" stroke="#fff6c8" stroke-width="3" stroke-linecap="round" opacity=".7"/>
<path d="M41 72c15 6 31 6 46 0" fill="none" stroke="#7a4607" stroke-width="2.500" opacity=".6"/>
<ellipse cx="64" cy="94" rx="35" ry="9" fill="url(#@goldD)" {K} stroke-width="3"/>
<ellipse cx="64" cy="93" rx="27" ry="5" fill="#4a2704" opacity=".8"/>
<circle cx="64" cy="104" r="9" fill="url(#@gold)" {K} stroke-width="2.500"/><circle cx="61" cy="101" r="3" fill="#fff" opacity=".8"/>
<path d="M64 28c-12 0-3-9-16-8 4 8 8 11 16 8zM64 28c12 0 3-9 16-8-4 8-8 11-16 8z" fill="url(#@red)" stroke="#3a0612" stroke-width="2" stroke-linejoin="round"/>
<circle cx="64" cy="28" r="4.500" fill="#e0243a" stroke="#3a0612" stroke-width="2"/>
<ellipse cx="50" cy="44" rx="4" ry="10" fill="url(#@shine)" transform="rotate(14 50 44)"/>{spark(96,40,6,.8)}'''
    d = '<linearGradient id="@red" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff7a7a"/><stop offset="1" stop-color="#b3122a"/></linearGradient>'
    return wrap(b, 'bell', d, glow='#ffc933')

def wild():
    b = f'''<polygon points="{star(64,62,58,34,12,-90)}" fill="url(#@gold)" {K} stroke-width="3"/>
<circle cx="64" cy="62" r="38" fill="url(#@wr)" stroke="#fff0a8" stroke-width="3"/>
<circle cx="64" cy="62" r="38" fill="none" stroke="#2c1604" stroke-width="1.500" opacity=".6"/>
<path d="M36 44l10 40 12-26 6 12 6-12 12 26 10-40" fill="none" stroke="#2c1604" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M36 44l10 40 12-26 6 12 6-12 12 26 10-40" fill="none" stroke="url(#@gold)" stroke-width="8.500" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M38 44l8 30" fill="none" stroke="#fff" stroke-width="2.500" stroke-linecap="round" opacity=".7"/>
<path d="M30 44A38 38 0 0 1 58 26" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="3.500" stroke-linecap="round"/>{spark(100,24,7)}{spark(22,92,5,.8)}'''
    d = '<radialGradient id="@wr" cx=".4" cy=".3" r=".9"><stop offset="0" stop-color="#ff5a5a"/><stop offset=".6" stop-color="#b3122a"/><stop offset="1" stop-color="#4a0612"/></radialGradient>'
    return wrap(b, 'wild', d, glow='#ff4a4a')

def scatter():
    b = f'''<ellipse cx="64" cy="104" rx="34" ry="10" fill="url(#@goldD)" {K} stroke-width="3"/>
<path d="M34 98c0-6 6-10 30-10s30 4 30 10v4c0 5-9 8-30 8s-30-3-30-8z" fill="url(#@gold)" {K} stroke-width="3"/>
<circle cx="64" cy="56" r="44" fill="url(#@orb)" stroke="#2a0a52" stroke-width="3"/>
<circle cx="64" cy="56" r="44" fill="none" stroke="#e6c8ff" stroke-opacity=".6" stroke-width="2" transform="rotate(0)"/>
<polygon points="{star(64,58,32,13,8,-90)}" fill="url(#@gold)" stroke="#5a3306" stroke-width="2.200" stroke-linejoin="round"/>
<polygon points="{star(64,58,17,7,8,-67.5)}" fill="#fffbe0" opacity=".95"/>
<ellipse cx="44" cy="32" rx="18" ry="9" fill="url(#@shine)" transform="rotate(-30 44 32)"/>
<path d="M92 80A44 44 0 0 1 52 98" fill="none" stroke="#b97cff" stroke-opacity=".7" stroke-width="4" stroke-linecap="round"/>{spark(100,24,8)}{spark(24,74,5,.8)}{spark(104,84,4,.7)}'''
    d = '<radialGradient id="@orb" cx=".38" cy=".3" r=".85"><stop offset="0" stop-color="#e6a8ff"/><stop offset=".45" stop-color="#8a2be2"/><stop offset="1" stop-color="#2a0a62"/></radialGradient>'
    return wrap(b, 'scatter', d, glow='#a64dff')

def feather(angle, cx, cy, ln, w, fill, flip=1):
    return (f'<path d="M0 0C{-w} {-ln*.3:.1f} {-w*.7:.1f} {-ln*.8:.1f} 0 {-ln}C{w*.7:.1f} {-ln*.8:.1f} {w} {-ln*.3:.1f} 0 0z" fill="{fill}" '
            f'stroke="#4a0d04" stroke-width="1.800" stroke-linejoin="round" transform="translate({cx} {cy}) rotate({angle*flip})"/>')

def phoenix():
    wl = ''.join(feather(a, 52, 60, l, 7.5, f'url(#@f{i%3})', 1) for i, (a, l) in enumerate([(-100, 46), (-78, 54), (-56, 58), (-34, 54), (-14, 46)]))
    wr = ''.join(feather(-a, 76, 60, l, 7.5, f'url(#@f{i%3})', 1) for i, (a, l) in enumerate([(-100, 46), (-78, 54), (-56, 58), (-34, 54), (-14, 46)]))
    tail = ''.join(feather(a, 64, 84, l, 6, f'url(#@f{(i+1)%3})') for i, (a, l) in enumerate([(150, 30), (165, 38), (180, 42), (195, 38), (210, 30)]))
    b = f'''{tail}{wl}{wr}
<path d="M64 34c12 4 20 16 20 32 0 18-8 30-20 38-12-8-20-20-20-38 0-16 8-28 20-32z" fill="url(#@body)" stroke="#4a0d04" stroke-width="2.500" stroke-linejoin="round"/>
<path d="M64 40c6 8 8 20 6 34-2 8-4 14-6 18-2-4-4-10-6-18-2-14 0-26 6-34z" fill="#fff3a0" opacity=".6"/>
<path d="M56 30c-2-8 2-16 8-22 6 6 10 14 8 22 0 8-5 12-8 12s-8-4-8-12z" fill="url(#@body)" stroke="#4a0d04" stroke-width="2.500" stroke-linejoin="round"/>
<path d="M58 16c-6-4-8-8-6-12 4 2 8 6 10 10zM70 16c6-4 8-8 6-12-4 2-8 6-10 10z" fill="#ff7a1a" stroke="#4a0d04" stroke-width="1.500" stroke-linejoin="round"/>
<path d="M60 38l4 10 4-10z" fill="#ffd34d" stroke="#4a0d04" stroke-width="2" stroke-linejoin="round"/>
<circle cx="59.500" cy="29" r="2.600" fill="#fff"/><circle cx="68.500" cy="29" r="2.600" fill="#fff"/><circle cx="60" cy="29.500" r="1.400" fill="#2a0804"/><circle cx="68" cy="29.500" r="1.400" fill="#2a0804"/>
{spark(104,28,7)}{spark(24,34,5,.8)}'''
    d = '''<linearGradient id="@f0" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffd34d"/><stop offset=".5" stop-color="#ff7a1a"/><stop offset="1" stop-color="#d4142a"/></linearGradient>
<linearGradient id="@f1" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff0a0"/><stop offset=".55" stop-color="#ff9a1a"/><stop offset="1" stop-color="#e0243a"/></linearGradient>
<linearGradient id="@f2" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffc233"/><stop offset=".5" stop-color="#f0541a"/><stop offset="1" stop-color="#a30f2a"/></linearGradient>
<linearGradient id="@body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9a3a"/><stop offset=".6" stop-color="#e0301a"/><stop offset="1" stop-color="#8a0f1a"/></linearGradient>'''
    return wrap(b, 'phoenix', d, glow='#ff7a1a')

def bull_face(g, l, m, d_, horn=('#fffbe8', '#cdb27a'), mark='diamond', pid='bull'):
    b = f'''<path d="M34 42C14 40 8 24 16 10c4 14 14 18 28 20z" fill="url(#@hn)" stroke="#5a4412" stroke-width="2" stroke-linejoin="round"/>
<path d="M94 42c20-2 26-18 18-32-4 14-14 18-28 20z" fill="url(#@hn)" stroke="#5a4412" stroke-width="2" stroke-linejoin="round"/>
<path d="M30 52C14 52 8 62 12 70c10 0 18-4 24-12z" fill="url(#@bd)" stroke="{d_}" stroke-width="2" stroke-linejoin="round"/>
<path d="M98 52c16 0 22 10 18 18-10 0-18-4-24-12z" fill="url(#@bd)" stroke="{d_}" stroke-width="2" stroke-linejoin="round"/>
<path d="M38 30C52 24 76 24 90 30l10 28c2 20-8 38-18 50-6 6-28 6-34 0-10-12-20-30-18-50z" fill="url(#@bd)" stroke="{d_}" stroke-width="3" stroke-linejoin="round"/>
<path d="M38 30C52 24 76 24 90 30l4 12C80 34 48 34 34 42z" fill="#fff" opacity=".22"/>
{'<polygon points="'+star(64,40,9,4,5)+'" fill="#fffbe8" stroke="#6b5420" stroke-width="1.200"/>' if mark=='star' else '<path d="M64 31l8 9-8 9-8-9z" fill="#fffbe8" opacity=".85" stroke="#6b5420" stroke-width="1.200"/>'}
<path d="M36 52l22 9M92 52l-22 9" stroke="#1a0a05" stroke-width="5" stroke-linecap="round"/>
<ellipse cx="46" cy="62" rx="8" ry="6" fill="#fff" stroke="#1a0a05" stroke-width="1.500"/><ellipse cx="82" cy="62" rx="8" ry="6" fill="#fff" stroke="#1a0a05" stroke-width="1.500"/>
<circle cx="47.500" cy="63" r="3.800" fill="#2a1208"/><circle cx="80.500" cy="63" r="3.800" fill="#2a1208"/><circle cx="49" cy="61.500" r="1.300" fill="#fff"/><circle cx="82" cy="61.500" r="1.300" fill="#fff"/>
<ellipse cx="64" cy="94" rx="22" ry="15" fill="url(#@sn)" stroke="{d_}" stroke-width="2.200"/>
<ellipse cx="55" cy="93" rx="3.600" ry="4.800" fill="{d_}"/><ellipse cx="73" cy="93" rx="3.600" ry="4.800" fill="{d_}"/>
<path d="M48 100c4 9 28 9 32 0" fill="none" stroke="url(#@gold)" stroke-width="5" stroke-linecap="round"/><path d="M48 100c4 9 28 9 32 0" fill="none" stroke="#5a3306" stroke-width="1.200"/>
<ellipse cx="42" cy="44" rx="10" ry="4" fill="#fff" opacity=".3" transform="rotate(-18 42 44)"/>'''
    defs = f'''<linearGradient id="@bd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{l}"/><stop offset=".55" stop-color="{m}"/><stop offset="1" stop-color="{d_}"/></linearGradient>
<linearGradient id="@hn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{horn[0]}"/><stop offset="1" stop-color="{horn[1]}"/></linearGradient>
<radialGradient id="@sn" cx=".5" cy=".35" r=".75"><stop offset="0" stop-color="{l}"/><stop offset="1" stop-color="{m}"/></radialGradient>'''
    return b, defs

def bull():
    b, d = bull_face('b', '#ff9a7a', '#c4301f', '#5e0f0a')
    return wrap(b, 'bull', d, glow='#ff5a3a')

def koi():
    scales = ''.join(f'<path d="M{x} {y}a6 6 0 0 1 12 0" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.500"/>' for y in (60, 70, 80) for x in range(44 + (y % 20 // 2), 92, 12))
    b = f'''<path d="M30 64C16 52 8 40 6 24c14 2 26 10 34 22zM30 64C16 76 8 88 6 104c14-2 26-10 34-22z" fill="url(#@fin)" stroke="#6a1a04" stroke-width="2" stroke-linejoin="round"/>
<path d="M54 40C60 26 78 20 94 24 84 30 78 36 74 44z" fill="url(#@fin)" stroke="#6a1a04" stroke-width="2" stroke-linejoin="round"/>
<path d="M56 88C58 100 70 108 86 108 80 100 78 94 76 86z" fill="url(#@fin)" stroke="#6a1a04" stroke-width="2" stroke-linejoin="round"/>
<path d="M22 64C32 42 62 32 92 46c14 6 22 16 22 20 0 6-8 14-22 20C62 98 32 88 22 64z" fill="url(#@kb)" stroke="#6a1a04" stroke-width="3" stroke-linejoin="round"/>
<path d="M44 44c10-6 24-8 34-4 10 4 10 14 0 12-12-2-20 2-34-8z" fill="#1c1c24" opacity=".92"/>
<path d="M58 78c10 6 22 8 30 4-4-6-14-8-30-4z" fill="#d4142a" opacity=".9"/>
{scales}
<path d="M30 60C42 44 66 38 90 46" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3.500" stroke-linecap="round"/>
<circle cx="98" cy="58" r="6" fill="#fff" stroke="#2a0804" stroke-width="2"/><circle cx="99.500" cy="58" r="3.200" fill="#1a0a05"/><circle cx="100.500" cy="56.500" r="1.100" fill="#fff"/>
<path d="M112 68c6 2 10 6 12 12M110 72c4 4 6 10 6 16" fill="none" stroke="#ffd34d" stroke-width="2.500" stroke-linecap="round"/>
<circle cx="112" cy="40" r="4.500" fill="#cfefff" opacity=".7" stroke="#fff" stroke-width="1"/><circle cx="104" cy="28" r="3" fill="#cfefff" opacity=".7"/>'''
    d = '''<linearGradient id="@kb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3d0"/><stop offset=".35" stop-color="#ffa63a"/><stop offset="1" stop-color="#e0431a"/></linearGradient>
<linearGradient id="@fin" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd9a0"/><stop offset="1" stop-color="#ff7a2a"/></linearGradient>'''
    return wrap(b, 'koi', d, glow='#ff8a3a')

def dragon():
    b = f'''<path d="M30 30C20 26 14 16 16 4c8 6 14 10 24 14zM98 30c10-4 16-14 14-26-8 6-14 10-24 14z" fill="url(#@gold)" {K} stroke-width="2.500"/>
<path d="M24 56C8 52 4 44 6 34c10 4 18 8 28 8zM104 56c16-4 20-12 18-22-10 4-18 8-28 8z" fill="url(#@gold)" {K} stroke-width="2.500"/>
<path d="M18 70C6 76 6 92 14 102M110 70c12 6 12 22 4 32" fill="none" stroke="url(#@gold)" stroke-width="3.500" stroke-linecap="round"/>
<path d="M64 20C84 20 98 34 98 56c0 8-4 14-4 20l-8 22c-4 8-14 14-22 14S46 106 42 98l-8-22c0-6-4-12-4-20 0-22 14-36 34-36z" fill="url(#@dg)" stroke="#06361a" stroke-width="3" stroke-linejoin="round"/>
<path d="M64 24c-6 8-6 16 0 22 6-6 6-14 0-22z" fill="url(#@gold)" stroke="#5a3306" stroke-width="1.800"/>
<path d="M34 50l22 8M94 50l-22 8" stroke="#06361a" stroke-width="5" stroke-linecap="round"/>
<ellipse cx="46" cy="60" rx="8.500" ry="6" fill="#ffe27a" stroke="#06361a" stroke-width="2"/><ellipse cx="82" cy="60" rx="8.500" ry="6" fill="#ffe27a" stroke="#06361a" stroke-width="2"/>
<ellipse cx="46" cy="60" rx="2.200" ry="5" fill="#2a0804"/><ellipse cx="82" cy="60" rx="2.200" ry="5" fill="#2a0804"/>
<ellipse cx="64" cy="90" rx="26" ry="17" fill="url(#@sn)" stroke="#06361a" stroke-width="2.500"/>
<ellipse cx="54" cy="84" rx="3.500" ry="5" fill="#06361a"/><ellipse cx="74" cy="84" rx="3.500" ry="5" fill="#06361a"/>
<path d="M44 96c6 8 34 8 40 0" fill="none" stroke="#06361a" stroke-width="2.500" stroke-linecap="round"/>
<path d="M50 99l4 10 4-10zM70 99l4 10 4-10z" fill="#fff" stroke="#06361a" stroke-width="1.500" stroke-linejoin="round"/>
<path d="M34 34C44 24 56 22 64 22" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3.500" stroke-linecap="round"/>{spark(110,52,6)}'''
    d = '''<linearGradient id="@dg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7af0a0"/><stop offset=".5" stop-color="#16a455"/><stop offset="1" stop-color="#065a2a"/></linearGradient>
<radialGradient id="@sn" cx=".5" cy=".3" r=".8"><stop offset="0" stop-color="#b6ffc8"/><stop offset="1" stop-color="#2ec26a"/></radialGradient>'''
    return wrap(b, 'dragon', d, glow='#24d070')

def _crescent(c1=(58, 62), r1=50, c2=(82, 50), r2=42):
    import math
    dx, dy = c2[0] - c1[0], c2[1] - c1[1]; d = math.hypot(dx, dy)
    a = (r1 * r1 - r2 * r2 + d * d) / (2 * d); h = math.sqrt(r1 * r1 - a * a)
    mx, my = c1[0] + a * dx / d, c1[1] + a * dy / d
    p1 = (mx + h * dy / d, my - h * dx / d); p2 = (mx - h * dy / d, my + h * dx / d)
    top, bot = (p1, p2) if p1[1] < p2[1] else (p2, p1)
    return f'M{top[0]:.1f} {top[1]:.1f}A{r1} {r1} 0 1 0 {bot[0]:.1f} {bot[1]:.1f}A{r2} {r2} 0 0 1 {top[0]:.1f} {top[1]:.1f}Z'

def moon():
    cr = _crescent()
    b = f'''<path d="{cr}" fill="url(#@gold)" {K} stroke-width="3.500"/>
<path d="{cr}" fill="url(#@shine)" opacity=".5"/>
<path d="M14 50A50 50 0 0 1 42 16" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="4" stroke-linecap="round"/>
<g fill="#7a4607" opacity=".3"><circle cx="30" cy="76" r="6"/><circle cx="44" cy="98" r="4"/><circle cx="22" cy="58" r="3.500"/></g>
<polygon points="{star(98,30,11,4.600)}" fill="url(#@gold)" stroke="#5a3306" stroke-width="1.800" stroke-linejoin="round"/>
<polygon points="{star(108,70,8,3.400)}" fill="url(#@gold)" stroke="#5a3306" stroke-width="1.500" stroke-linejoin="round"/>
<polygon points="{star(88,100,6,2.600)}" fill="url(#@gold)" stroke="#5a3306" stroke-width="1.200" stroke-linejoin="round"/>
<path d="M16 110c0-8 8-12 14-10 2-6 12-8 16-2 6-2 12 2 12 8z" fill="#e9f2ff" stroke="#8aa3cc" stroke-width="2" stroke-linejoin="round"/>{spark(72,20,6,.9)}'''
    return wrap(b, 'moon', glow='#ffc933')

def tiger():
    b = f'''<circle cx="26" cy="36" r="15" fill="url(#@tb)" stroke="#4a1d04" stroke-width="3"/><circle cx="102" cy="36" r="15" fill="url(#@tb)" stroke="#4a1d04" stroke-width="3"/>
<circle cx="26" cy="37" r="8" fill="#ffd0b0"/><circle cx="102" cy="37" r="8" fill="#ffd0b0"/>
<path d="M64 24C92 24 108 42 108 66c0 24-18 44-44 44S20 90 20 66c0-24 16-42 44-42z" fill="url(#@tb)" stroke="#4a1d04" stroke-width="3.500" stroke-linejoin="round"/>
<g fill="#1a0a05"><path d="M64 26l-5 16 5 8 5-8zM46 30l4 14-8-2zM82 30l-4 14 8-2z"/><path d="M20 62l16 4-16 6zM18 78l16 0-14 8zM108 62l-16 4 16 6zM110 78l-16 0 14 8z"/></g>
<ellipse cx="46" cy="90" rx="19" ry="15" fill="#fff6e6" stroke="#4a1d04" stroke-width="2"/><ellipse cx="82" cy="90" rx="19" ry="15" fill="#fff6e6" stroke="#4a1d04" stroke-width="2"/>
<path d="M36 56c4-6 14-8 20-2l-2 10c-6 2-14 0-18-8zM92 56c-4-6-14-8-20-2l2 10c6 2 14 0 18-8z" fill="#fff" stroke="#1a0a05" stroke-width="2"/>
<ellipse cx="46" cy="60" rx="5.500" ry="5" fill="#9be85a" stroke="#1a0a05" stroke-width="1.500"/><ellipse cx="82" cy="60" rx="5.500" ry="5" fill="#9be85a" stroke="#1a0a05" stroke-width="1.500"/>
<ellipse cx="46" cy="60" rx="1.800" ry="4.200" fill="#1a0a05"/><ellipse cx="82" cy="60" rx="1.800" ry="4.200" fill="#1a0a05"/>
<path d="M54 76h20l-10 11z" fill="#e0607a" stroke="#4a1d04" stroke-width="2" stroke-linejoin="round"/>
<path d="M64 87v8M50 100c6 6 22 6 28 0M64 95c-4 6-10 6-14 4M64 95c4 6 10 6 14 4" fill="none" stroke="#4a1d04" stroke-width="2.500" stroke-linecap="round"/>
<path d="M24 84l-14-2M24 92l-14 4M104 84l14-2M104 92l14 4" stroke="#fff" stroke-opacity=".8" stroke-width="1.500" stroke-linecap="round"/>
<path d="M30 44C40 32 54 28 64 28" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3.500" stroke-linecap="round"/>'''
    d = '<radialGradient id="@tb" cx=".4" cy=".25" r=".9"><stop offset="0" stop-color="#ffc16a"/><stop offset=".55" stop-color="#f0801a"/><stop offset="1" stop-color="#a8430a"/></radialGradient>'
    return wrap(b, 'tiger', d, glow='#ff8a1a')

SYMS = dict(coin=coin, gem=gem, crown=crown, bell=bell, wild=wild, scatter=scatter, phoenix=phoenix, bull=bull, koi=koi, dragon=dragon, moon=moon, tiger=tiger)

# Super Bull tiers (G/Y/R/S); sizes 100x100, ids prefixed to stay unique when inlined in the game page.
SB_COL = {'G': ('#9bf5b8', '#22b85f', '#0a5f2e', 'diamond'), 'Y': ('#fff3b0', '#f6b81c', '#9a5f00', 'star'),
          'R': ('#ff9a9a', '#e02b3a', '#7d0f1d', 'diamond'), 'S': ('#f6f8fb', '#aeb8c6', '#59627a', 'diamond')}
def sb_symbol(k):
    l, m, d, mark = SB_COL[k]
    body, defs = bull_face('b', l, m, d, mark=mark)
    s = wrap(body, f'sb{k}', defs)
    return s.replace('viewBox="0 0 128 128"', 'viewBox="0 0 128 128" width="100" height="100"')

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, fn in SYMS.items():
        (OUT / f'{name}.svg').write_text(fn(), encoding='utf-8')
    dp = root / 'apps/web/public/games/super-bull/data.js'
    txt = dp.read_text(encoding='utf-8')
    new = 'window.SB_SYMBOLS=' + json.dumps({k: sb_symbol(k).replace('"', "'") for k in SB_COL}, ensure_ascii=False) + ';'
    txt2, n = re.subn(r'window\.SB_SYMBOLS=.*?;(?=\s*$)', lambda _: new, txt, flags=re.S)
    assert n == 1, 'SB_SYMBOLS not found'
    dp.write_text(txt2, encoding='utf-8')
    print('wrote', len(SYMS), 'symbols + SB_SYMBOLS')

if __name__ == '__main__':
    main()
