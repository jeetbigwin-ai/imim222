# CHANAD 1.5.2 — Release Notes

## Scope
1.5.2 is a maintenance and presentation increment based on the supplied 1.5.1 source. It improves the Super Bull mobile game presentation and exit flow while preserving the existing server-authoritative game settlement path.

## Included changes
- Increased the perceived size and depth of the Super Bull symbols and reel cabinet.
- Added a restrained idle pulse and rotating halo to the main spin control.
- Added win-symbol emphasis, paytable row feedback, and a more visible win bar.
- Replaced the repetitive high-pitched synthetic reel tick with a low-volume, low-pass rolling tone.
- Kept currency units on balance and bet values; win amount counters, big-win feedback and winning history values display numeric amounts without a currency unit.
- Added an in-game exit confirmation and a short fade transition.
- Added a second exit confirmation at the platform game-frame boundary.

## Existing platform capabilities retained
- Existing member wallet, deposit/withdrawal order UI and ledger routes remain the source of truth.
- Existing Thai/English language preference switch remains in place. The slot game's authored Thai text and decorative/game artwork are intentionally not translated by the global switch.
- Existing game SDK bridge continues to proxy balance, round, history and close operations through the platform host.

## Important integration status
THAIPAY is still maintenance-only in this source package. The signed handshake and callback inbox accept authenticated integration events for durable maintenance-mode recording; they do not create payment orders, confirm provider settlement, credit wallet funds, sign/broadcast withdrawals, or mark transactions paid. Do not enable real transactions based on this release.

## Not claimed as completed
- No live THAIPAY Bot/provider connection or production credentials were supplied.
- No TRON watcher, confirmation-depth policy, withdrawal signer/broadcaster or real-money end-to-end acceptance was supplied.
- No new RTP/math model or certified game outcome model was introduced.
- No deployment or remote database migration was performed by this package update.
- Full production build and mobile device QA must pass in the target Node 22 environment before deployment.
