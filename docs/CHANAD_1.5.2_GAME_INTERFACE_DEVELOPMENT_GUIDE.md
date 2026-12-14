# CHANAD 1.5.2 — 游戏接口规则开发指南

## 1. 目标与边界

本指南定义 CHANAD 平台与独立游戏包之间的接口约束。游戏只能通过平台宿主桥接接口访问余额、下注结算、历史记录和关闭会话。游戏包不得持有会员登录令牌、管理员凭据、支付密钥或直接访问钱包数据库。

当前协议标识：`bwin999-game-v1`。币种：`THB`。金额使用 THB 十进制金额传输时，服务端必须统一转换为最小单位或定点数处理；不得以 JS 浮点运算作为账本事实来源。

## 2. 架构与责任

| 模块 | 责任 |
|---|---|
| CHANAD Worker | 会话签发、身份校验、余额读取、下注校验、结果生成、结算入账、幂等和审计 |
| 平台 Web 宿主 | 创建沙箱 iframe、建立消息桥、代理游戏 RPC、显示平台钱包状态 |
| Game SDK | 定义协议类型、消息关联 ID、超时、幂等键格式和调用封装 |
| 游戏前端 | 动画、符号、音效、投注交互和结果展示；不得自行决定结果或余额 |
| D1 钱包账本 | 唯一资金事实来源；所有游戏扣款和派彩必须由服务端事务完成 |

## 3. 启动与会话

1. 用户从平台游戏列表进入游戏。
2. 平台后端验证用户状态、游戏发布状态和游戏结算开关。
3. 服务端创建短时游戏会话，绑定 user、gameCode、gameVersion、过期时间及随机 nonce。
4. Web 宿主在受限 iframe 中加载游戏入口。
5. 游戏收到 `BWIN999_GAME_READY` 后才可请求游戏动作。
6. 游戏会话过期、宿主关闭或安全校验失败时，必须停止下注并显示本地化错误。

游戏包不得允许脱离平台宿主独立下注。不得将用户 token 放入 URL、localStorage、游戏资源文件或日志。

## 4. 消息协议

### 4.1 宿主向游戏发送就绪消息

```json
{
  "type": "BWIN999_GAME_READY",
  "nonce": "session-bound-random-value",
  "session": {
    "sessionId": "opaque-session-id",
    "gameCode": "super-bull",
    "gameVersion": "1.0.0",
    "expiresAt": "ISO-8601"
  }
}
```

### 4.2 游戏请求宿主代理动作

```json
{
  "type": "BWIN999_GAME_REQUEST",
  "nonce": "session-bound-random-value",
  "requestId": "uuid",
  "action": "balance",
  "payload": {}
}
```

支持动作：

| action | payload | 说明 |
|---|---|---|
| `balance` | `{}` | 获取可用余额、冻结余额及币种 |
| `round` | `{betAmount,idempotencyKey,boostEnabled}` | 请求一次服务端下注与结算 |
| `history` | `{limit}` | 获取当前用户近期游戏记录，limit 建议限制 1–100 |
| `close` | `{}` | 关闭游戏会话 |

### 4.3 宿主向游戏返回响应

```json
{
  "type": "BWIN999_GAME_RESPONSE",
  "nonce": "session-bound-random-value",
  "requestId": "same-request-id",
  "status": 200,
  "payload": {}
}
```

每个 requestId 只能完成一次。未知 requestId、错误 nonce、非预期消息来源、非法 action 必须拒绝。

## 5. 余额接口

成功响应示例：

```json
{
  "ok": true,
  "currency": "THB",
  "availableBalance": 1250.00,
  "frozenBalance": 0.00
}
```

前端余额只是展示快照。下注前的余额校验、扣款和结算必须在 Worker 端重新执行。前端不得通过修改 DOM、JS 状态或请求参数增加余额。

## 6. 下注与结算接口

请求示例：

```json
{
  "betAmount": 10,
  "idempotencyKey": "sb-unique-operation-key",
  "boostEnabled": false
}
```

要求：
- betAmount 必须为有限正数，且精度不得超过 THB 两位小数。
- idempotencyKey 必须每个逻辑下注唯一；网络超时重试必须复用原 key。
- 服务端验证用户、会话、游戏状态、投注上下限、余额、频率限制和数学模型版本。
- 服务端负责生成结果，客户端不得提交中奖符号、倍率、派彩金额或余额结果作为可信输入。
- 扣款与派彩必须以单一事务/原子账本操作完成；重复请求只能返回原结算结果，不得二次扣款或派彩。
- 网络超时后先以相同幂等键重试或查询原请求，不得创建新 key 盲目重投。

成功响应示例：

```json
{
  "ok": true,
  "idempotentReplay": false,
  "roundId": "round-opaque-id",
  "betAmount": 10,
  "payoutAmount": 0,
  "outcome": {
    "code": "NO_WIN",
    "result": {"window": [["G","Y","R"]]},
    "multiplier": 0
  },
  "status": "SETTLED",
  "balanceAfter": 1240
}
```

`outcome.result` 的结构由具体游戏 manifest/math 版本定义。平台必须保存 gameCode、gameVersion、mathVersion、roundId、bet、payout、余额前后值、幂等键摘要和审计时间。

## 7. 历史记录接口

`history` 仅返回当前会话用户有权查看的游戏记录。服务端强制 limit 上限，不接受客户端传入 userId 查询其他用户记录。中奖金额展示是否带货币单位属于 UI 格式规则，不得改变服务端金额字段。

## 8. 安全要求

- iframe 必须使用 sandbox；仅开放游戏所需能力。
- 消息必须校验 `event.source`、`event.origin`、nonce 和 requestId。
- 不得使用 `'*'` 作为宿主消息目标 origin；若旧版兼容桥暂时使用 opaque origin，必须在平台侧限制消息源窗口、nonce 和 action 白名单，并列入后续安全整改。
- 游戏资源不得包含 Worker secret、Bot Token、数据库凭据或平台登录 token。
- 所有结算路由必须鉴权、限流、幂等和审计。
- 赔率、RTP、中奖概率和数学模型必须由受控版本化文件管理，并经过独立测试；美术和动画不能修改数学模型。
- 游戏客户端不能直接连接 D1、支付机构或链上签名服务。

## 9. 关闭与退出

用户点击退出时：
1. 若当前回合仍在处理中，前端提示等待，不得中断或重复提交结算。
2. 用户确认后，游戏调用 `close`。
3. 宿主销毁 iframe、撤销消息监听和会话桥。
4. 平台播放短过渡动画后返回主页。
5. 未完成回合由服务端状态查询和幂等机制收敛，不由前端自行退款。

## 10. THAIPAY 与钱包边界

游戏只调用平台游戏桥，不调用 THAIPAY。充值/提现必须走平台钱包订单接口。THAIPAY Bot 只负责向真实支付执行方发起操作和回报状态；最终支付结果必须经服务端签名验证、订单金额/币种/订单号匹配和幂等处理后，由平台账本入账。

当前 CHANAD 1.5.1/1.5.2 源码中 THAIPAY 状态为维护模式。`POST /api/integrations/thaipay/v1/callbacks` 当前仅验证签名并将事件写入维护队列，不会自动更新充值订单或钱包余额。禁止把 `accepted:true` 理解为支付成功。

## 11. 上线验收

- [ ] 非平台 iframe 启动游戏失败。
- [ ] 过期会话、错误 nonce、错误消息来源被拒绝。
- [ ] 余额读取只返回当前用户数据。
- [ ] 非法投注金额、超限投注、余额不足均被拒绝。
- [ ] 同一幂等键重复提交不会重复扣款或派彩。
- [ ] 相同幂等键不同参数触发冲突告警。
- [ ] 服务端结果与数学模型版本一致。
- [ ] 关闭游戏不会丢失已提交回合的最终状态。
- [ ] 历史记录不能跨用户读取。
- [ ] THAIPAY 回调验签、nonce 防重放、事件幂等、金额校验和三方对账通过后，才可申请独立启用充值/提现。
- [ ] 生产构建、集成测试、移动端 Safari 测试全部通过。

## 12. 当前版本交付声明

1.5.2 本次增量已实现老虎机表现层、声音、中奖数字格式和退出流程优化；它没有替代 1.5.1 中的游戏数学模型、Worker 结算或 THAIPAY 维护边界。真实支付和提现必须等待支付服务端、机构凭证、Bot 服务、资金签名/执行能力和完整验收，不得用模拟按钮代替真实支付。
