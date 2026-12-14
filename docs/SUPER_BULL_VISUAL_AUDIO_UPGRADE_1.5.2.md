# CHANAD 1.5.2 — Super Bull 视觉与音效升级记录

## 参考视频结构修正

- 游戏显示区改为三列横向排列，每列只显示一个最终符号（3 × 1）。
- 只保留四种符号类型：绿色牛头 `G`、金色牛头 `Y`、红色牛头 `R`、空白银灰槽 `S`。
- `S` 仅作为视觉空白槽，不再显示银色牛头图案；它不属于彩色牛头中奖集合。
- 客户端从服务端 `window` 结果中读取每列中间位置 `window[i][1]`，并仅渲染该符号。
- 服务端原有三条 reel strip、中心线判奖、倍率、RTP 与钱包结算保持不变。本次没有更改数学配置或开奖结果生成方式，避免视觉升级意外改变概率。

## 动画调整

- 单符号窗口的滚动动画：滚动模糊、逐列停止、最终符号落位。
- 待机状态的符号轻微浮动。
- 旋转按钮待机呼吸光环、旋转期间脉冲状态。
- 保留现有普通中奖、连线高亮、金币粒子和分级大奖弹层，并让中奖金额显示不带货币符号；余额和投注仍保留货币符号。

## 音效包

所有音效均为本地生成 WAV，不调用外部音频 API，也不依赖外部音频 URL：

- `ambient-loop.wav`：待机氛围循环
- `click.wav`：按钮点击
- `spin-start.wav`：启动音
- `reel-roll.wav`：滚轴循环音
- `reel-stop.wav`：单列停止音
- `win-small.wav`：普通中奖
- `win-big.wav`：较高等级中奖
- `jackpot.wav`：最高等级大奖

当前音效为程序合成的原创 WAV 初版，尚未经过专业录音棚母带处理或真实设备听测，不应标注为最终商业母带。

## 验证

- `node --check games/super-bull/game.js`：通过
- `node --check games/super-bull/data.js`：通过
- `node --test packages/dowin-engine/test/engine.test.js`：10 项通过
- `scripts/pack-game.sh games/super-bull`：通过
- `scripts/validate_game_release.py`：通过
- `npm run build:web`：当前环境缺少 `vite` 依赖，未能完成 Web 全站构建；这不等同于构建通过。

## 未包含

这次只改 Super Bull 游戏前端的显示、动画与音效，不修改钱包、支付、用户体系、服务端数学配置或管理员后台；也未执行线上部署。
