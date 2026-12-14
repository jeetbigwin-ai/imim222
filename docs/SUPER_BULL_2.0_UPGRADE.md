# Super Bull 2.0 (3x1) — 升级说明

- 玩法：3 轴 × 1 行，单赔付线；符号 4 个：绿 G / 红 R / 金 Y / 空 S。数学（轴带、赔率 28/58/88/ANY 8、投注档、RTP）未改。
- 引擎/后端：`dowin-engine` 与 `gameRuntimeService` 的开奖窗口由 3x3 改为 3x1（`window = [[sym],[sym],[sym]]`，判线取 `window[i][0]`）。
- 空符号：停轴后上下各出现随机、不完整、错位的符号（客户端纯视觉，不参与结算）。
- 中奖：无弹窗。顺序＝赔付表联动高亮 → 火焰 → 转轴清空、金额落在中线并跳字 → 底部条“ผลรวมรางวัล”滚动 + 金币 → 恢复。
- 大奖（仅三金牛 Y3）：牛头喷气（蒸汽粒子 + 喷气音效）→ 再播放大奖音效 + 强火焰/震动。
- 赔付表联动：逐轴停下即点亮匹配行；中奖整行脉冲；大奖行更强。
- 待机：旋转按钮呼吸/箭头慢转/高光扫过；待机循环音效（idle.wav，首次触屏后启动）。
- 音频（脚本合成，无外部素材）：click / spin-start / reel-roll / reel-stop / idle / steam / coin / win-small / win-big / win-jackpot。
- 美术：`scripts/gen_super_bull_v2_assets.py` 生成 3D 刻面牛头 SVG（data.js）与全部 wav。重新生成：`python3 scripts/gen_super_bull_v2_assets.py games/super-bull`
- 打包：`sh scripts/pack-game.sh games/super-bull` → `dist/super-bull.zip`（已通过 validate_game_release.py）。
