# 16 · Сервер: что где лежит (передача в работу)

Дата снимка: 09.12.2026. Сервер: `195.20.115.102`, Ubuntu 24.04, 16 ГБ RAM, диск 236 ГБ (6% занято).
Вход по SSH: пользователь `valinor` (sudo с паролем). Пароль выслан отдельно, смени при передаче.

> Главное: на сервере уже работает чужой проект (`frilic` + два домена). ABYSS поставлен **рядом** и развязан по пользователю, БД, портам и `server_name`. Домены и чужие сервисы не трогать.

## 1. Что уже было на сервере (НЕ наше)

| Что | Где | Порт |
|---|---|---|
| Сайт и админка `directorofcoders` | `/var/www/directorofcoders`, юниты `frilic-hub`, `frilic-worker` | `127.0.0.1:8080` |
| Статистика лендинга | юнит `docstats` | `127.0.0.1:8099` |
| nginx с доменами | `/etc/nginx/sites-available/directorofcoders` | 80/443 |
| PostgreSQL 16, база `frilic` | `postgresql@16-main` | `127.0.0.1:5432` |
| Let's Encrypt + автопродление, fail2ban, postfix | системное | — |

Домены `directorofcoders.com` и `directorofcoders.business` (и `www.*`) обслуживаются старым конфигом. Проверено после установки: оба отдают 200 по HTTPS.

## 2. Что такое ABYSS

Next.js-оболочка + FastAPI. Вся логика (чат, авторизация, кредиты, квоты токенов, биллинг, партнёрка, админ-API) — в FastAPI. Next проксирует `/api/*` и `/v1/*` в него и рендерит страницы.

| Компонент | Путь | Юнит systemd | Адрес |
|---|---|---|---|
| Веб (Next) | `/opt/abyss/frontend` | `abyss-web` | `127.0.0.1:3001` |
| API (FastAPI) | `/opt/abyss/backend` | `abyss-api` | `127.0.0.1:8787` |
| Общие серверные утилиты | `/opt/abyss/shared` | — | — |
| Скрипты (сид, бэкап, проверки) | `/opt/abyss/backend/scripts`, `/opt/abyss/scripts` | — | — |
| nginx-конфиг ABYSS | `/etc/nginx/sites-available/abyss-ip` (симлинк в `sites-enabled`) | — | 80 → 443 |
| Очередь уведомлений | `/opt/abyss/backend/scripts/notifications.py` | `abyss-notify.timer` | каждые 5 мин |
| Логи доступа | `/var/log/nginx/abyss.access.log`, `abyss.error.log` | — | — |
| Логи приложения | `journalctl -u abyss-api`, `-u abyss-web` | — | — |
| БД | PostgreSQL, база `abyss`, роль `abyss` (UTF8) | — | `127.0.0.1:5432` |

Пользователь процессов: `abyss` (`/opt/abyss` 750, `.env` 600). `/var/lib/abyss` — каталог из старых инструкций, сейчас пуст, оставлен под файлы (сейчас БД в Postgres).

## 3. Доступы

- Сайт: `https://abyss.195.20.115.102.sslip.io/` (HTTPS, Let's Encrypt).
- Пульт: `https://abyss.195.20.115.102.sslip.io/admin`
- HTTP на IP `195.20.115.102` редиректит на HTTPS sslip.io.
- Админ: **`admin@abyss.ai` / пароль из `.env`** — смени в `/admin/users` или в `.env`.
- Демо-аккаунт (сид): `mark@demo.abyss` / `demo12345`
- Промокод запуска: `DARKSTART`
- БД: `postgresql://abyss:<PASSWORD>@127.0.0.1:5432/abyss`
- Все секреты (ключ провайдера, `AUTH_SECRET`, `BOT_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `ADMIN_PASSWORD`) — в `/opt/abyss/.env`.

## 4. Обычные операции

```bash
# статус и логи
sudo systemctl status abyss-api abyss-web
sudo journalctl -u abyss-api -n 100 --no-pager
sudo journalctl -u abyss-web -n 100 --no-pager
tail -n 100 /var/log/nginx/abyss.error.log

# рестарт после правок бэкенда/веба
sudo systemctl restart abyss-api abyss-web

# проверка
curl -s http://127.0.0.1:8787/api/health
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3001/
```

### Обновление кода и сборка

Код лежит прямо в `/opt/abyss` (git не инициализирован — при желании `git init` внутри). Правки делать от пользователя `abyss`, чтобы не поплыли права:

```bash
sudo -u abyss -s
cd /opt/abyss
# ...правки...
```

Сборка Next требует `DATABASE_URL` (страницы пререндерятся с запросами к БД):

```bash
cd /opt/abyss
sudo -u abyss env DATABASE_URL="$(grep '^DATABASE_URL=' .env | cut -d= -f2-)" npm run build
sudo systemctl restart abyss-web
```

Бэкенд: `pip install -r backend/requirements.txt` внутрь `.venv`, затем рестарт `abyss-api`. Миграции схемы — `backend/scripts/ensure.py` (идемпотентно), сид — `backend/scripts/seed.py` (пересоздаёт схему и демо-данные!).

### Бэкап и восстановление БД

```bash
sudo -u abyss bash -c 'cd /opt/abyss && .venv/bin/python scripts/backup.py'   # pg_dump в /opt/abyss/backups
sudo -u postgres pg_restore --clean --if-exists -d abyss /path/to/abyss-XXXX.dump
```

### Смена пароля админа

Через пульт: `https://abyss.195.20.115.102.sslip.io/admin/users` → карточка админа → «Сбросить пароль». В `.env` значение `ADMIN_PASSWORD` нужно менять только если планируешь пересоздавать БД (сид берёт его оттуда).

### Смена ключа провайдера

`/admin/settings` → «Провайдер» → `API-ключ провайдера` (или `PROVIDER_API_KEY` в `.env` + рестарт). Base URL и модели тоже в этой секции; прокси сейчас выключен (`provider_use_proxy=0`), сервер ходит к провайдеру напрямую.

## 5. Переменные `.env` (что за что)

| Ключ | Смысл |
|---|---|
| `APP_URL` | Публичный адрес: `https://abyss.195.20.115.102.sslip.io` |
| `AUTH_SECRET` | Служебный секрет (сгенерирован) |
| `DATABASE_URL` | Подключение к Postgres |
| `FASTAPI_URL` | Куда Next проксирует API (`http://127.0.0.1:8787`) |
| `PROVIDER_API_KEY` / `PROVIDER_BASE_URL` / `PROVIDER_MODEL_*` | Провайдер и модели |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Первый админ (при пустой БД) |
| `PAYMENT_WEBHOOK_SECRET` | HMAC вебхука платежей |
| `BOT_SECRET` / `BOT_TOKEN` | Телеграм-бот (`npm run bot` на сервере не запущен) |
| `COOKIE_SECURE=1` | Cookie только по HTTPS (сайт на sslip.io) |
| `SBP_*`, `USDT_TRC20`, `SUPPORT_TG` | Реквизиты и контакты в счетах/футере |

## 6. Ограничения и особенности (важно перед правками)

1. По IP работает только **HTTP**. `https://195.20.115.102` отдаст сертификат домена/ошибку — это ожидаемо, не ломать nginx-конфиги доменов ради этого. Если нужен HTTPS по IP — отдельный self-signed сервер-блок.
2. `COOKIE_SECURE=1` (HTTPS уже включён). Выключение допустимо только для HTTP.
3. Кластер Postgres создан в `SQL_ASCII`; схема ABYSS — в отдельной БД `abyss` с `UTF8`. Новые базы создавать с `ENCODING 'UTF8' TEMPLATE template0`, иначе русский текст ломается.
4. В БД лежат демо-данные (`seed.py`): 20 демо-пользователей, счета, чат. Для чистого старта: `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` и запустить `ensure.py` (без сида).
5. Порт 3000 свободен, но сайт работает на 3001 через nginx. Не поднимай `next dev` на 3000 без причины.
6. Сборку запускать только от `abyss` и с `DATABASE_URL`, иначе билд падает на пререндере (`password authentication failed for user "postgres"`).
7. Провайдерский ключ хранится в БД (`settings.provider_api_key`) и в `.env`; ключ в `.env` — источник для первичного заполнения.

## 7. Что нельзя трогать

- `/etc/nginx/sites-available/directorofcoders`, сертификаты `/etc/letsencrypt`, таймер `certbot`.
- Юниты `frilic-hub`, `frilic-worker`, `docstats`; порты `8080`, `8099`; БД `frilic`; `postgres`.
- Правила `ufw` (22/80/443) — без необходимости не менять.
- Владельца/права `/opt/abyss` (только `abyss:abyss`).

## 8. Полное удаление ABYSS (если понадобится)

```bash
sudo systemctl disable --now abyss-api abyss-web
sudo rm -f /etc/systemd/system/abyss-api.service /etc/systemd/system/abyss-web.service
sudo systemctl daemon-reload
sudo rm -f /etc/nginx/sites-enabled/abyss-ip /etc/nginx/sites-available/abyss-ip
sudo nginx -t && sudo systemctl reload nginx
sudo -u postgres dropdb abyss
sudo -u postgres psql -c "DROP ROLE abyss"
sudo rm -rf /opt/abyss /var/lib/abyss
```

После этого IP снова начнёт отдавать доменный сервер (404 по умолчанию), домены не пострадают.

## 9. Чек-лист после правок

- [ ] `sudo nginx -t` (если менял конфиги)
- [ ] `curl -s http://127.0.0.1:8787/api/health` → `{"ok":true...}`
- [ ] `curl -sk -o /dev/null -w '%{http_code}' https://abyss.195.20.115.102.sslip.io/` → 200
- [ ] вход в `/admin`, страница тарифов, один тестовый запрос в чат
- [ ] `https://directorofcoders.com` и `https://directorofcoders.business` → 200
- [ ] `sudo journalctl -u abyss-api -u abyss-web --since -5m` без ошибок

## 10. Известные слабые места / TODO

1. HTTPS по IP (self-signed или поддомен) — нет.
2. Нет cron-бэкапа БД — настроить `deploy/backup.sh` + выгрузку наружу.
3. Git на сервере не инициализирован, деплой ручной.
4. Телеграм-бот не запущен (нужны `BOT_TOKEN` и отдельный юнит).
5. Rate limit — в БД; при наплыве вынести в Redis.
6. Сборка требует env-переменную — можно завести `deploy/build.sh` с подгрузкой `.env`.

