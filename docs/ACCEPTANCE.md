# BWIN999 V10.3 验收记录

## V10.3 本轮实际验证（2026-12-13）

- `python3 scripts/v103_release_gate.py`：PASS（静态发布预检，不代表生产批准）。
- `python3 tests/integration/schema_security_checks.py`：PASS（含六家目录商、24 款老虎机目录、倍数范围/隐藏规则和封面资源检查）。
- `python3 tests/integration/v6_withdrawal_lock_checks.py`：PASS。
- `python3 tests/integration/game_zip_security_checks.py`：PASS（协议清单、SDK 资源、危险脚本拦截）。
- migrations `0001–0031`：本地 SQLite 内存数据库顺序执行 PASS；不代表 Cloudflare 远程 D1 已迁移。
- Browser SDK `node --check`：PASS。
- App、后台游戏目录、Worker 路由及游戏包校验服务的 TypeScript/TSX transpile 语法检查：PASS；不是完整类型检查。
- 示例游戏包：打包与本地 ZIP 校验 PASS。
- `npm ci`：依赖安装超时。`npm test`：55/58 PASS，3 个测试因缺少 `fflate` / `esbuild` 依赖无法启动；其余 55 项通过。
- `npm run build:web`：BLOCKED（`vite: not found`）。`npm run typecheck`：BLOCKED（缺少 `vite/client` 类型）。
- 没有执行远程 D1 迁移、Worker 部署、生产资金操作或真钱游戏结算。

## V10.3 新增游戏目录与接入

- 6 个游戏商（含 DOWIN GAMING），每家 4 款，共 24 款老虎机；新增 23 张 PNG 封面，Super Bull 沿用现有封面；4 家展示整数倍数（1000x–10000x），WILD 与 DOWIN GAMING 两家不展示倍数。
- 每家游戏商有独立图标、封面画风和倍数数字样式；自营游戏卡片左上角使用 WIN 标识。
- 首页热门推荐及“查看全部游戏”入口；老虎机分类显示游戏商图标与二级筛选，默认全部老虎机按倍数降序。
- 新增后台游戏目录编辑：名称、封面、游戏商、倍数、自营、热门推荐、上架/启用/可见状态。
- 统一 `bwin999-game-v1` manifest、官方浏览器 SDK（含 Super Bull）、balance/round/history/close RPC 能力和 `line-v1` 服务端数学配置验证；上传包必须包含 SHA-256 完全匹配的官方 SDK。
- 24 款目录游戏初始为维护/未发布状态；上传真实游戏包并通过审核发布后才可玩。manifest 倍数必须与 math.json 的最高赔付倍数一致。

---



## 本轮源码修改后的实际验证（2026-12-12）

- `python3 scripts/v103_release_gate.py`：PASS（静态发布预检；不代表生产批准）。
- `python3 tests/integration/schema_security_checks.py`：PASS。
- `python3 tests/integration/v6_withdrawal_lock_checks.py`：PASS。
- `python3 tests/integration/game_zip_security_checks.py`：PASS。
- `npm run test:dowin-engine`：10/10 PASS。
- 全部 21 份 D1 SQL 迁移在本地 SQLite 内存数据库按顺序执行：PASS。此结果不等于 Cloudflare 远程 D1 已验证。
- `npm test`：42/43 PASS；`tests/unit/v9_flows.test.mjs` 因依赖 `esbuild` 未完整安装而 BLOCKED。安装依赖过程超时，本轮未将其标记为通过。
- `npm run build:web`：NOT RUN（Vite 依赖未完整安装）。
- `npm run typecheck`：NOT RUN（依赖未完整安装）。
- Cloudflare 生产环境、远程 D1、真实支付与真实游戏结算：NOT RUN；没有部署或执行真实交易。

## 本轮美术变更

- 新增 10 张独立主题 WebP 游戏封面，并通过迁移 `0021_v9_visual_asset_refresh.sql` 更新前五款 Slot 与前五款 3D Lottery 的封面路径；迁移不改变游戏上架或可玩状态。
- 重制 VIP0–VIP5 徽章、8 个头像，新增 VIP 横幅和 12 个老虎机符号 SVG。
- VIP 页面接入新 VIP 横幅及当前等级徽章。
- 其余新符号素材作为资源库交付，尚未宣称已接入 Super Bull 游戏内部转轴。

## 已修复的工程问题

- V8 静态发布门禁改为 V9 门禁，并更新工作流引用。
- D1 `database_name`、Worker 迁移命令及 CI 迁移命令统一为 `bwin999`。
- 根项目及所有工作区版本、lockfile 工作区版本统一为 `9.1.0`。
- 工程根目录统一为 `BWIN999_V9.1_SOURCE`。
- 重新生成 `SOURCE_SHA256SUMS.txt`，并提供 `scripts/update_source_checksums.py`。

## 尚未完成的发布验收

必须在依赖完整安装后重新执行 `npm ci`、`npm test`、`npm run build:web`、`npm run typecheck`；随后在独立 staging Cloudflare 环境验证远程 D1 迁移和完整 E2E。生产环境变量未被修改，两个真实功能开关继续保持默认关闭。

## V10 验收清单（逐项自测）
1. `npm ci && npm run typecheck && npm run verify:source && npm run build:web` 全部通过。
2. 测试库：注册→绑定姓名/交易密码/收款账号→充值→后台通过→玩 Super Bull→提现→后台确认→再提现；「资金对账」应显示一致。
3. 在 wrangler 把 ENABLE_REAL_GAME_SETTLEMENT 改 "false" 部署：进入游戏应提示维护；改回 "true" 恢复。
4. 后台上传 games/super-bull 打包的 ZIP（改 gameCode/version）→发布→前台出现并可玩→回滚旧版。
