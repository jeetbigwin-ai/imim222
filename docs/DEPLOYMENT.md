# CHANAD 1.4 — 全新项目部署

本项目每次部署都必须作为独立的新项目。**禁止绑定、读取、迁移或复用任何旧 D1 数据库**，包括旧 `bwin999` 数据库。此流程不删除旧数据库，只创建 CHANAD 自己的新资源。

## 1. 创建全新 Cloudflare 资源

```bash
npx wrangler login
npx wrangler d1 create chanad-production
```

将 Cloudflare 返回的全新 `database_id` 填入 `worker/wrangler.toml` 的 `database_id`。部署前必须再次核对：

- Worker 名称为 `chanad-worker`；
- D1 名称为 `chanad-production`；
- D1 ID 是刚创建的新 ID；
- `worker/wrangler.toml` 不得出现旧库 ID 或旧库名称；
- Worker 的唯一 D1 绑定为 `DB`，不配置旧 Worker Service Binding。

不要把 `REPLACE_WITH_NEW_CHANAD_D1_DATABASE_ID` 占位值留在正式部署配置中。

## 2. 从空库执行完整迁移

```bash
npx wrangler d1 migrations apply chanad-production --remote
```

必须按 `worker/migrations/` 的完整序列执行，直到 `0036_chanad_thaipay_bot_config.sql`。不得只执行最新迁移。新库初始化种子只包含基础分类、游戏目录槽位、默认规则等系统配置，不包含旧会员或旧财务数据。

## 3. 配置 Worker Secrets

所有密码、Bot Token、Webhook Secret、邮箱密钥只能通过 Worker Secrets 配置，不得写入源码、D1 明文设置、前端或日志。

```bash
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put IP_HASH_SECRET
npx wrangler secret put ADMIN_BOT_TOKEN
npx wrangler secret put ADMIN_BOT_WEBHOOK_SECRET
npx wrangler secret put FRONTEND_BOT_TOKEN
npx wrangler secret put FRONTEND_BOT_WEBHOOK_SECRET
npx wrangler secret put EMAIL_ENCRYPTION_KEY
npx wrangler secret put THAIPAY_CONFIG_ENCRYPTION_KEY
npx wrangler secret put MAIL_API_URL
npx wrangler secret put MAIL_API_TOKEN
```

两层管理员密码必须是两条不同的高强度密码；第一层至少 8 位，第二层至少 12 位。Bot Token 必须分别创建：管理员 Bot 和会员 Bot 不得共用同一个 Bot Token。

`FRONTEND_BOT_USERNAME`、`FRONTEND_BOT_CHANNEL_URL`、`FRONTEND_BOT_VIP_CHAT_URL`、`FRONTEND_MINIAPP_URL` 作为非敏感配置写入 Worker Vars（或部署环境变量）。其中频道、VIP Chat、Mini App 地址必须是真实可访问地址。

邮件 API 未完成供应商字段映射和投递测试前，找回密码接口必须保持未配置状态，不得假报发送成功。

## 4. 构建与本地验收

```bash
npm ci
npm run typecheck
npm run verify:source
npm run build:web
```

任何命令失败都必须先修复再部署。静态预检、单元测试通过不代表已经完成真实浏览器、Telegram、邮件或资金渠道联调。

## 5. 部署新 Worker

在填入新 D1 ID 后，先执行 `npm run deploy:preflight`。占位 ID、旧 Worker/D1 名称或关闭真实支付/游戏结算开关都会被阻断。

```bash
npm run build:web
npx wrangler deploy
```

不要对旧 Worker 执行覆盖部署。新 Worker 应使用 `chanad-worker`。

## 6. 设置两套 Telegram Webhook

先登录手机端管理后台，进入 Telegram 机器人页面，分别执行：

- 设置管理员 Bot Webhook：`/api/telegram/webhook`
- 设置会员 Bot Webhook：`/api/telegram/frontend-webhook`

管理员 Bot 登录必须先发送第一层密码，验证通过后在 3 分钟内单独发送第二层密码；不识别管理员 Telegram ID。网页后台也使用两层固定密码验证。

会员 Bot 用于新用户注册、已有 Telegram 账户登录和通知。新注册成功后，会员 Bot 发送注册成功/频道/VIP Chat/安全中心图文引导，再单独发送用户名并置顶。只有 Telegram 注册或已绑定 Telegram 的用户会收到彩金、提现成功通知；通知失败不影响账务。

## 7. 资金开关

`ENABLE_REAL_PAYMENTS=true` 与 `ENABLE_REAL_GAME_SETTLEMENT=true` 必须保持开启。不得为了通过测试而关闭真实业务开关。真实支付渠道仍须分别完成接口配置、签名、幂等、对账与业务批准；THAIPAY 在后台单独验证并加密保存 Bot Token，但未完成独立支付协议验收前继续显示维护中，不创建交易。

## 8. 发布前门禁

- [ ] Worker 和 D1 均为 CHANAD 新建资源，无旧库绑定。
- [ ] 完整 0001–0036 迁移在空 D1 成功执行。
- [ ] 管理员 Bot 和会员 Bot 分别完成 webhook 验证。
- [ ] 两层管理员密码验证、失败限速、会话过期和审计通过。
- [ ] Telegram 新用户自动注册、9 位平台用户名、图片引导、用户名置顶通过。
- [ ] 已绑定 Telegram 用户登录和 Web 轮询授权通过；未安装 Telegram 的跳转/回退体验通过。
- [ ] 纯 Web 会员不被 Telegram 通知；绑定/Telegram 注册会员可收到通知。
- [ ] Telegram 通知故障不会阻断彩金、提现和账本。
- [ ] 钱包、充值、提现、投注、派彩、退款、重复回调及对账测试通过。
- [ ] 管理后台在真实 iOS/Android 手机浏览器完成操作验收。
- [ ] 邮件供应商、验证码投递和找回流程端到端验收通过。

## 9. 不允许的操作

禁止将 `bwin999` 或其他旧 D1 ID 填入新 Worker；禁止从旧库导入会员、钱包、交易、游戏或管理员数据；禁止把新项目绑定到旧 Worker；禁止未经完整验收就对外宣称功能已上线。
