#!/usr/bin/env python3
"""Generates Super Bull art (symbol SVGs, cover, icon) and data.js from games/super-bull/math.json."""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
game = root / 'games/super-bull'
math = json.loads((game / 'math.json').read_text(encoding='utf-8'))
COL = {'G': ('#9bf5b8', '#22b85f', '#0a5f2e'), 'Y': ('#fff3b0', '#f6b81c', '#9a5f00'),
       'R': ('#ff9a9a', '#e02b3a', '#7d0f1d'), 'S': ('#f6f8fb', '#aeb8c6', '#59627a')}
def bull(k, uid):
    l, m, d = COL[k]
    g = f'h{uid}{k}'
    star = '<path d="M50 24l3.2 6.6 7.2 1-5.2 5 1.3 7.2L50 40.4l-6.5 3.4 1.3-7.2-5.2-5 7.2-1z" fill="#fff" opacity=".85"/>' if k == 'Y' else '<path d="M50 25l5 7-5 7-5-7z" fill="#fff" opacity=".55"/>'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>'
      f'<linearGradient id="{g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{l}"/><stop offset=".55" stop-color="{m}"/><stop offset="1" stop-color="{d}"/></linearGradient>'
      f'<linearGradient id="{g}h" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffbe8"/><stop offset="1" stop-color="#cdb27a"/></linearGradient>'
      f'<radialGradient id="{g}s" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="{l}"/><stop offset="1" stop-color="{m}"/></radialGradient></defs>'
      f'<path d="M22 38C8 34 4 20 10 8c4 14 14 18 26 20z" fill="url(#{g}h)" stroke="#6b5420" stroke-width="1.2"/>'
      f'<path d="M78 38C92 34 96 20 90 8c-4 14-14 18-26 20z" fill="url(#{g}h)" stroke="#6b5420" stroke-width="1.2"/>'
      f'<path d="M21 40C8 42 3 50 8 56c8-1 14-5 19-10z" fill="url(#{g})" stroke="{d}" stroke-width="1.2"/>'
      f'<path d="M79 40c13 2 18 10 13 16-8-1-14-5-19-10z" fill="url(#{g})" stroke="{d}" stroke-width="1.2"/>'
      f'<path d="M50 18C71 18 81 30 79 48 78 63 71 79 63 87c-4 4-22 4-26 0C29 79 22 63 21 48 19 30 29 18 50 18z" fill="url(#{g})" stroke="{d}" stroke-width="1.6"/>'
      f'{star}'
      f'<ellipse cx="38" cy="49" rx="6.5" ry="5" fill="#fff"/><ellipse cx="62" cy="49" rx="6.5" ry="5" fill="#fff"/>'
      f'<circle cx="39.5" cy="50" r="3" fill="#2a1208"/><circle cx="60.5" cy="50" r="3" fill="#2a1208"/>'
      f'<circle cx="40.6" cy="48.8" r="1" fill="#fff"/><circle cx="61.6" cy="48.8" r="1" fill="#fff"/>'
      f'<path d="M29 41l15 5M71 41l-15 5" stroke="{d}" stroke-width="3" stroke-linecap="round"/>'
      f'<ellipse cx="50" cy="75" rx="18" ry="12.5" fill="url(#{g}s)" stroke="{d}" stroke-width="1.4"/>'
      f'<ellipse cx="43" cy="74" rx="2.6" ry="3.4" fill="{d}"/><ellipse cx="57" cy="74" rx="2.6" ry="3.4" fill="{d}"/>'
      f'<path d="M41 83Q50 97 59 83" fill="none" stroke="#ffd34d" stroke-width="3" stroke-linecap="round"/>'
      f'<path d="M30 28Q50 20 70 28" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2.5" stroke-linecap="round"/></svg>')
out = root / 'apps/web/public/games/super-bull'; out.mkdir(parents=True, exist_ok=True)
import sys; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from gen_symbols_v10 import sb_symbol  # V10.1 redrawn symbols
syms = {k: sb_symbol(k) for k in COL}
for k in math['symbols']: assert k in syms
data = 'window.SB_MATH=' + json.dumps(math, separators=(',', ':')) + ';\nwindow.SB_SYMBOLS=' + json.dumps({k: v.replace('"', "'") for k, v in syms.items()}, ensure_ascii=False) + ';\n'
(game / 'data.js').write_text(data, encoding='utf-8')
# lobby assets
art = root / 'apps/web/public/assets/games/super-bull'
def inner(k, x, y, s, uid):
    b = bull(k, uid)
    return b.replace('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">', f'<svg x="{x}" y="{y}" width="{s}" height="{s}" viewBox="0 0 100 100">')
cover = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><defs>'
 '<radialGradient id="bg" cx=".5" cy=".35" r=".85"><stop offset="0" stop-color="#8d1426"/><stop offset=".6" stop-color="#3a0a14"/><stop offset="1" stop-color="#12040a"/></radialGradient>'
 '<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0a8"/><stop offset=".5" stop-color="#f3b61f"/><stop offset="1" stop-color="#9a5f00"/></linearGradient>'
 '<radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd34d" stop-opacity=".55"/><stop offset="1" stop-color="#ffd34d" stop-opacity="0"/></radialGradient></defs>'
 '<rect width="640" height="400" fill="url(#bg)"/><circle cx="320" cy="170" r="210" fill="url(#glow)"/>'
 + ''.join(f'<circle cx="{(i*97)%640}" cy="{(i*61)%400}" r="{1+i%3}" fill="#ffd34d" opacity=".5"/>' for i in range(40))
 + inner('G', 40, 150, 150, 'a') + inner('R', 450, 150, 150, 'b') + inner('Y', 180, 40, 280, 'c')
 + '<rect x="40" y="318" width="560" height="64" rx="32" fill="#1a0710" stroke="url(#gold)" stroke-width="4"/>'
 '<text x="320" y="362" text-anchor="middle" font-family="Noto Sans Thai,Sarabun,Tahoma,sans-serif" font-weight="800" font-size="38" fill="url(#gold)">ซุปเปอร์บูล</text>'
 '<text x="320" y="30" text-anchor="middle" font-family="Arial,sans-serif" font-weight="800" font-size="16" letter-spacing="6" fill="#ffd34d">DOWIN GAMING</text></svg>')
(art / 'cover.svg').write_text(cover, encoding='utf-8')
icon = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><radialGradient id="b" cx=".5" cy=".3" r=".9"><stop offset="0" stop-color="#b21a30"/><stop offset="1" stop-color="#2a0710"/></radialGradient>'
 '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0a8"/><stop offset="1" stop-color="#b87800"/></linearGradient></defs>'
 '<rect width="128" height="128" rx="28" fill="url(#b)"/><rect x="3" y="3" width="122" height="122" rx="25" fill="none" stroke="url(#g)" stroke-width="3"/>'
 + inner('Y', 14, 14, 100, 'i') + '</svg>')
(art / 'icon.svg').write_text(icon, encoding='utf-8')
print('art ok', len(data))
