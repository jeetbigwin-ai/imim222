# CHANAD 1.5.0 — Engineering Notes

## Deposit channel model

`deposit_methods` now carries a unique `channel_code`, optional PNG icon data URL, pin/recommend metadata, display order, per-channel amount limits, promotion percentage/eligibility range, display description and USDT network name. `qr_image_url` remains the payment QR image path; it is not reused as the channel icon. Built-in channel icons are served from `/assets/icons/`.

The public deposit configuration returns all configured channel rows, including disabled rows, so the member UI can consistently show the three fixed choices. Disabled channels cannot create orders. The admin save endpoint validates active payment details, promotion ranges and pin order collisions.

The order endpoint continues to call `computeUniquePayableAmount()` for both ThaiQR and USDT. THAIPAY is rejected before order creation. Promotion preview is client-side only; the server recalculates the bonus and stores the authoritative percentage and bonus amount on the order. Approval credits requested amount plus bonus through the existing idempotent deposit ledger operation.

## Announcements

The admin content panel offers three draft presets numbered 9001, 9002 and 9003. Each preset starts without a banner asset and remains a draft. The Worker rejects publication of an image popup without a configured image. The member popup displays a Thai text placeholder if a legacy or manually created popup has no image.

The three proposed campaigns include high-value prize, partnership and service-compensation statements. They are not automatically published; supporting agreements, terms, budget approval and any required certification evidence must be checked first.

## Fresh database policy

This migration is intended for the new, isolated CHANAD database. Do not bind the new Worker to any legacy D1 database and do not import or reuse legacy financial data.
