# CHANAD 1.5.2 — 超级公牛接口检测与修复报告

## 一、检测结论

平台宿主 `apps/web/src/services/gameHostBridge.ts` 与官方浏览器 SDK `packages/game-sdk/browser/bwin999-game-sdk.js` 使用同一协议：`bwin999-game-v1`，消息类型为 `BWIN999_GAME_READY`、`BWIN999_GAME_REQUEST`、`BWIN999_GAME_RESPONSE`。SDK 文件 SHA-256 与 Worker 游戏包校验器内置的官方哈希一致。因此本次没有另造协议，也没有替换服务端结算接口。

发现并修复了以下接入问题：

1. **静态游戏入口文件过期**：数据库迁移中的旧入口为 `/games/super-bull/index.html`，但 `apps/web/public/games/super-bull` 与独立游戏包 `games/super-bull` 内容不一致，静态副本缺少官方 SDK，且视觉代码仍是旧版多行显示。已将静态入口同步为当前游戏包版本，并一并同步 SDK、音效和资源。
2. **请求超时错误码不一致**：游戏重试逻辑检查 `HOST_TIMEOUT`，官方 SDK 实际抛出 `GAME_HOST_REQUEST_TIMEOUT`。已统一为 SDK 的真实错误码，并保持重试使用同一幂等键。
3. **游戏内退出绕过确认**：旧按钮先调用 `close` 再通知宿主，导致确认前会话就可能关闭。现改为先向宿主发出关闭请求，由 CHANAD 宿主弹出确认；用户确认后再由宿主清理会话。
4. **启动错误提示指向旧平台**：超时提示已改为 CHANAD，并补充常见宿主握手错误的泰文提示。
5. **版本门禁脚本过期**：旧静态门禁仍把工程版本写死为 1.5.1，已修正为当前 1.5.2。

## 二、结算与数学边界

- 游戏画面使用三列、每列只显示一个符号；结果展示取服务端 `window` 每列的中间位置。
- 服务端仍返回并验证既有三列数学窗口；本次没有修改 `math.json`、赔率、RTP、随机结果生成或钱包记账。
- 余额、下注、历史、关闭仍通过 CHANAD 宿主 SDK 代理；游戏客户端不直接访问 D1，也不持有会员或游戏会话令牌。

## 三、已完成验证

- 官方游戏 SDK 哈希与平台校验器一致。
- 游戏包本地校验器通过，包内 15 个文件，ZIP 完整性检查通过。
- `node --check`：游戏 JS 与数据 JS 语法通过。
- CHANAD 1.5.2 源码门禁通过。
- CHANAD 1.5 静态预检通过。
- 游戏 ZIP 安全与 SDK 检查通过。
- Super Bull 定向单元测试：7/7 通过。
- 完整单元测试：78/81 通过；另外 3 个测试套件因当前环境未安装 `esbuild` 而无法启动，并非断言失败。

## 四、尚未完成 / 部署前阻断项

- `npm run build:web` 当前无法执行：工作目录未安装依赖，缺少 `vite`。
- 完整 `npm test` 仍有 3 个套件因缺少 `esbuild` 无法启动。
- 尚未连接用户的 GitHub、Cloudflare 或生产 D1；未进行真实 iPhone Safari、线上 Worker、真实用户余额及结算联调。
- 因此本报告是源码与游戏包级修复，不代表已部署或已通过生产验收。安装锁定依赖并完成构建、部署到测试环境、端到端验收后，才能确认可上线。

## 五、建议验收顺序

1. 在 CHANAD 工程目录执行 `npm ci`。
2. 执行 `npm run build:web`、`npm test`、`npm run test:integration` 和 `npm run typecheck`。
3. 将修复后的 Worker/Web 工程部署到测试环境，确保静态入口 `/games/super-bull/index.html` 可加载。
4. 从 CHANAD 登录态进入游戏，检查启动握手、余额、下注、逐列停止、历史、关闭确认与会话清理。
5. 通过后再考虑正式发布；不要通过客户端开关绕过服务端结算校验。
