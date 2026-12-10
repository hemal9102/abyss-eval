# Partner network operations

## Statuses

| Status | Meaning |
|---|---|
| `new` | Application under review. Can share the link and accrue, cannot withdraw. |
| `active` | Approved. Payouts unlocked. |
| `paused` | Kept in the network, payouts frozen by admin. |
| `rejected` | Closed. Historical accruals remain. |

`partner_auto_approve=1` skips manual review.

## Attribution

- Every `/r/:code` logs a click (`referral_clicks`) with IP, UA, referrer and UTM.
- `abyss_ref` cookie: 60 days. UTM cookies: 60 days. Server also reads them on registration.
- `users.utm_source/medium/campaign` keep the first-touch data.
- Same signup IP as the referrer creates a `same_ip_signup` flag.

## Postbacks

A partner can set a postback URL in the dashboard. Events: `referral.registered`, `commission.accrued`, `payment.succeeded`.
Each POST is JSON with `X-ABYSS-Signature: HMAC-SHA256(secret, raw_body)`. Deliveries and failures are logged and surfaced to the partner/admin.

## Payouts

Methods: USDT TRC-20, BTC, SBP, card. Server validates the address shape. Approval is required; `payouts_paused=1` freezes all payouts; `fraud_max_payouts_day` limits requests. Hold and minimum live in settings.

## Admin

- `/admin/partners` — queue, statuses, flags.
- `/admin/partners/:id` — profile, custom rates, flags, postbacks, earnings, payouts.
- `/admin/referrals` — payout queue and CSV export (`/api/admin/referrals/export`).

Custom rates override global settings per partner.
