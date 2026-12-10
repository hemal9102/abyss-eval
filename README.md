# ABYSS — dark AI, global checkout

ABYSS is a production-ready AI subscription product: English-first landing, streaming chat, USD credit billing, crypto-first checkout, optional cards, two-level partner network, Telegram bot and owner console.

Stack: Next.js 15 UI + FastAPI backend + PostgreSQL. The model provider is server-side only and hidden brand-wise behind **ABYSS-1 Flash / Pro**.

> Independent service. Not an official product of any model vendor. Brand and entity details are configurable.

## What is inside

- Landing, pricing, partner program, partner kit, comparisons, legal docs (EN), Russian landing.
- Auth: email/password, signed sessions, magic links from the bot, password change with session rotation.
- Chat: SSE streaming, six presets, history, public share pages, token quotas, credit reservation and settlement.
- Billing: native USD cents, crypto invoices (manual USDT or NOWPayments/Cryptomus), Stripe Checkout (optional), SBP (optional), Telegram Stars, promo codes, refunds and clawbacks.
- Partners 2.0: applications/approval, UTM click telemetry, signed postbacks, custom rates, flat 5% on every payment, 14-day hold, crypto/card/SBP payouts, anti-fraud flags.
- Payments: underpaid/overpaid/expired handling, event journal, reconciliation CSV, receipts, Stripe Checkout and crypto gateways with manual fallback.
- Owner console: revenue, COGS, margin, users, invoices, payouts, partner review, payment incidents, notification outbox, codes, presets, settings, audit log, kill switch.
- English-first public surface, USD pricing, UTC resets, global legal template. `/ru` landing remains for Russian traffic.

## Quick start (local)

Requirements: Node.js 22+, Python 3.12+, PostgreSQL 16+.

```bash
cp .env.example .env
# set DATABASE_URL, AUTH_SECRET, ADMIN_PASSWORD, PAYMENT_WEBHOOK_SECRET, BOT_SECRET
npm install
python -m venv .venv && . .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r backend/requirements.txt
python backend/scripts/ensure.py
npm run seed        # demo data, admin and DARKSTART code
npm run dev         # UI on :3000
python backend/run.py  # API on :8787 (separate terminal)
```

Windows convenience: `scripts\start-local.cmd`.

Demo login: `mark@demo.abyss / demo12345`. Admin credentials are taken from `.env`. Promo code: `DARKSTART`.

With no provider key the chat runs on deterministic demo answers. Set `provider_api_key` (or `PROVIDER_API_KEY`) in `.env` or the admin panel for a real model.

## Pricing model

All persisted amounts are **USD cents** (`amount_kop` keeps its historical column name). Plans: Spark free, Shadow $9, Abyss $19, Syndicate $79, Legion $490. Yearly plans = 10 months. COGS is stored in USD micros; credits are $0.01 retail and are charged with a configurable ×10 markup. Change prices, limits, markup and provider costs in `/admin/settings`.

## Payments

| Rail | Setup |
|---|---|
| Crypto manual | `USDT_TRC20`; user sees exact amount and invoice ID |
| NOWPayments | `CRYPTO_GATEWAY=nowpayments`, API key + IPN secret in admin |
| Cryptomus | `CRYPTO_GATEWAY=cryptomus`, merchant UUID + API key |
| Stripe Checkout | `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET`, webhook `/api/webhooks/stripe` |
| SBP | `SBP_PHONE`, `SBP_BANK`; amounts convert from USD via `fx_rub` |
| Telegram Stars | bot token + `STARS_PER_USD` |

Webhooks are signature-checked and idempotent. Manual invoices are confirmed in `/admin/invoices`.

## Checks

```bash
npm run typecheck
npm test
npm run smoke
npm run build
npm run finmodel
python -m pytest backend -q
```

The build must pass before deploy. `npm run smoke` uses a separate `abyss_smoke` database.

## Production

1. Domain + TLS + reverse proxy (nginx). See `docs/global/DEPLOY.md` and `deploy/`.
2. PostgreSQL, strong `AUTH_SECRET`, `ADMIN_PASSWORD`, `COOKIE_SECURE=1`, `APP_URL=https://...`.
3. `npm run build && npm start` under systemd; FastAPI under systemd; nginx proxies `/api/` and `/v1/` to `127.0.0.1:8787`.
4. Daily `python scripts/backup.py` + off-site copy. Test restore.
5. Configure provider key, payment rails and support handle in `/admin/settings`.
6. Replace legal entity placeholders, have counsel review, publish real refund/support terms.

Hardening already in place: CSP and security headers, HttpOnly/SameSite cookies, scrypt passwords, origin checks, IP/user rate limits, webhook signatures, idempotent invoice state, server-only provider keys, admin role gate.

## Structure

```
frontend/        Next.js UI (English-first; /ru landing)
backend/         FastAPI: auth, chat, billing, referral, bot, Chat Completions-compatible API
shared/          shared DB schema, money, pricing, billing, referral
bot/             Telegram bot (no dependencies)
docs/next/       Russian operating docs, deployment, finance, compliance
ops/             unit economics and KPI template
deploy/          systemd/nginx examples
scripts/         local start, backup
tests/           frontend pricing tests; backend tests live in backend/tests
```

## Notes

- “Uncensored” is marketing, not an absolute: law, licences and provider policy still apply.
- Data leaves the server for inference. Disclose the provider region in your privacy policy.
- A flat 5% partner payout is a predictable CAC. Track blended CAC and retention; do not scale a negative unit.
- Legal documents are templates. Entity, jurisdiction and tax details must be filled in.
- Keep `DEMO_MODE=0` in production and rotate secrets after any leak.
