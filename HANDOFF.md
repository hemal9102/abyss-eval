# ABYSS — handoff работающей версии

Дата: 10.12.2026.

## Доступ

- Сайт (EN): https://abyss.195.20.115.102.sslip.io
- Русская версия: https://abyss.195.20.115.102.sslip.io/ru
- Пульт: https://abyss.195.20.115.102.sslip.io/admin
- Админ: `admin@abyss.ai` / пароль из `.env` (секреты в поставку не входят)
- Демо: `mark@demo.abyss` / `demo12345`

HTTP по IP `195.20.115.102` отдаёт 404 — это ожидаемо, nginx настроен на HTTPS через sslip.io. IP-сертификат не используется.

## Что внутри

- `frontend/` — Next.js 15 UI, EN/RU, регистрация «ИИ / партнёр», кабинет, пульт.
- `backend/` — FastAPI: чат, кредиты, биллинг, крипта, партнёрка, админ.
- `shared/` — общие модели/деньги.
- `deploy/` — сервисы, nginx, бэкапы.
- `docs/` — бизнес, GTM, партнёрка 5%, финансы, комплаенс.
- `.env.example` — шаблон окружения без секретов.
- `TRON_WALLET.txt` — кошелёк для USDT (адрес и место под приватный ключ).

## База

Развёртывание с нуля: пустая БД → `backend/scripts/ensure.py` → `backend/scripts/seed.py` (сид создаёт демо!).

## Запуск

```bash
cp .env.example .env   # заполнить DATABASE_URL, AUTH_SECRET, ADMIN_PASSWORD, ключи провайдера/платежей/бота
sudo -u abyss .venv/bin/pip install -r backend/requirements.txt
sudo systemctl restart abyss-api abyss-web
```

Сборка фронта — только с `DATABASE_URL` из `.env`, иначе пререндер упадёт:

```bash
DATABASE_URL="$(grep '^DATABASE_URL=' .env | cut -d= -f2-)" npm run build
```

## Крипта

- `crypto_gateway=manual`; USDT TRC-20 адрес задаётся в `.env` / настройках.
- Приватный ключ — в `TRON_WALLET.txt`, на сервере его нет. Бэкап обязателен.
- Счёт: точная сумма USDT, memo, QR, подтверждение вручную.
- Для автоматики: `/admin/settings` → NOWPayments / Cryptomus + ключи; вебхуки уже реализованы.
- BTC/ETH/TON: добавь адреса в `/admin/settings` → «Крипто-эквайринг».

## Партнёрка

5% с каждого платежа, всегда. Холд 14 дней. Выплаты USDT/СБП/карта.

## Перед публичным запуском

1. Заменить `*.sslip.io` на домен: DNS → A-запись, `APP_URL`, certbot, nginx `server_name`.
2. Проверить кошелёк на $1 и вывод.
3. Заполнить реальные СБП/карта/поддержку.
4. Проверить Stripe-ключи, если нужен приём карт из-за рубежа.
5. Бэкап БД в cron + выгрузка наружу.
6. Сменить пароль админа.
7. Убрать демо-данные перед чистым стартом.

## Слабые места

- `COOKIE_SECURE=1` — работает только HTTPS.
- Ручное крипто-подтверждение, без авто-вебхука без ключей.
- Нет cron-бэкапа (только скрипт).
- `*.sslip.io` — временный адрес.
