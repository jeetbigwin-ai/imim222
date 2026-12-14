# CHANAD 游戏接口规则与开发指南（V1）

**适用范围：** CHANAD 自研游戏、第三方游戏包、后续 AI 辅助生成的游戏前端。  
**协议兼容基线：** `bwin999-game-v1`（现有代码常量，1.1 保持兼容，不可擅自改名或破坏旧游戏包）。  
**目标：** 游戏 UI 可以独立设计，但余额、投注、派彩、历史和会话必须由 CHANAD Worker 统一控制。

## 1. 强制架构

1. 游戏必须在 CHANAD 游戏宿主创建的隔离 iframe 中运行，不得直接读取平台 localStorage、sessionStorage、用户 Token 或 Worker Secret。
2. 游戏前端不得自行修改余额，不得自行认定投注成功或派彩成功。
3. 游戏只能通过 CHANAD Game SDK 请求 `balance`、`history`、`round`、`close`。宿主验证消息来源、origin、nonce、requestId，并转发到服务端游戏会话接口。
4. 服务端验证会话归属、游戏代码/版本、游戏是否发布、维护状态、投注限额、钱包状态、幂等键和结算结果。
5. 任何金额以 THB 为计价币种，使用两位小数；服务端内部必须用整数 satang 或经过严格精度控制的 Decimal，不使用 JS 浮点数直接累计账本。
6. 每笔投注/派彩必须有不可变账本记录和审计链。客户端传入的中奖金额、余额、RTP、派彩结果均不可信。

## 2. 游戏包结构

建议 ZIP 根目录：

```text
my-game.zip
├── manifest.json
├── index.html
├── assets/
│   ├── game-art.webp
│   ├── symbols/
│   └── audio/
├── src/                 # 若发布构建产物可不包含
├── math.json            # 仅服务端/受控数学配置，不允许浏览器决定最终派奖
└── README.md
```

`manifest.json` 必须满足 `GamePackageManifestV1`：

```json
{
  "schemaVersion": 1,
  "protocol": "bwin999-game-v1",
  "gameCode": "ocean-gems",
  "version": "1.0.0",
  "categoryCode": "slots",
  "entrypoint": "index.html",
  "loader": "DOWIN GAMING",
  "name": { "th": "อัญมณีแห่งทะเล", "en": "Ocean Gems" },
  "cover": "assets/game-art.webp",
  "providerCode": "CHANAD_ORIGINAL",
  "multiplier": 500,
  "selfOwned": true,
  "math": "math.json"
}
```

字段约束：
- `gameCode`：小写字母、数字、连字符，唯一且创建后不复用。
- `version`：语义化版本；已发布版本不可原位覆盖，升级必须新版本。
- `categoryCode`：仅允许 `slots`、`3d_lottery`、`fishing`、`sports`、`baccarat`。
- `entrypoint`、`cover`、`math` 必须是 ZIP 内安全相对路径，不得包含 `..`、绝对路径、符号链接逃逸。
- `math.json` 只作为受控数学配置/审计资料；不得让客户端提交任意 paytable 作为结算依据。

## 3. SDK 使用

当前 SDK 源码：`packages/game-sdk/src/index.ts`；宿主桥接：`apps/web/src/services/gameHostBridge.ts`。当前 Worker 会话 API 为 `POST /api/games/:gameCode/sessions`、`GET /api/game/sessions/:sessionId/balance`、`GET /api/game/sessions/:sessionId/history`、`POST /api/game/sessions/:sessionId/rounds`、`POST /api/game/sessions/:sessionId/close`。

游戏端初始化示例：

```ts
import { connectToBwin999Host } from '@chanad/game-sdk';

const game = await connectToBwin999Host();
const balance = await game.getBalance();
const history = await game.getHistory(20);

// 每个用户意图产生一个唯一幂等键；网络重试必须复用同一个键。
const idempotencyKey = crypto.randomUUID();
const result = await game.placeBet(10.00, idempotencyKey, false);
console.log(result.status, result.balanceAfter);

await game.close();
```

注意：以上是接口调用示例；实际 SDK 导出名为 `connectToBwin999Host`（不是泛化别名），且连接必须在宿主 sandbox iframe 内完成，不代表所有游戏玩法都应直接把一次点击映射为一笔投注。游戏逻辑需先完成用户确认、投注金额展示和风险校验，再调用 `placeBet`。

## 4. 宿主消息协议

消息 envelope：

```json
{
  "type": "BWIN999_GAME_REQUEST",
  "nonce": "host-issued-random-nonce",
  "requestId": "uuid",
  "action": "balance | history | round | close",
  "payload": {}
}
```

响应：

```json
{
  "type": "BWIN999_GAME_RESPONSE",
  "nonce": "same-nonce",
  "requestId": "same-request-id",
  "status": 200,
  "payload": { "ok": true }
}
```

宿主必须检查 `event.source === iframe.contentWindow`、当前会话 nonce、requestId 格式和允许 action。当前 iframe 使用 opaque sandbox origin，因此宿主接收来自 iframe 的消息时浏览器报告 `event.origin === 'null'`；必须同时严格检查 `event.source` 和 nonce。宿主向 opaque-origin iframe 回传消息时，浏览器要求使用 `'*'` targetOrigin，不能把这一特殊情况误写成可向普通窗口任意使用 `'*'`。游戏 iframe 向父窗口发消息时仍必须使用 SDK 校验得到的精确 CHANAD host origin。未知 action 一律拒绝。

## 5. 服务端接口语义

| 动作 | 语义 | 关键校验 |
|---|---|---|
| `balance` | 返回当前可用与冻结余额 | 活跃会话、会员正常、钱包存在 |
| `history` | 返回当前会话/游戏可见历史 | limit 1–100，禁止跨会员查询 |
| `round` | 下注并由服务端计算/验证结果、结算 | 金额精度、余额、限额、幂等键、会话、游戏状态、数学配置 |
| `close` | 关闭会话并回收会话能力 | 会话归属、幂等关闭 |

投注请求至少包含：`betAmount`、`idempotencyKey`、可选的受控玩法参数。客户端不得提交可直接决定派奖的 `payoutAmount`、`balanceAfter`、`isWin` 或任意结果对象作为可信字段。

## 6. 幂等、账本与结算

- 幂等键必须在单会员/游戏范围唯一，长度与字符集按 SDK 校验规则执行。
- 同一幂等键、相同业务参数重试：返回原始结果，不重复扣款、不重复派彩。
- 同一幂等键、不同业务参数：返回冲突，不得覆盖第一次结果。
- 扣款、round 记录、派彩、余额版本更新必须处于同一可靠事务/等效原子流程。
- 结算失败不得吞掉异常或假成功；要有 `PROCESSING`/可恢复状态和对账手段。
- 禁止删除已结算 round 或账本记录；纠错通过冲正/调整账本完成并记录原因。
- 游戏 RTP/数学配置更新必须走后台权限、审计与版本化；不可由游戏 UI 自行修改。

## 7. 发布、维护和安全门禁

发布前自动检查：
- ZIP 路径穿越、压缩炸弹、文件数量/大小限制、入口文件存在。
- manifest schema、游戏代码/版本冲突、资源 MIME 类型。
- iframe sandbox、CSP、来源校验、消息 nonce。
- 无平台密钥、无用户 Token、无硬编码后台 API Key。
- 下注边界、重复请求、超时重试、断线恢复、余额不足、游戏维护状态。
- 试玩/测试不能连接真实结算环境；任何环境开关不能在游戏前端控制。

**上线门禁：** 包验证通过 ≠ 已发布；发布通过 ≠ 已启用；启用 ≠ 允许真实结算。后台必须保留明确的状态、版本、审核人和审计事件。

## 8. UI/美术约定

- 游戏美术可有独立主题，但品牌入口、加载状态、错误提示和钱包交互遵循 CHANAD 视觉系统。
- 泰国灵感采用克制的热带海岸光线、材质和色彩，不强行贴国旗、寺庙、传统纹样。
- 原创人物、图标、老虎机符号必须可授权复用；不得照搬现有商业游戏角色、Logo 或符号组合。
- 动画需支持 `prefers-reduced-motion`，低端手机要有静态降级方案。

## 9. AI 生成游戏时必须遵守

向 AI 下达任务时，附上本指南、SDK 源码、manifest schema 和目标游戏玩法说明。要求 AI：
1. 先检查当前 SDK 与 Worker API，不得自创一套平行钱包接口。
2. 先产出完整游戏包，再执行 manifest/ZIP/安全/集成测试。
3. 不得伪造余额、投注成功、中奖或派奖。
4. 不得将游戏逻辑中的本地随机数结果直接作为真实结算结果；真实结果由受信服务端规则决定。
5. 交付源文件、构建产物、测试日志、SHA-256 和已知限制。

---

## 10. 当前 1.1 工程状态说明

本指南定义目标协议与开发规则。现有工程已经包含 `packages/game-sdk`、宿主桥接和服务端游戏运行服务；本文件不宣称所有未来游戏接入器、外部供应商签名协议或完整自动化验收都已完成。新增游戏必须逐项通过上述门禁。
