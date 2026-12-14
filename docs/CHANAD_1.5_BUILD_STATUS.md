# CHANAD 1.5.1 — Build Status

## Included in this source update

- Added configurable deposit channels: fixed `THAIQR`, `USDT`, `THAIPAY`, plus administrator-defined custom channels.
- Added channel icon validation (PNG, exactly 96×96, maximum 64 KB), pin/recommend flags, collision-safe pin order, deposit limits, promotion percentage and eligibility thresholds.
- Added USDT network configuration and wallet/address display. USDT remains disabled until an administrator supplies the network and wallet details.
- ThaiQR and USDT use the same server-side unique payable-amount calculation and deposit-order/proof lifecycle. THAIPAY remains explicitly maintenance-only and cannot create a deposit order.
- Added module-local deposit-order loading indicator and fixed the payment confirmation phrase to match the Worker contract.
- Added three announcement presets (9001–9003) in the admin content panel. They save as drafts with a text placeholder until an administrator configures a local image. A popup announcement cannot be published without an image.
- Added a textured HOT flame asset and fixed channel icon assets.

## Verification performed

- `tests/integration/deposit_channel_configuration_check.py`: PASS against a fresh SQLite database using migrations 0001, 0002 and 0037.
- Focused Node tests (`deposit_channel_configuration`, `chanad_release`, `chanad_v13`, `v6_contract`): 22 passed, 0 failed.
- The full Node test suite was attempted. Several test files could not start because the dependency installation did not complete and the local `esbuild` package entrypoint was unavailable. `npm ci` also could not complete within the execution window; offline retry reported an uncached `zod` package.
- TypeScript typecheck and Vite production build were therefore **not verified** in this environment. Do not interpret this package as a successful production build until those commands pass in a complete Node 22 dependency environment.

## Operational safeguards / not enabled

- No Worker deployment was performed.
- No remote D1 migration was performed.
- No real payment provider was connected.
- THAIPAY transaction creation and withdrawal remain disabled.
- The three promotion announcements are drafts only. Certification, partnership, prize and compensation claims require verifiable documents, approved terms and operational authorization before publication.
- Configure the actual ThaiQR payment QR, USDT wallet and network in the admin panel before enabling those channels.

## THAIPAY maintenance integration increment

- Added migration `0038_thaipay_maintenance_integration.sql` with explicit maintenance/disabled/ready states, independent deposit/withdrawal/transfer flags (all default OFF), TRC20 deposit address and reserve-only address, and an idempotent callback event inbox with nonce uniqueness.
- Added public platform status endpoint `GET /api/thaipay/status`; CHANAD member deposit UI now consumes it and displays the actual maintenance/disabled state.
- Added authenticated admin dashboard menu `THAIPAY`, Bot identity validation/encrypted token storage, maintenance/disable controls and read-only display of the two distinct TRON addresses.
- Added signed partner handshake `POST /api/integrations/thaipay/v1/handshake` and signed callback ingress `POST /api/integrations/thaipay/v1/callbacks` using HMAC-SHA256, timestamp tolerance, key ID, nonce replay prevention, payload hashing and duplicate-event handling. In maintenance mode it only durably records callbacks; it does not credit a wallet or mark a payment as paid.
- Real transaction enablement is intentionally rejected (`LIVE_TRANSACTIONS_NOT_READY`) until the TRON signer/broadcaster, order lifecycle, confirmations and full reconciliation tests are implemented and accepted.
- Validation: all 38 SQL migrations applied sequentially to in-memory SQLite; THAIPAY migration defaults verified; full `npm run test:integration` passed; focused changed-area Node tests passed (20/20); TypeScript/TSX syntax transpilation passed for changed source files. Full `npm test` ran 81 tests: 78 passed and 3 test files could not load because `fflate` / `esbuild` are absent. `npm run typecheck` is blocked by missing `vite/client`; `npm run build:web` is blocked because Vite is not installed.
- Not verified: full TypeScript typecheck, Vite production build, live Bot/webhook, live TRON calls, signed callback against deployed Worker, real deposits/withdrawals, mobile device QA, and deployment. No Worker or remote database was changed.
