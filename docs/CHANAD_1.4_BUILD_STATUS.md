# CHANAD 1.4 Build Status — development snapshot

Generated from the actual source tree in this work session.

## Checks executed

| Check | Result | Detail |
|---|---|---|
| Static release preflight | PASS | `python3 scripts/chanad_release_gate.py` |
| Fresh D1 migration chain | PASS | All SQL migrations 0001–0036 applied to in-memory SQLite |
| Schema/security integration | PASS | `schema_security_checks.py` |
| Feedback migration integration | PASS | `chanad_feedback_migration_check.py` |
| 1.3 account recovery/announcement migration | PASS | `chanad_v13_migration_check.py` |
| 1.4 Telegram/auth/notification integration | PASS | `chanad_telegram_auth_check.py` |
| Withdrawal lock integration | PASS | `v6_withdrawal_lock_checks.py` |
| Game ZIP security integration | PASS | `game_zip_security_checks.py` |
| Targeted Node tests | PASS | 19/19 |
| Full Node unit suite | PARTIAL | 76/79; three test files could not load missing packages (`esbuild`, `fflate`) |
| TypeScript syntax parsing | PASS | 39 TS/TSX files, zero syntax diagnostics using global TypeScript transpile parser |
| Full TypeScript typecheck | NOT RUN | Dependency tree is incomplete |
| Vite production build | NOT RUN | `vite` and related packages are not fully installed |
| Live Telegram Bot API | NOT RUN | New Bot tokens/secrets are not configured in this session |
| Cloudflare D1 creation/migration | NOT RUN | No new D1 ID has been provisioned in this session |
| Worker deployment | NOT RUN | Intentionally not deployed |

## Dependency installation issue

`npm ci` could not complete because this environment could not resolve `registry.npmjs.org`. The missing packages are not reported as test passes; they remain explicit blockers. Once network/package registry access is available, run `npm ci`, `npm run typecheck`, `npm run build:web`, and `npm test` again.

## Deployment gate

`npm run deploy:preflight` is intentionally expected to fail until a brand-new Cloudflare D1 database is created and its new UUID is placed in `worker/wrangler.toml`. It currently reports `NEW_D1_DATABASE_ID_NOT_CONFIGURED`. This prevents accidental deployment against an old database.

## Remaining functional release blockers

- Complete Thai/English localization across every member-facing page and component; the current language toggle still only localizes selected areas.
- Configure and implement the USDT deposit channel (TRC20 address, THB/USDT quote rule, transaction-hash/proof flow and manual/automated confirmation policy) before enabling it; it currently remains unavailable in the UI.
- Full mobile-device acceptance of every admin workflow, not only responsive layout changes.
- Confirm real email provider configuration and end-to-end account recovery delivery.
- Confirm ThaiQR and USDT provider/wallet configuration and real end-to-end deposit/withdrawal behavior; THAIPAY Bot Token identity validation is available in admin and encrypted at rest; transaction adapter remains disabled and the member UI stays in maintenance.
- Live Telegram tests with two distinct Bot tokens: web deep-link login, Mini App `initData`, Bot registration, referral deep links, image delivery, username pinning, Security Center binding, and outbox retries.
- Full financial ledger, game settlement/provider, VIP/affiliate, bonus, announcement and notification regression suite after dependencies are restored.

This snapshot is not certified as production-ready. It does not yet meet the user's final condition that the next development round should only need artwork improvements.
