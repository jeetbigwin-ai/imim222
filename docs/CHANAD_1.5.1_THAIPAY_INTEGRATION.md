# CHANAD 1.5.1 — THAIPAY maintenance integration

## Delivered in this increment

- THAIPAY is a dedicated navigation item in the existing CHANAD admin console, not a second admin application.
- Bot identity validation still uses Telegram `getMe`; the dedicated Bot Token is encrypted at rest and never returned to the browser.
- Added `GET /api/thaipay/status`; the CHANAD member app consumes this endpoint and reflects maintenance/disabled state.
- Added signed partner handshake and signed callback ingress. Both use a separate integration HMAC secret, key ID, five-minute timestamp window and unique nonce. Callback events are stored idempotently; replayed nonces and event-ID payload conflicts are rejected.
- Added a dedicated THAIPAY maintenance configuration migration. The deposit address and reserve-view address are separate fields and have separate meanings.
- All live transaction flags default to OFF. Admin requests to enable `READY`, deposit, withdrawal, transfer or transaction processing are rejected until the real transaction stack is implemented and accepted.

## Address roles

- TRC20 deposit address: `TJVPPGdjLEBPDYarMtbKQkPMB1mz2k1VgB`.
- Reserve balance display-only address: `TUpcn7Z2w7DmFJLVkJZ6KpcMR9sZ5dbJ71`.
- The reserve address must never be used as a payment destination or payout address.

## Runtime secrets

Configure the following as Cloudflare Worker Secrets, not source values:

- `THAIPAY_CONFIG_ENCRYPTION_KEY` — existing AES-GCM key used only for encrypted Bot Token storage.
- `THAIPAY_INTEGRATION_SECRET` — new high-entropy HMAC key (minimum 32 characters), shared only by the platform and the THAIPAY partner service.
- `THAIPAY_INTEGRATION_KEY_ID` — key identifier; default protocol ID is `chanad-thaipay-v1`.

The Telegram Bot Token and integration HMAC secret are different credentials.

## Explicitly not delivered yet

- THAIPAY Telegram Bot runtime and welcome/menu messages.
- Independent THAIPAY Mini App wallet UI.
- TRON USDT deposit watcher, contract/token verification, confirmation-depth policy and automatic chain matching.
- Deposit order lifecycle and manual review crediting in a THAIPAY wallet ledger.
- TRON withdrawal signing, broadcast, fee calculation, payout confirmation and failure refund.
- UID wallet transfers, merchant directory and sale flow.
- Live end-to-end partner deployment and real-money acceptance.

The integration is ready to remain in maintenance mode and expose a controlled platform boundary. It is not a live payment product yet.
