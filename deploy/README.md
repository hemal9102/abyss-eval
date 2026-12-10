# Deploy

- `abyss-api.service` — systemd, запуск FastAPI (порт 8787, только 127.0.0.1).
- `abyss.service` — systemd, запуск Next (порт 3000).
- `Caddyfile` — HTTPS reverse proxy.
- `backup.sh` — pg_dump-бэкап и внешняя копия (нужен rclone).
- `env.production.example` — шаблон прод-переменных.

Полная инструкция: `docs/next/14-deploy.md`.

Порядок: API запускается первым, Next проксирует в него `/api/*` и `/v1/*`.

Перед стартом:

1. Заполнить `.env`, `DATABASE_URL` к PostgreSQL, `COOKIE_SECURE=1`.
2. `npm ci && npm run build`, `python -m venv .venv && .venv/bin/pip install -r backend/requirements.txt`.
3. `systemctl enable --now abyss-api`, затем `abyss`, Caddy.
4. Проверить `/api/health` (через Next), регистрацию, оплату.
5. Настроить cron бэкапа и внешнюю копию.
