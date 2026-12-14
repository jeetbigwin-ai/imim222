# CHANAD 1.3 工程变更与上线门禁

## 已落入源代码

- 版本号更新为 1.3.0。
- 新增 `0034_chanad_v13_account_recovery_announcements.sql`，只增加列、索引和表；不删除或重写会员、钱包、订单、账本数据。
- 找回密码后端顺序：账户查询与图形验证码 → 邮箱验证码 → 资金提现密码 → 新密码及二次确认 → 原会话失效 → 新会话自动登录。
- 邮箱验证码 6 位、10 分钟过期、一次性使用、失败次数限制；同账户发送间隔 60 秒；每次发送均要求一次性图形验证码。
- 图形验证码随机采用两套视觉布局，底层有 CA 艺术字与纹理/渐变背景，上层显示数字。答案由服务端生成、哈希并校验；前端/AI 不参与决定答案。
- 新注册邮箱与安全中心新绑定邮箱使用 AES-GCM 密文和 keyed lookup hash；前端只拿脱敏邮箱。老会员历史明文邮箱未被本次迁移改写，需要独立、可回滚、经授权的加密回填任务。
- 安全中心新增邮箱绑定：登录会话、图形验证码、邮件验证码确认；邮箱已绑定后显示脱敏地址。
- 公告弹窗按序号记录会员确认；修改序号即新标识；图片比例固定为 16:9，建议上传 1200×675；会员逐条确认，不提供一键全部关闭。
- URL 查询参数只保留 Telegram WebApp bootstrap 白名单，其余参数触发回到主页；不能将其视为 SQL 注入防护的替代品，后端仍须参数化查询。
- 登录、注册、找回密码输入框提供显示/隐藏密码控件。

## Worker Secrets / 配置

必须在部署前设置：

- `EMAIL_ENCRYPTION_KEY`：至少 32 个随机字符，用于 AES-GCM 加密和邮箱查找 HMAC。
- `MAIL_API_URL`：HTTPS 邮件服务发送接口。
- `MAIL_API_TOKEN`：邮件服务认证 Token。

邮件服务请求目前按 JSON `{to, subject, text}` 发送；真实邮件供应商的字段映射、发件人身份、退信和投递状态回调需在供应商确定后完成适配。未配置时 API 返回 `EMAIL_SERVICE_NOT_CONFIGURED`，不会假报发送成功。

## 尚未完成 / 不得宣称完成

- Telegram Mini App 会员登录和 Bot 授权登录双端链路仍需独立实现；现有 `initData` 验签函数不等于会员登录完成。
- 邮箱供应商尚未指定，真实邮件投递未验证。
- 老会员邮箱明文加密回填尚未执行。
- 公告图片上传器与尺寸自动校验尚未完成；当前后台接收本地资源路径并验证路径安全。
- Telegram Mini App 三小时抑制目前由前端 WebApp 检测和本地时间标记实现，仍需真机 Mini App 验收。
- 本次未执行完整 Vite build、全量 TypeScript typecheck、真实邮件发送或浏览器真机测试。

## 生产安全

未部署 Worker、未执行远程 D1 migration、未修改生产数据、未执行真实支付或游戏结算。生产迁移必须另行取得明确授权。

## API endpoints added

- `POST /api/auth/recovery/start`
- `POST /api/auth/recovery/verify-email`
- `POST /api/auth/recovery/verify-trade-password`
- `POST /api/auth/recovery/reset-password`
- `GET /api/user/security/email`
- `POST /api/user/security/email/send`
- `POST /api/user/security/email/verify`
- `POST /api/user/announcements/:number/acknowledge`

All authenticated endpoints resolve the server-side user session. Recovery and binding codes are stored as keyed HMAC digests, not plaintext. CAPTCHA challenges are one-use and now lock after five incorrect attempts.

The two CAPTCHA appearances are deterministic SVG templates selected randomly at challenge creation. AI-generated visual templates are not dynamically generated at runtime; additional artwork variants can be added as reviewed static templates.
