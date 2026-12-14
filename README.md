# CHANAD Platform — 1.5.1

CHANAD 1.5.1 continues the 1.3 engineering baseline. It preserves the existing game host wire protocol and financial service code while adding Telegram member login challenge and Bot registration flow, new-account image onboarding, one-time Telegram session handoff, Telegram-only member notifications, two-layer fixed-password admin access, mobile-first admin navigation, and fresh-project deployment isolation. This is an engineering milestone, not a claim that every member screen has completed a full visual redesign or localization pass.

## Workspace

- `apps/web` — member Mini App / web frontend and Chinese admin console.
- `worker` — Cloudflare Worker API and D1 migrations.
- `packages/game-sdk` — iframe game host SDK (legacy wire protocol retained for compatibility).
- `packages/shared` — shared business utilities.
- `packages/dowin-engine` — in-house game engine.
- `docs/CHANAD_1.1_GAME_INTERFACE_DEVELOPMENT_GUIDE.md` — game interface rules and AI development guide.
- `docs/CHANAD_THAIPAYBOT_API_CONTRACT_V1.md` — CHANAD-only THAIPAY Bot integration contract.
- `docs/CHANAD_1.1_RELEASE_NOTES.md` — 1.1 baseline notes.
- `docs/CHANAD_1.3_ENGINEERING_NOTES.md` — 1.3 account recovery and announcement rules.
- `docs/CHANAD_1.4_ENGINEERING_NOTES.md` — Telegram identity, member notifications, two-layer admin authentication and mobile admin console.
- `docs/CHANAD_1.4_RELEASE_MANIFEST.md` — verified scope and remaining release blockers.
- `docs/CHANAD_1.4_BUILD_STATUS.md` — actual test results, build limitations and outstanding functional gates.

## Requirements

- Node.js 22+
- npm 10+

## Commands

```bash
npm ci
npm run typecheck
npm run build:web
npm test
npm run test:dowin-engine
npm run test:integration
```

## Current scope boundary

- Login artwork is a layered SVG scene prototype with independently animated surf/wave elements; it is not yet a production frame-by-frame character animation or a finished slot-symbol sprite pack.
- Login/register and login feedback have Thai/English switching. Full Thai/English localization and a screen-by-screen visual redesign remain follow-up work.
- THAIPAY remains maintenance-only. Version 1.5.1 adds the dedicated admin dashboard, platform status endpoint and signed callback inbox. Live TRON signing/broadcast, deposit settlement, withdrawal payout, UID transfers and the THAIPAY Mini App are not yet implemented.
- Account recovery now has email-code and trade-password verification stages, but actual email delivery requires a configured HTTPS mail provider. Existing pre-1.3 plaintext email rows still require a separately authorized encryption backfill.
- Telegram member login supports signed Mini App initData and one-time Bot deep-link authorization; existing Web accounts can bind Telegram from Security Center. Live webhook validation still requires a new deployment and two real Bot accounts.
- New Telegram accounts receive a generated 9-character immutable username, random inaccessible bootstrap password, first-login password setup requirement and image-only onboarding; the username is sent separately and pinned.
- Telegram payout notices are best-effort only for Telegram-registered or linked members. Pure Web members are not sent Bot messages; Telegram failures do not change ledger outcomes.
- Admin web console and admin Bot now require two separate fixed passwords. The admin Bot uses a short-lived second-step challenge and no Telegram ID allow-list.
- Mobile admin navigation, touch targets, cards and responsive table scrolling have been improved; physical-device acceptance remains outstanding.

## Safety

Every deployment must create a new isolated CHANAD D1 database named `chanad-production` and a new `chanad-worker`. Never bind to, read, migrate, import, or reuse any legacy database. Real payment/game-settlement switches remain enabled. Never deploy until the full local gate passes. See `docs/DEPLOYMENT.md`; `npm run deploy:preflight` blocks until a new D1 UUID is configured.

THAIPAY is intentionally disabled. Its guide is a future integration contract, not evidence of a live payment integration. Never place Telegram Bot Tokens or signing secrets in source control, D1 plaintext settings, frontend code, or logs.


## Account recovery security configuration

New registrations store email addresses as AES-GCM ciphertext plus a keyed lookup digest. Configure `EMAIL_ENCRYPTION_KEY` (at least 32 characters) as a Cloudflare Worker Secret before enabling registration. Configure `MAIL_API_URL` (HTTPS only) and `MAIL_API_TOKEN` to enable recovery email delivery; until configured, recovery intentionally returns `EMAIL_SERVICE_NOT_CONFIGURED` and does not claim that a message was sent. Existing pre-1.3 plaintext email rows require a controlled, separately verified encryption backfill; migration `0034` does not rewrite existing member data.

Migration `0034_chanad_v13_account_recovery_announcements.sql` creates recovery challenge/IP-limit tables, per-account announcement acknowledgement records, announcement sequence numbers, and encrypted-email columns. Migration `0035_chanad_telegram_auth_and_admin_two_factor.sql` adds Telegram login/bind challenges and two-step admin Bot login state. All migrations are intended for a newly created CHANAD database only.
