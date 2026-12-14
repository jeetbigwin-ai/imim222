# CHANAD 1.1 development status

The active development package is version `1.1.0`, based on the supplied V10.4 milestone source. The V10.4 label is retained only in the source folder name for provenance.

## Added in 1.1 branch
- Original single-C circular brand emblem and revised fixed-center/rotating-orbit shared splash loader.
- New anime beach login scene vector asset with moving wave layers and subtle surfer motion.
- Full-screen login presentation with glass panel and support feedback UI.
- Full-screen loader on login/register submission and network error handling.
- Customer feedback persistence and admin processing endpoints/UI via additive migration 0033.
- THAIPAY / Thai QR / USDT deposit selector; THAIPAY and USDT are maintenance-only and cannot create orders.
- Game SDK and THAIPAY Bot integration guides.

## Still incomplete / requires further work
- Production-level animated character rigging and separate slot-symbol export set.
- Full Thai/English localization coverage.
- Complete password reset and Telegram identity authentication flows.
- Remaining affiliate qualification/commission lifecycle, Telegram broadcasts, red-envelope deep links, VIP Chats, and operational admin modules.
- THAIPAY Bot token verification/secret storage/handshake and payment/withdrawal adapter are documentation-only and disabled.
- USDT payment adapter remains unavailable.
- Full build/typecheck/integration test execution is pending in the packaged environment; do not claim tests passed unless rerun and logs are attached.

## Safety
- Migration 0033 is additive.
- No production D1 reset, remote migration or Worker deployment was performed.
- Existing payment and game settlement settings were not changed.
