# CHANAD 1.4 Engineering Notes

## Implemented in this development snapshot

### New-project deployment isolation
- New Worker name: `chanad-worker`.
- New D1 name: `chanad-production`.
- `database_id` remains an explicit placeholder until the operator creates a brand-new D1 database.
- Worker migration scripts target only `chanad-production`.
- Payment and game-settlement variables remain `true` in the new Worker template.
- No legacy D1 ID is configured, imported, or referenced as a binding.

### Member registration and Telegram authentication
- Web registration now requires only username and password; invite code is optional. Email is no longer shown or required on the registration screen and can be bound later in Security Center. A referral code is generated for every newly created account, and the account receives its `user_security` row at creation.
- `POST /api/auth/telegram/miniapp` verifies signed Telegram Mini App `initData`, enforces freshness, and records a replay digest before issuing a session.
- `POST /api/auth/telegram/challenge` creates a random 192-bit, ten-minute, single-use Bot login challenge; only its SHA-256 digest is stored.
- The returned `t.me` deep link carries the one-time challenge as the Bot `start` parameter.
- `POST /api/telegram/frontend-webhook` requires the dedicated frontend Bot webhook secret and only accepts private chats whose chat ID matches the sender ID.
- Telegram users without an existing link receive a new member record and immutable nine-character alphanumeric username. A random inaccessible bootstrap password is stored as a password hash; `telegram_password_setup_required=1` forces the member to set a real login password in Security Center.
- Existing Telegram-linked users authenticate to their existing account. Eight-character referral codes in Telegram `start` / Mini App `start_param` are applied when a new member is created.
- The browser polls the challenge and receives a session only after the Bot webhook marks the challenge complete. The poll consumes the challenge atomically.
- Existing Web members can bind one Telegram identity through Security Center using a separate one-time `BIND` challenge. A Telegram identity and a CHANAD account cannot be linked to multiple accounts.
- Registration onboarding uses five static PNG messages: registration success, channel/free-bonus guidance, VIP Chat, periodic surprises, and password/security guidance. The username is sent separately and pinned. This is only sent on first registration.

### Telegram notifications
- Successful reward dispatch, reward credit and withdrawal payout create idempotent member-notification outbox entries.
- Manual reward dispatch creates the platform reward record first, then schedules best-effort Telegram notices to linked Telegram accounts.
- Reward claim success and withdrawal `PAID` transitions schedule Telegram notices.
- Pure Web accounts have no `telegram_user_links` row and are skipped.
- Telegram sends use an idempotent outbox, attempt immediate delivery, retry failures on the one-minute scheduled worker (up to ten attempts), and never roll back or block the wallet/ledger operation.

### Two-layer administrator access
- Admin web login requires `ADMIN_PASSWORD` and `ADMIN_SECOND_PASSWORD`.
- Admin Bot login verifies the first password, stores a three-minute challenge, then requires the second password in a separate message.
- Bot password messages are deleted best-effort. Bot sessions last 12 hours; second-layer failures are capped at five attempts per challenge.
- No Telegram user-ID allow-list is used. Sessions are keyed by chat and only created after both passwords pass.

### THAIPAY interface reservation
- The mobile admin Payment page has a separate THAIPAY section. It accepts a dedicated Bot Token, validates it with Telegram `getMe`, and stores only AES-GCM ciphertext using `THAIPAY_CONFIG_ENCRYPTION_KEY`.
- The token cannot be reused from either the member Bot or admin Bot. No payment/withdrawal order endpoint is enabled; the status remains `MAINTENANCE` and `transactions_enabled=0`.

### Mobile admin improvements
- Mobile navigation uses a compact section selector.
- Main content, cards, form controls, drawers, and horizontally scrolling data tables have narrow-screen and touch-target styles.
- This is a responsive code change; iOS/Android physical-device acceptance has not yet been performed.

## Required Worker configuration

Secrets:
- `ADMIN_PASSWORD`
- `ADMIN_SECOND_PASSWORD`
- `ADMIN_BOT_TOKEN`
- `ADMIN_BOT_WEBHOOK_SECRET`
- `FRONTEND_BOT_TOKEN`
- `FRONTEND_BOT_WEBHOOK_SECRET`
- `IP_HASH_SECRET`
- `EMAIL_ENCRYPTION_KEY`
- `THAIPAY_CONFIG_ENCRYPTION_KEY`
- `MAIL_API_URL`
- `MAIL_API_TOKEN`

Non-secret Worker Vars:
- `FRONTEND_BOT_USERNAME`
- `FRONTEND_BOT_CHANNEL_URL`
- `FRONTEND_BOT_VIP_CHAT_URL`
- `FRONTEND_MINIAPP_URL`

The admin and member Bots must be different Bot tokens. The public image paths under `/assets/telegram/` must be reachable by Telegram's servers.

## Not yet verified / release blockers

- No new Cloudflare D1 has been created in this work session; the new ID placeholder must be replaced after creation.
- No new Worker has been deployed.
- No Telegram Bot token or webhook has been configured in this session; real Telegram end-to-end authentication, deep-link opening, image delivery, message pinning, Bot blocking, and notification delivery remain unverified.
- The admin two-password flow has not been exercised against the live Telegram Bot API.
- The full TypeScript typecheck and Vite build could not run because dependencies were only partially materialized and this environment could not resolve `registry.npmjs.org`. Global TypeScript transpile parsing reported zero syntax errors across 39 TS/TSX files.
- The unit test suite has dependency-related failures because `esbuild` and `fflate` are absent. Tests that do not need those packages pass; do not treat the full unit suite as passed.
- Email provider credentials, ThaiQR/USDT provider credentials, and game-provider credentials still require real operator configuration and live handshake tests.
- Full Thai/English localization and all-screen UX functional review are not yet complete.
- Full mobile physical-device acceptance and full financial/game end-to-end tests remain outstanding.

This document does not certify the 1.4 snapshot as production-ready. Deployment remains blocked until all release gates in `docs/DEPLOYMENT.md` pass.
