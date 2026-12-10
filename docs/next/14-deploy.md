# 14 · Деплой и эксплуатация

> Проверено на Windows-разработке. Прод — Linux. Не деплой под root.

## 1. Что нужно

- VPS РФ: 4 vCPU, 8 ГБ RAM, 80 ГБ SSD, Ubuntu 24.04.
- Домен, DNS A-запись.
- Node.js 26 (nvm/nodeSource).
- Python 3.12+ и venv для FastAPI.
- PostgreSQL 16+ локально (без выхода наружу).
- Caddy (HTTPS автоматически).
- Отдельный пользователь `abyss`.
- Ключ ABYSS-1 с лимитом.
- Внешний бэкап (S3/второй сервер).

## 2. Первичная настройка

```bash
adduser --disabled-password --gecos "" abyss
mkdir -p /opt/abyss /var/lib/abyss /var/backups/abyss
chown -R abyss:abyss /opt/abyss /var/lib/abyss
apt update && apt install -y caddy git curl ufw python3 python3-venv postgresql
curl -fsSL https://deb.nodesource.com/setup_26.x | bash -
apt install -y nodejs
ufw allow 22,80,443/tcp && ufw enable
```

SSH: ключи, `PasswordAuthentication no`, root-логин выключен.

## 3. Код

```bash
su - abyss
cd /opt/abyss
git clone <repo> .
cp .env.example .env
nano .env
npm ci
npm run build
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
```

`.env` в проде:

```env
APP_URL=https://abyss.example
COOKIE_SECURE=1
AUTH_SECRET=<48 байт hex>
ADMIN_EMAIL=owner@example.com
ADMIN_PASSWORD=<сильный>
DATABASE_URL=postgresql://abyss:CHANGE@127.0.0.1:5432/abyss
DEMO_MODE=0
PROVIDER_API_KEY=...
PROVIDER_BASE_URL=
PROVIDER_MODEL_FLASH=
PROVIDER_MODEL_PRO=
BOT_SECRET=<random>
PAYMENT_WEBHOOK_SECRET=<random>
TELEGRAM_BOT_USERNAME=...
BOT_TOKEN=...
STARS_PER_100_RUB=55
COOKIE_SECURE=1
```

Права: `chmod 600 .env; chown abyss:abyss .env`.

## 4. Запуск

Сборка: `npm run build`. Сервисов два: API (`python backend/run.py`, 127.0.0.1:8787) и Next (`frontend/`, 3000). Next проксирует `/api/*` и `/v1/*` в API — без API интерфейс не работает.

Оба сервиса работают из `/opt/abyss`; БД — PostgreSQL, строка `DATABASE_URL` в `.env`.

Создание БД и роли:

```bash
su - postgres -c "psql -c \"CREATE ROLE abyss LOGIN PASSWORD 'СИЛЬНЫЙ_ПАРОЛЬ';\""
su - postgres -c "psql -c 'CREATE DATABASE abyss OWNER abyss;'"
```

## 5. systemd

`deploy/abyss-api.service` (API, стартует первым):

```ini
[Unit]
Description=ABYSS API (FastAPI)
After=network.target

[Service]
User=abyss
WorkingDirectory=/opt/abyss
EnvironmentFile=/opt/abyss/.env
Environment=PORT=8787
Environment=HOST=127.0.0.1
Environment=DATABASE_URL=postgresql://abyss:CHANGE@127.0.0.1:5432/abyss
ExecStart=/opt/abyss/.venv/bin/python backend/run.py
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ReadWritePaths=/var/lib/abyss /opt/abyss/.venv /opt/abyss/data

[Install]
WantedBy=multi-user.target
```

`deploy/abyss.service` (Next):

```ini
[Unit]
Description=ABYSS
After=network.target

[Service]
User=abyss
WorkingDirectory=/opt/abyss
EnvironmentFile=/opt/abyss/.env
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=HOSTNAME=127.0.0.1
ExecStart=/usr/bin/node node_modules/next/dist/bin/next start -p 3000 -H 127.0.0.1
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ReadWritePaths=/var/lib/abyss /opt/abyss/.next

[Install]
WantedBy=multi-user.target
```

```bash
systemctl daemon-reload
systemctl enable --now abyss-api
systemctl enable --now abyss
journalctl -u abyss-api -u abyss -f
```

## 6. Caddy

```caddy
abyss.example {
  encode zstd gzip
  reverse_proxy 127.0.0.1:3000
  header {
    -Server
    Strict-Transport-Security "max-age=31536000; includeSubDomains"
  }
  log {
    output file /var/log/caddy/abyss.log
    format json
  }
}
```

`systemctl reload caddy`. CSP и прочее — в приложении.

## 7. Бэкапы

`deploy/backup.sh`:

```bash
#!/bin/bash
set -euo pipefail
STAMP=$(date -u +%Y%m%d-%H%M%S)
export DATABASE_URL=postgresql://abyss:CHANGE@127.0.0.1:5432/abyss
cd /opt/abyss
python scripts/backup.py
mv backups/*.dump "/var/backups/abyss/abyss-$STAMP.dump"
find /var/backups/abyss -name '*.dump' -mtime +14 -delete
# внешняя копия
rclone copy "/var/backups/abyss/abyss-$STAMP.dump" remote:abyss-backups/
```

Cron `abyss`: `0 */6 * * * /opt/abyss/deploy/backup.sh`.

Восстановление:
```bash
systemctl stop abyss abyss-api
pg_restore --clean --if-exists -d abyss "/var/backups/abyss/abyss-<дата>.dump"
systemctl start abyss-api abyss
```
Проверяй восстановление раз в месяц на копии.

## 8. Мониторинг

- UptimeRobot: `/api/health` каждые 5 минут, алерт в Telegram.
- `df -h`, `free -m`, `journalctl -u abyss -u abyss-api --since -1h`.
- Лимит ключа провайдера; проверка баланса ежедневно.
- Caddy access log — аномалии 429/5xx.
- Алерт владельцу на 5xx > 2%, диск < 15%, бэкап > 24 ч.

## 9. Обновление

```bash
su - abyss
cd /opt/abyss
git pull
npm ci
npm run build
.venv/bin/pip install -r backend/requirements.txt
systemctl restart abyss-api abyss
curl -fsS localhost:3000/api/health
```

Перед обновлением — внеплановый бэкап. Миграции схемы — `init_db`/`initDb` добавляют таблицы; для ALTER колонок нужна ручная SQL-миграция (см. `backend/app/modern/db.py`).

## 10. Безопасность

- `.env` 600, не в git.
- Секреты разные на dev/prod, ротация при утечке.
- Firewall только 22/80/443; SSH по ключу.
- Caddy rate limit / Cloudflare при атаке.
- Не ставить phpMyAdmin/лишнее.
- `npm audit` раз в месяц.
- Бот и API — только по HTTPS.
- Порт 8787 слушает 127.0.0.1; наружу торчит только Caddy.
- Логи не содержат ключей; тело запроса к провайдеру может содержать текст чата — ограничить доступ.
- Резервный провайдер — отдельный ключ и лимит.

## 11. Масштабирование

До 5 тыс. MAU — один сервер. Далее: Postgres, Redis rate limit, 2 инстанса, Nginx/Caddy LB, S3, очередь. SQLite на NFS не работает — БД на локальном диске.

## 12. Чек перед публикацией

- `curl -I https://домен` — 200, HSTS.
- `/api/health` — ok, БД.
- Регистрация/оплата/чат/бот.
- Бэкап создан.
- Логи без ошибок.
- `ADMIN_PASSWORD` сменён.
