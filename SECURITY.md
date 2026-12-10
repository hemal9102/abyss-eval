# Security

## Secrets

- `AUTH_SECRET`, provider key, `BOT_TOKEN`, `BOT_SECRET`, `PAYMENT_WEBHOOK_SECRET`, Stripe and crypto keys live only in the environment, never in git.
- `.env` on the server is mode 600, owned by `abyss`.
- Use a dedicated provider key with a spend limit. Revoke immediately on leak.
- Sessions are random opaque tokens; only their SHA-256 is stored. Delete `sessions` to log everyone out.

## Already in place

- scrypt password hashes and timing-safe comparisons.
- HttpOnly/SameSite cookies, `Secure` in production.
- Prepared statements only.
- Origin checks on state-changing API calls; per-IP and per-user rate limits.
- CSP, X-Frame-Options, nosniff, Permissions-Policy, HSTS at the proxy.
- HMAC webhook signatures for Stripe, NOWPayments, Cryptomus and the internal payment webhook.
- One-time hashed magic links with a 20-minute TTL.
- Admin audit log, roles, bans, token quotas.
- `FOR UPDATE` invoice/redemption locks, unique constraints and idempotent webhooks.
- Atomic credit reservation, so concurrent chats cannot overdraw.
- Masked secret values in the admin UI.
- 20-session cap per account; password change rotates all sessions.

## Before public launch

- [ ] Change the admin password and generate a fresh `AUTH_SECRET`.
- [ ] HTTPS and `COOKIE_SECURE=1`.
- [ ] SSH keys only; firewall 22/80/443; API bound to 127.0.0.1.
- [ ] Off-site backups and a tested restore.
- [ ] Provider spend limit; separate fallback key.
- [ ] `DEMO_MODE=0` in production.
- [ ] Confirm `.env` is not exposed by the web server.
- [ ] Rotate the demo provider key if it was ever public.
- [ ] Add a second admin and 2FA at the proxy/IdP for high revenue.

## Next hardening steps

- TOTP 2FA for admins.
- Email verification and self-service password reset.
- Redis rate limiting for multiple instances.
- CSP nonces instead of `unsafe-inline`.
- WAF/Cloudflare and alerting to Telegram.
- Scheduled secret rotation.

## Incident

1. Isolate: revoke keys, stop payments if needed.
2. Scope data and access.
3. Rotate secrets, delete sessions.
4. Notify users and authorities as required.
5. Post-mortem, fixes, restore from a known-good backup.

Contact: `hello@abyss.chat` (replace with a real mailbox).
