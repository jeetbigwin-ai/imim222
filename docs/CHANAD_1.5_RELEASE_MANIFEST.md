# CHANAD 1.5.1 Release Manifest

- Product version: `1.5.1`
- Database migration: `0038_thaipay_maintenance_integration.sql`
- Main areas changed: deposit channel configuration, member deposit UI, THAIPAY maintenance integration and dashboard, signed partner handshake/callback inbox, announcement presets, popup image placeholder.
- Static assets added: `thaiqr.png`, `usdt.png`, `thaipay.png`, `hot-flame.png`.
- Added checks: `tests/unit/deposit_channel_configuration.test.mjs`, `tests/integration/deposit_channel_configuration_check.py`.
- Deployment state: not deployed.
- Build state: source checks partially passed; TypeScript typecheck and production build remain unverified due incomplete dependency installation.

- THAIPAY: dedicated admin navigation, maintenance/disable state controls, public status endpoint, HMAC-signed callback inbox and TRON address-role separation.
- THAIPAY live trading remains disabled; no TRON signing, broadcast, payment settlement, payout or UID transfer is claimed.
- Validation: integration suite passed; 78/81 unit tests passed, with three test files blocked by unavailable `fflate` / `esbuild` dependencies; typecheck and Vite build not run successfully because workspace dependencies are absent.
