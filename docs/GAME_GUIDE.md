# BWIN999 V10.3 游戏包统一接入规范

## 1. 唯一协议
所有上传游戏必须使用 `bwin999-game-v1`，manifest `schemaVersion: 1`。游戏运行在平台 sandbox iframe 中，不接触用户 Token、资金密码、支付密钥或 D1。

### ZIP 根目录
```text
manifest.json
index.html
game.js
game.css
math.json
assets/cover.webp
assets/*
```
ZIP 根目录必须直接包含 manifest.json、math.json 和官方 `bwin999-game-sdk.js`。官方 SDK 必须与平台 SHA-256 完全一致；打包脚本会自动复制正确版本。

### manifest.json
```json
{
  "schemaVersion": 1,
  "protocol": "bwin999-game-v1",
  "gameCode": "NOVA_SLOT_01",
  "version": "1.0.0",
  "categoryCode": "slots",
  "providerCode": "AURORA",
  "multiplier": 5000,
  "selfOwned": false,
  "entrypoint": "index.html",
  "loader": "DOWIN GAMING",
  "name": {"th":"ชื่อเกม","en":"Game Name"},
  "cover": "assets/cover.webp",
  "math": "math.json",
  "capabilities": ["balance", "round", "history", "close"]
}
```
老虎机必须选择六个固定游戏商之一：`AURORA`、`EMBER`、`MYTHIC`、`NEON`、`WILD`、`DOWIN_GAMING`。前四家 `multiplier` 必须为 1000–10000 的整数，并且必须与 `math.json` 最高赔付规则完全一致；`WILD` 与 `DOWIN_GAMING` 必须设置 `multiplier: null`。非老虎机分类必须 `selfOwned=true` 且不填写 providerCode/multiplier。

## 2. SDK 与通信
平台宿主只接受 `BWIN999_GAME_REQUEST/RESPONSE/READY` 消息，nonce + requestId 关联请求，宿主校验 iframe source、nonce、请求频率和并发数。动作固定：
- `balance`：读取当前可用/冻结余额。
- `round`：提交下注金额、幂等键及玩法参数；服务端校验余额并计算结果。
- `history`：读取本会话历史。
- `close`：关闭会话。

浏览器游戏通过随 ZIP 自动注入的 `bwin999-game-sdk.js` 调用 `window.BWIN999GameSDK.connect()`，再使用 `getBalance()`、`placeBet()`、`getHistory()`、`close()`。同一协议的 TypeScript 类型与 SDK 源码位于 `packages/game-sdk/src/index.ts`。禁止游戏自行请求钱包接口、直接访问外网、读取 Cookie/平台存储或保存平台令牌。

## 3. 结算安全边界
当前服务端结算引擎为 `line-v1`，上传包必须携带合法 `math.json`，由同一服务端引擎校验 RTP 和规则。不能仅凭前端动画或游戏端回传结果派彩。若新游戏需要不同数学模型，必须先实现并审核对应服务端 engine adapter；不能把任意 JS 数学逻辑当作已支持的真钱结算。

## 4. 上传与发布
1. 将 ZIP 上传后台「游戏包发布」。
2. 服务端验证协议版本、六家游戏商规则、能力列表、官方 SDK 哈希、路径、文件类型、脚本安全、大小、封面、数学配置、RTP 区间及封面倍数与数学最高赔付是否一致。
3. 校验成功后才可发布；发布会创建/更新 games、game_versions、game_configs 与 game_files。
4. 已发布版本不可覆盖，升级使用新 semver；旧版本保留用于回滚。
5. 游戏卡片、商标、倍数、分类和入口由 manifest + 后台目录字段驱动。

## 5. 限制
ZIP ≤15MB，解压 ≤12MB，单文件 ≤1.8MB，文件数 ≤400。禁止路径穿越、内联脚本、事件属性、eval/new Function、外部网络请求、iframe/form、平台令牌和 Cookie 读取。

## 6. 示例工程
`games/template-slot-v1/` 是可复制的最小目录模板；先用 `scripts/pack-game.sh games/<目录>` 打包，再用 `scripts/validate_game_release.py` 本地检查。
