# BWIN999 V10.2 — Development status

This is an incremental development branch based on the uploaded `BWIN999_V10_1 2.zip`. It is not deployed and is not approved for production use.

## Implemented in this working batch

- Registration form reduced to username, password, email, and optional invitation code.
- Username and password are validated on both client and server: at least 9 characters, ASCII letters and digits only, with uppercase, lowercase, and a digit required.
- Email format is validated against a curated list of common consumer mailbox domains and unique email addresses are enforced in D1.
- CAPTCHA is no longer mandatory on the first registration attempts. It is requested after repeated registration attempts from the same IP; existing IP rate limiting remains active.
- Optional invitation code is validated and bound to its inviter during account creation when a valid referral code is supplied.
- Added a server-calculated fixed 2.5% turnover rebate, with a 15-minute claim cooldown, wallet-ledger credit, immutable claim history, and 30-day totals. The player page refreshes its rebate data every 15 minutes while open.
- Rebuilt the home balance/action panel into a compact profile-and-balance strip with deposit, withdrawal, rebate, and rewards shortcuts; added the domain marquee.
- Replaced the brand mark with a sharper WIN monogram, hid the wordmark outside the home page, and routed the top-right trophy to the commission center.
- Added a direct customer-support entry to login and registration.
- Added backend category support for slots, lottery, fishing, sports, and baccarat, while preserving legacy lottery data.
- Check-in screen labels and messages are now Thai.
- Full-screen boot loader simplified to the BWIN logo with a single orbiting ring; it remains reserved for initial boot / major load. Login and ordinary data refreshes no longer re-trigger the full-screen loader, and check-in claims use a compact logo spinner.
- Removed the global unauthenticated click blocker so public game browsing, activity browsing, and customer support can be used without login; protected actions still route to login.
- iOS input font sizing and overscroll behavior reinforced to avoid focus zoom and horizontal page drift.

## New database migration

- `0028_v102_registration_email.sql`: nullable `users.email` for existing-account compatibility plus case-insensitive unique index.
- `0029_v102_rebate_claims.sql`: immutable rebate claim history and idempotency constraints.
- `0030_v102_game_categories.sql`: adds fishing, sports, and baccarat categories while preserving the legacy lottery category alias.

## Verification performed

- `npm run test:integration`: PASS (static preflight and existing integration checks).
- Targeted check-in, favorites, and game-presentation tests: PASS.
- New V10.2 registration and rebate-policy tests: PASS.
- TypeScript transpile/syntax check for modified TSX/TS files: PASS.
- Full `npm test` could not complete because dependency installation timed out and `fflate` / `esbuild` are unavailable in this environment. The run also exposed a legacy test that expected Chinese check-in copy; that assertion was updated to Thai.
- Vite production build and full TypeScript typecheck were not run because dependencies could not be fully installed.

## Not yet implemented

The remaining V10.2 specification still requires additional development: image-led account menu and real-person customer-support artwork; bank/USDT account binding and security-center workflows; 30-day ledger filtering; VIP detail and check-in reward linking; eight-cell reward frame animation; campaign CMS automation; eight-provider / 80-slot cover catalogue and self-operated lottery/fishing/baccarat cover art; Super Bull paytable/reel/idle/audio/exit polish; game bet-history replay; and the expanded admin risk/operations controls.

No production database migration, Worker deployment, or production configuration change has been performed by this development batch.
