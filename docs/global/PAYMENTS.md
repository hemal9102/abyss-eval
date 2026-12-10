# Payments

Base amounts are USD cents. Plan prices live in settings (`*_price_kop`, interpreted as cents). Invoices also store `currency` and `amount_minor` in the charged currency (USD/EUR/RUB). Stripe charges USD/EUR; RUB goes through SBP/manual card.

## Edge cases

- Paid < 98% of expected → invoice `underpaid`, no access, user/admin notified. A later full IPN can still mark it paid.
- Paid > 105% → marked paid and flagged overpaid in meta.
- Provider `expired`/`cancel` → invoice `expired`; checkout auto-expires stale invoices after 7 days.
- Duplicate IPN is idempotent. Every attempt is written to `payment_events`, including bad signatures.

## Fraud and ops

- `fraud_max_open_invoices`, `fraud_max_daily_invoices` limit checkout velocity.
- `payouts_paused`, `fraud_max_payouts_day` protect withdrawals.
- `/admin/payments` shows incidents and the journal; CSV reconciliation at `/api/admin/payments/export`.
- Receipts: `/app/billing/receipt/:id` (print/PDF) and email outbox via `npm run notify` / timer.

## Crypto — manual (default, no KYC)

1. Set `USDT_TRC20` in settings.
2. User creates a crypto invoice and sees the exact USD amount, address and invoice ID.
3. User pays and messages support with the invoice ID.
4. Admin checks the transfer and marks the invoice paid in `/admin/invoices`.

Use a dedicated wallet. Manual invoices expire after 7 days.

## Crypto — NOWPayments

In `/admin/settings`: gateway `nowpayments`, API key, IPN secret. Set the IPN URL to:

`https://your.domain/api/webhooks/crypto/nowpayments`

The handler verifies the HMAC signature, checks the invoice provider and compares the paid amount with the invoice (±2% tolerance), then marks it paid once.

## Crypto — Cryptomus

Gateway `cryptomus`, merchant UUID + API key. Callback:

`https://your.domain/api/webhooks/crypto/cryptomus`

Same signature, provider and amount checks.

## Cards — Stripe Checkout

Set `card_gateway=stripe`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` in settings. Webhook:

`https://your.domain/api/webhooks/stripe`

Enable `checkout.session.completed` and `checkout.session.async_payment_succeeded`. The signature is checked with a 5-minute timestamp tolerance; amount and provider are verified.

Stripe's currency minimum applies (e.g. USD 0.50). Prices are whole dollars, so this is not an issue. Without keys, `card_gateway=manual` shows `card_note` instructions.

## SBP

Optional regional rail. Set `SBP_PHONE` and `SBP_BANK`. RUB invoices convert at `fx_rub`; display uses the invoice currency.

## Telegram Stars

Set `BOT_TOKEN` and `BOT_SECRET`, run `abyss-bot.service`. `STARS_PER_USD` must reflect the Telegram fee. The bot checks the Stars amount within 5% and is idempotent on `charge_id`.

## Internal webhook

Signed with `PAYMENT_WEBHOOK_SECRET`:

`POST /api/webhooks/payments` with `x-abyss-signature: HMAC_SHA256(secret, raw_body)` and body `{"event":"invoice.paid","invoiceId":"INV-..."}`.

## Refunds

`/admin/invoices` → Refund. The action subtracts credits, claws back partner commission, shortens the plan term and clears first-payment state when no paid plan remains. For crypto, send the refund manually and record the note.
