# CHANAD THAIPAY Bot 接口规则开发指南（V1）

**定位：** THAIPAY 是 CHANAD 专用的 Telegram Bot 支付/提现适配端。此协议只允许连接 CHANAD，不设计为多租户支付平台。  
**当前状态：** 维护/未启用。此文档定义未来对接契约，不代表当前已完成 Bot 部署、已接入支付机构或可执行真实交易。

## 1. 重要技术边界

Telegram Bot Token 只用于调用 Telegram Bot API，不能凭空生成支付机构接口、银行转账能力、提现通道、机器人服务端或 Cloudflare 部署权限。因此：

- 后台可先提供 Bot Token 输入与 `getMe` 身份验证入口。
- Token 必须只在服务端使用，不能回传给浏览器、写入源码、普通数据库字段或日志。
- Token 验证成功只表示 Bot 身份有效，不代表支付功能已接通。
- 真正启用还需要 Bot 服务端部署地址、服务端身份凭据/签名密钥、支付来源和提现执行能力、回调 URL、状态映射及联调验收。
- CHANAD 不得仅因收到 Bot 的文字消息或截图就认定入款成功；必须有可验证的支付凭证/机构回调或经授权的人工复核。

## 2. 角色与职责

| 角色 | 职责 |
|---|---|
| CHANAD Worker | 创建充值/提现业务单、生成唯一订单号、验证签名/回调、幂等处理、更新业务状态、写入资金账本 |
| THAIPAY Bot 服务 | 展示用户操作、向实际支付/提现执行方发起请求、接收支付结果、按契约回调 CHANAD |
| Telegram Bot API | 仅提供消息、按钮、用户交互，不作为支付结算事实来源 |
| 管理后台 | 配置/启停适配器、查看连接状态、查看订单与异常、审计人工操作 |

## 3. 生命周期与开关

状态建议：

`DISABLED → TOKEN_VALIDATED → HANDSHAKE_PENDING → CONNECTED → READY`

异常状态：`INVALID_TOKEN`、`HANDSHAKE_FAILED`、`SUSPENDED`。

硬性规则：
- 初始 `DISABLED`；前端充值/提现选择 THAIPAY 时只显示“维护中”，不创建订单、不冻结资金、不生成支付请求。
- Token 通过 Telegram `getMe` 后只进入 `TOKEN_VALIDATED`，不得自动标记 `READY`。
- 只有支付与提现能力分别通过握手、签名、回调、幂等、金额/币种和对账验收后，才能分别启用。
- 支付和提现必须独立开关：`deposit_enabled`、`withdrawal_enabled`。不能因充值可用就默认提现可用。
- 紧急停用立即阻止新订单；已创建订单按明确的过渡规则完成查询/对账，不可擅自删单或冲账。

## 4. 后台最小配置界面

未启用状态首屏只展示 Bot Token 输入项及“验证 Bot”操作；不要把未配置的 URL、密钥字段伪装成已连接。

验证成功后展示：
- Bot 用户名/ID（来自 Telegram `getMe`，只显示非敏感标识）；
- Token 验证状态、最后验证时间；
- 握手状态和失败原因；
- 支付连接状态、提现连接状态；
- 各自启用开关（默认关闭）；
- 最后回调时间、最近错误、健康检查时间。

安全要求：Token 输入后通过后台受保护接口提交，服务端调用 Telegram `getMe` 验证。**Cloudflare Worker 运行时不能自行创建/修改自己的 Worker Secret**；要实现自动保存，必须另建受信任的控制面服务，通过受限的 Cloudflare API Token 执行 Secret 写入，或使用 KMS/专用 Secret Vault。Cloudflare API Token 不能存放在 Worker 本身，也不能发给浏览器。当前 1.1 未实现该控制面自动配置。页面刷新后不得回显 Bot Token，只显示“已配置/未配置”和脱敏状态。不要把 Token 放进 D1 的明文配置表。

## 5. Bot → CHANAD 服务端握手

建议使用 HTTPS 双向握手。以下为契约草案，实际路径可在实现阶段按现有 Worker 路由统一命名：

`POST /api/integrations/thaipay/handshake`

请求示例：

```json
{
  "protocol": "chanad-thaipay-v1",
  "bot_id": "telegram-bot-id",
  "bot_username": "chanad_payment_bot",
  "adapter_version": "1.0.0",
  "capabilities": ["deposit.create", "deposit.status", "withdrawal.create", "withdrawal.status", "callback.signed"],
  "callback_url": "https://bot-service.example/api/chanad/callback",
  "timestamp": "2026-12-13T12:00:00.000Z",
  "nonce": "random-one-time-value"
}
```

CHANAD 返回：

```json
{
  "protocol": "chanad-thaipay-v1",
  "accepted": true,
  "integration_id": "server-issued-id",
  "challenge": "server-issued-random-challenge",
  "required_capabilities": ["deposit.create", "deposit.status", "withdrawal.create", "withdrawal.status", "callback.signed"],
  "server_time": "2026-12-13T12:00:01.000Z"
}
```

双方必须对请求规范化内容签名。正式上线前应使用独立的高熵 shared secret/HMAC-SHA256 或非对称签名密钥；不得把 Telegram Bot Token 当作业务回调签名密钥。

## 5.1 未来正式接口路径（协议定义，1.1 当前未开放）

以下路径是后续实现必须遵循的 CHANAD 专用契约，不代表当前 Worker 已经存在这些 THAIPAY 路由。所有请求均为 HTTPS JSON，并按第 6 节签名。

| 方向 | 方法与路径 | 用途 |
|---|---|---|
| CHANAD → Bot 服务 | `POST /v1/chanad/deposit-orders` | CHANAD 创建充值单后，请 Bot 服务生成支付指引；Bot 不得自行生成 CHANAD 订单号 |
| CHANAD → Bot 服务 | `GET /v1/chanad/orders/{order_id}` | 查询支付/提现执行状态，超时后必须先查询再重试 |
| CHANAD → Bot 服务 | `POST /v1/chanad/withdrawal-orders` | 仅在 CHANAD 审核批准后发送提现执行指令 |
| Bot 服务 → CHANAD | `POST /api/integrations/thaipay/v1/callbacks` | 接收已签名的订单状态回调 |
| Bot 服务 → CHANAD | `POST /api/integrations/thaipay/handshake` | 首次协议握手与能力协商 |

充值请求示例：

```json
{
  "protocol": "chanad-thaipay-v1",
  "order_id": "CHD-D-unique",
  "amount_minor": 50000,
  "currency": "THB",
  "member_ref": "opaque-chanad-user-ref",
  "expires_at": "2026-12-13T12:15:00.000Z",
  "callback_url": "https://boss.example/api/integrations/thaipay/v1/callbacks"
}
```

Bot 服务响应必须包含 `order_id`、`status`、`payment_method`、`payment_instructions`、`provider_reference`（如已生成）和 `expires_at`。不得回传或要求 Bot 服务直接更新 CHANAD 钱包。提现请求必须额外包含已审批状态、脱敏收款资料引用和 CHANAD 提供的提现指令 ID；不允许 Bot 自行查询会员账户或余额。

回调统一使用 `event_id`、`event_type`、`order_id`、`amount_minor`、`currency`、`provider_reference`、`occurred_at`。事件必须先持久化，再推进订单状态。重复事件幂等返回；相同 event ID 但内容不同必须拒绝并告警。

## 6. 签名规范

每个服务端请求/回调至少包含：
- `X-CHANAD-KEY-ID`
- `X-CHANAD-TIMESTAMP`（Unix 秒或统一 ISO 8601，双方固定一种）
- `X-CHANAD-NONCE`
- `X-CHANAD-SIGNATURE`（HMAC-SHA256 hex/base64，格式固定）
- `Idempotency-Key`

签名原文建议：

```text
HTTP_METHOD + "\n" + PATH + "\n" + TIMESTAMP + "\n" + NONCE + "\n" + SHA256(RAW_BODY)
```

验证要求：常量时间比较；时间偏差建议不超过 5 分钟；nonce 防重放并设置 TTL；签名密钥轮换需支持 key ID 和过渡期；HTTPS 证书校验必须开启。

## 7. 充值订单契约

Bot 不能自行生成 CHANAD 订单号。由 CHANAD 创建订单并返回：

```json
{
  "order_id": "CHD-D-20261213-unique",
  "amount_minor": 50000,
  "currency": "THB",
  "expires_at": "2026-12-13T12:15:00.000Z",
  "status": "PENDING_PAYMENT",
  "idempotency_key": "unique-operation-key"
}
```

金额使用整数 satang（例如 50000 = ฿500.00），严禁以浮点金额作为签名/结算主值。Bot/支付执行服务必须原样回传订单号、金额、币种、支付渠道参考号和可验证支付结果。

充值状态建议：
`CREATED → PENDING_PAYMENT → PROCESSING → PAID`

终态：`FAILED`、`EXPIRED`、`CANCELLED`、`REVIEW_REQUIRED`。

只有经过验签且与 CHANAD 订单的金额、币种、订单号、状态全部匹配，才能进入已支付流程。外部回调只可触发服务端验证/订单状态推进，最终余额变动必须由 CHANAD 账本服务完成。

## 8. 提现订单契约

提现必须先由 CHANAD 校验：会员身份、余额、冻结资金、流水要求、收款地址/账户白名单、限额、风险复核和审批状态。Bot 不得自行从会员余额扣款。

提现状态建议：
`REQUESTED → PENDING_REVIEW → APPROVED → PROCESSING → PAID`

终态：`REJECTED`、`FAILED`、`CANCELLED`。

- CHANAD 审核通过后才可向 Bot 发送支付执行指令。
- Bot 回传交易哈希/银行参考号、实际金额、币种、完成时间和签名。
- 失败或超时必须查询原订单状态，不能盲目重复打款。
- 任何释放冻结资金/退款必须走 CHANAD 账本和提现状态机。

## 9. 回调示例

```json
{
  "protocol": "chanad-thaipay-v1",
  "event_id": "event-uuid",
  "event_type": "deposit.paid",
  "order_id": "CHD-D-20261213-unique",
  "amount_minor": 50000,
  "currency": "THB",
  "provider_reference": "provider-reference-id",
  "occurred_at": "2026-12-13T12:04:00.000Z"
}
```

响应只在 CHANAD 已持久化回调事件后返回成功：

```json
{ "accepted": true, "event_id": "event-uuid", "duplicate": false }
```

相同 `event_id` 或相同订单重复回调必须幂等返回；同一事件 ID 内容不同必须拒绝并报警。未知订单、金额不符、币种不符、签名失败、状态倒退一律进入异常队列，不得自动入账。

## 10. 错误码建议

| 错误码 | 含义 | Bot 行为 |
|---|---|---|
| `INVALID_SIGNATURE` | 签名无效 | 停止重试，安全告警 |
| `TIMESTAMP_EXPIRED` | 时间窗口过期 | 校时后重新查询，不重复付款 |
| `NONCE_REPLAYED` | 重放请求 | 拒绝并告警 |
| `ORDER_NOT_FOUND` | 订单不存在 | 不自行创建替代订单 |
| `AMOUNT_MISMATCH` | 金额不符 | 转人工复核 |
| `CURRENCY_MISMATCH` | 币种不符 | 转人工复核 |
| `IDEMPOTENCY_CONFLICT` | 幂等键参数冲突 | 停止操作并告警 |
| `ORDER_FINALIZED` | 订单已终态 | 只返回已保存状态 |
| `CHANNEL_MAINTENANCE` | 渠道维护 | 不创建新支付/打款请求 |

## 11. 重试、超时与对账

- 网络超时不能推断支付失败或提现失败；必须使用原订单号查询状态。
- 退避重试（例如 1s、3s、10s、30s、2m），设置最大时限和死信/人工队列。
- 所有入站回调先持久化事件，再处理业务状态。
- 每日按 CHANAD 订单、Bot 执行记录、支付机构参考号三方对账。
- 日志记录 request ID、order ID、状态、耗时、错误码；严禁记录 Token、shared secret、完整签名密钥或用户密码。

## 12. CHANAD 独占与防滥用

- 每个 THAIPAY Bot 身份只能绑定当前 CHANAD Worker 的固定 integration ID。
- 握手时验证 Bot ID/username 是否与后台配置一致。
- 不接受来自其他商户的任意 `merchant_id`，不提供租户切换接口。
- Bot 端所有金额、会员、订单、收款信息均以 CHANAD 服务端返回值为准。
- 禁止 Bot 直接写 CHANAD D1、钱包表或 ledger；唯一通道是受签名保护的 Worker API。

## 13. 上线验收清单

- [ ] Token 在服务端 `getMe` 验证，前端永不回显。
- [ ] Token 不在 D1 明文、Git、日志、构建包和错误响应中。
- [ ] Bot 握手成功，签名/时间戳/nonce/密钥轮换测试通过。
- [ ] 充值金额、币种、订单号和回调验签测试通过。
- [ ] 提现审批、重复回调、超时查询、失败退款/解冻流程通过。
- [ ] 同一幂等键重复调用不重复扣款/打款/入账。
- [ ] 金额不符、未知订单、状态倒退和伪造回调被拒绝。
- [ ] 账本、审计日志、三方对账和紧急停用演练通过。
- [ ] 支付、提现分别获得业务负责人批准后独立启用。

**当前 1.1 默认值：** THAIPAY 未启用；用户端点击显示维护中；不创建真实充值/提现订单，不执行资金操作。

---

## 1.5.1 maintenance integration extension (implemented in source migration 0038)

The platform exposes `GET /api/thaipay/status` for the member platform and its UI adapter. It returns the service state, TRON network, deposit address and reserve-view address. The reserve address is informational only and must never be used to generate a deposit request, a withdrawal destination or a transfer destination.

The admin console exposes a dedicated THAIPAY navigation item. The current source state is `MAINTENANCE`; transaction flags are all forced to `0`. The admin can explicitly keep maintenance enabled or disable the service. Attempts to switch to `READY` or enable real deposit, withdrawal or UID transfer are rejected until signing, broadcasting, confirmations, reconciliation and end-to-end tests are complete.

### Signed handshake and callback inbox

`POST /api/integrations/thaipay/v1/handshake` verifies the partner protocol and returns the maintenance integration ID, challenge, required capabilities and current maintenance status. It does not enable transactions.

`POST /api/integrations/thaipay/v1/callbacks` accepts signed events using these headers:

- `X-CHANAD-KEY-ID` (matches `THAIPAY_INTEGRATION_KEY_ID`, default key ID `chanad-thaipay-v1`)
- `X-CHANAD-TIMESTAMP` (Unix seconds; maximum clock skew 300 seconds)
- `X-CHANAD-NONCE` (16–128 URL-safe characters; globally unique)
- `X-CHANAD-SIGNATURE` (lowercase hex HMAC-SHA256)

The signing key is Worker Secret `THAIPAY_INTEGRATION_SECRET` (minimum 32 characters), separate from every Telegram Bot Token and from the Bot-token encryption key. Canonical signing content:

```text
POST\n/api/integrations/thaipay/v1/callbacks\n{timestamp}\n{nonce}\n{sha256(raw_body)}
```

The callback inbox persists event ID, event type, order ID, payload digest, nonce and receive time. Repeated identical event IDs are acknowledged as duplicates; the same event ID with a different payload is rejected. Reused nonces are rejected. While the service is in maintenance mode, callbacks are durably accepted into the maintenance inbox only; they do not credit wallets, settle deposits or mark withdrawals as paid.

This extension establishes a maintenance-capable integration boundary. It does not claim that a live TRON signer, broadcaster, payment watcher, deposit order settlement, withdrawal payout engine or Telegram Mini App has been completed.
