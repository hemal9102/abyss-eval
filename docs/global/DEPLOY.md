# Production deployment

Target: Ubuntu 24.04, Node 22+, Python 3.12+, PostgreSQL 16, nginx, systemd. Use a real domain with TLS; the demo uses `abyss.195.20.115.102.sslip.io`.

## 1. System

```bash
adduser --system --group --home /opt/abyss abyss
apt update && apt install -y nginx postgresql python3-venv nodejs npm certbot python3-certbot-nginx
mkdir -p /opt/abyss /var/lib/abyss
chown -R abyss:abyss /opt/abyss /var/lib/abyss
```

Node 22+ is required. If the distro ships older, install from NodeSource.

## 2. Database

```bash
sudo -u postgres psql
CREATE ROLE abyss LOGIN PASSWORD 'LONG_RANDOM';
CREATE DATABASE abyss OWNER abyss;
\q
```

Backups go to `/var/backups/abyss`; install `deploy/backup.sh` in cron and configure `rclone` for off-site copies. Test restore quarterly.

## 3. Code and env

```bash
sudo -u abyss git clone <repo> /opt/abyss   # or unpack the delivery zip
cp /opt/abyss/deploy/env.production.example /opt/abyss/.env
chmod 600 /opt/abyss/.env
```

Fill at least: `APP_URL`, `DATABASE_URL`, `AUTH_SECRET` (`openssl rand -hex 48`), `ADMIN_PASSWORD`, `PAYMENT_WEBHOOK_SECRET`, `BOT_SECRET`, provider key. Keep secrets ASCII. Set `COOKIE_SECURE=1` and `DEMO_MODE=0`.

```bash
sudo -u abyss python3 -m venv /opt/abyss/.venv
sudo -u abyss /opt/abyss/.venv/bin/pip install -r backend/requirements.txt
sudo -u abyss npm ci
sudo -u abyss /opt/abyss/.venv/bin/python backend/scripts/ensure.py
```

Create `.env` and the database **before** `npm run build`: several pages initialize the DB during prerender.

## 4. Build and units

```bash
sudo -u abyss npm run build
cp deploy/abyss.service deploy/abyss-api.service deploy/abyss-bot.service /etc/systemd/system/
cp deploy/abyss-notify.service deploy/abyss-notify.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now abyss-api abyss-web
systemctl enable --now abyss-notify.timer
```

The notify timer flushes the email/Telegram outbox every five minutes. It is safe without SMTP: items stay failed/queued and visible in `/admin/notifications`.

The API listens on `127.0.0.1:8787`; the web app on `127.0.0.1:3000`. nginx proxies only these.

## 5. nginx + TLS

Use `deploy/abyss.nginx.conf` as a starting point, replace the domain, then:

```bash
certbot --nginx -d your.domain --redirect --agree-tos -m ops@your.domain
nginx -t && systemctl reload nginx
```

HSTS is sent by nginx. Verify `https://your.domain/api/health` and the login flow.

## 6. First owner pass

1. Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`; change the password immediately.
2. `/admin/settings`: provider key, support handle, prices, payout minimum, payment rails.
3. Confirm `/admin` shows live mode and no key warnings.
4. Create a promo code and test a full purchase with the smallest rail.
5. Confirm the invoice webhooks land and are idempotent.

## 7. Monitoring

- `systemctl status abyss-api abyss-web abyss-bot`
- `/api/health`
- nginx access/error logs, `journalctl -u abyss-api`
- Postgres connections and disk
- Uptime check from outside
- Telegram alerts for 5xx, failed units, disk >80%

## 8. Updates

```bash
cd /opt/abyss
sudo -u abyss git pull
sudo -u abyss npm ci
sudo -u abyss npm run build
systemctl restart abyss-api abyss-web
```

Run `pytest`, `npm test`, `npm run typecheck` and `npm run smoke` before restarting. Back up first.
