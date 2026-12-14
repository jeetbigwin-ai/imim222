# CHANAD 1.4 Development Manifest

- Product version: `1.4.0`
- Baseline: actual source from `CHANAD_1.3_DEV_SOURCE.zip`
- New migrations: `0035_chanad_telegram_auth_and_admin_two_factor.sql`, `0036_chanad_thaipay_bot_config.sql` (Telegram login/bind, admin second-step challenge, IP rate limits and notification outbox)
- New Worker target: `chanad-worker`
- New D1 target: `chanad-production` (database ID intentionally unset; deployment preflight intentionally blocks until a new ID is supplied)
- New Telegram member onboarding PNGs: `registration-success.png`, `channel-guide.png`, `vip-chat-guide.png`, `surprise-guide.png`, `security-guide.png`
- New Security Center component: `TelegramSecurityCard.tsx`
- New Bot Mini App SDK script and signed `initData` login route
- New integration check: `tests/integration/chanad_telegram_auth_check.py`

## Verified in this work session

- Static release preflight: PASS.
- Full SQL migration chain 0001–0036 in in-memory SQLite: PASS.
- Existing schema/security, feedback, 0034 migration, withdrawal lock and game ZIP security integration checks: PASS.
- Telegram auth/admin schema and source invariants: PASS.
- Global TypeScript transpile parse: 39 TS/TSX files, zero syntax diagnostics.

## Not verified

- Full TypeScript typecheck and Vite production build.
- Full Node unit suite (missing local `esbuild` and `fflate` packages; tests that need them fail to load).
- Live Cloudflare D1 creation/migration, Worker deployment, Telegram webhook, Bot API sends/pins, email delivery, real payment and game-provider integration, physical-device acceptance.

## Deployment restriction

This is a development source snapshot, not an authorization to deploy. Follow `docs/DEPLOYMENT.md`; create new isolated Cloudflare resources and never bind to legacy databases or Workers.
