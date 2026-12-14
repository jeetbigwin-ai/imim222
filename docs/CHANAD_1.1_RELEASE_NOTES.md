# CHANAD 1.1 — Engineering notes

## Included in this source branch

- Product/workspace version set to `1.1.0`.
- Original single-letter C circular emblem (`chanad-c-orb.svg`) with layered sea-glass and champagne finish; the C itself is static. The obsolete two-letter CA asset was removed from the 1.1 asset set.
- Updated shared splash overlay: fixed emblem, rotating outer orbit only.
- New layered anime-inspired beach login illustration with independently moving wave bands, spray droplets, a smiling girl blink, and a surfer shifting/turning with the board; it is an SVG scene, not a vertically bobbing flat image.
- Independent full-screen login presentation with translucent glass panel, login/register form, forgot-password support guidance, register shortcut, and customer-support feedback panel.
- Login/register submission now activates the shared full-screen loader and catches network errors. Foreground resume triggers a data refresh through browser visibility/pageshow lifecycle signals; browsers do not expose a reliable OS-crash callback.
- Login-page feedback API, additive D1 migration, hashed-IP short-window abuse throttling, and Chinese admin feedback inbox with status and notes.
- Deposit selector exposes THAIPAY (HOT), Thai QR and USDT. THAIPAY/USDT are maintenance-only placeholders and do not create orders; existing deposit order submission remains under Thai QR. Wallet summary now prioritizes available balance, separately labels frozen/pending funds, and clarifies those funds cannot be withdrawn or wagered.
- Game interface development guide and CHANAD-only THAIPAY Bot API contract.

## Explicitly not claimed as complete

- The illustration is a hand-authored vector scene prototype. It is not yet a production-grade frame-by-frame anime character animation or a complete exportable slot-symbol art pack.
- The coastal Thai-inspired visual system is applied to the login scene, shared navigation, floating actions, and wallet summary; a full screen-by-screen visual overhaul of every member page and all campaign/game artwork remains incomplete. Thai/English localization across every member screen also remains incomplete.
- Password recovery remains a support-guided placeholder; no fake password reset is performed.
- THAIPAY Bot token verification, secure secret write, handshake, payment/withdrawal adapters and live transaction processing are not implemented. THAIPAY remains disabled/maintenance.
- USDT payment processing is not implemented; the option remains maintenance-only.
- Full Telegram Mini App/Bot login, referral, red-envelope, VIP chat, broadcast, and commission lifecycle items in the wider 1.1 backlog are not all complete.
- No remote database migration, production deployment, or real transaction was performed.

## Migration

`0033_chanad_feedback_inbox.sql` creates only the new `customer_feedback` table and index. It does not delete or rewrite existing user, wallet, payment, withdrawal, game or ledger rows.

## Verification record for this source handoff

- `scripts/chanad_v11_release_gate.py`: PASS (static preflight only).
- `npm run test:integration`: PASS, including the new additive feedback migration preservation test.
- `npm run test:dowin-engine`: PASS (10 tests).
- Available unit suites: PASS (62 tests across the suites whose dependencies were present).
- TypeScript syntax transpilation: PASS for the changed App, SplashLoader, admin feedback component and Worker entrypoint. This is syntax validation, not a full project typecheck.
- Full `npm run build:web` / `npm run typecheck`: NOT VERIFIED. `npm ci` did not finish in this environment and the Vite executable/types were unavailable.
- Three existing unit suites (`v10_features`, `v10_funds_lifecycle`, `v9_flows`) could not run because the interrupted dependency installation left `fflate` / `esbuild` unavailable. They were not counted as passing.
- No remote D1 migration, Worker deployment, live THAIPAY connection or real payment/withdrawal was performed.
