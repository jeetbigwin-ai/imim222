# CHANAD 1.3.0 Development Source Manifest

## Scope delivered in this source milestone

- Staged account recovery: bound email code, trade withdrawal password, double-entry new password, automatic new session.
- Security Center email binding with masked status, CAPTCHA and one-time email code.
- AES-GCM encrypted storage and keyed lookup for newly registered / newly bound email addresses.
- Two randomized CA-layer CAPTCHA SVG designs; five wrong attempts invalidate a challenge.
- Per-member, per-announcement-number acknowledgement; image-only 16:9 popup; sequence edits become a new push key.
- Browser query-string guard with Telegram WebApp bootstrap allowlist.
- Password show/hide controls on login, registration and recovery reset.
- Additive D1 migration 0034 and integration preservation test.

## Validation performed

- 34 D1 migration files applied sequentially to an isolated SQLite database: PASS.
- Migration 0034 preservation test with pre-existing member, wallet balance, ledger row and announcement: PASS.
- `npm run test:integration`: PASS (release preflight, schema/security, feedback migration, 1.3 migration preservation, withdrawal locks, game ZIP security).
- Available Node unit suites: 69/69 PASS. Three dependency-backed suites were not run because package installation was unavailable in this environment (`esbuild` / `fflate` missing).
- `npm run test:dowin-engine`: 10/10 PASS.
- TypeScript/TSX syntax transpilation: 36/36 PASS. This is syntax transpilation, not full `tsc --noEmit` type checking.
- Full Vite build, real browser/iPhone/Android tests, and live email delivery: NOT VERIFIED.

## Required configuration before release

Set Cloudflare Worker Secrets `EMAIL_ENCRYPTION_KEY` (32+ random characters), `MAIL_API_URL` (HTTPS), and `MAIL_API_TOKEN`. The mail adapter currently sends JSON `{to, subject, text}`; it must be mapped to the chosen provider and delivery tested before enabling account recovery.

Existing pre-1.3 plaintext email values are intentionally preserved. A separately authorized encryption backfill is required if those historical values must also be encrypted at rest.

## Explicitly not completed

- Telegram Mini App member login and Telegram Bot authorization login are still not implemented as complete end-to-end member authentication flows.
- Telegram Mini App 3-hour announcement suppression uses a client-side account-keyed time marker and requires real Mini App device validation.
- Admin image upload and server-side pixel-dimension validation are not yet built; the current admin form accepts a managed asset path and displays the 1200×675 / 16:9 rule.
- Runtime AI generation of CAPTCHA artwork is not implemented; two reviewed static templates are selected randomly.
- Full Thai/English localization and screen-by-screen frontend art redesign remain outstanding.

## Production status

No Worker deployment, no remote D1 migration, no production data modification, no real payment, withdrawal or game settlement was performed. This is a development source milestone, not production approval.
