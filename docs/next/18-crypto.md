# Крипто-эквайринг: включение и проверка

Платёжный слой поддерживает два hosted-шлюза и ручной резерв. Без ключей крипто-счета продолжают создаваться с реквизитами USDT.

## Режимы

| `crypto_gateway` | Что происходит |
|---|---|
| `manual` | Счёт в USDT TRC-20, адрес из `usdt_trc20`, подтверждение вручную. |
| `nowpayments` | Hosted invoice NOWPayments, выбор монеты, IPN с HMAC SHA-512. |
| `cryptomus` | Hosted invoice Cryptomus, оплата в USD, подпись MD5. |

Сумма счёта пересчитывается в USD по `fx_rub` с наценкой `crypto_markup_pct` (по умолчанию 3%). Минимум — `crypto_min_usd`.

## NOWPayments

1. Создай магазин в NOWPayments, включи IPN.
2. В `/admin/settings` → «Крипто-эквайринг»: `crypto_gateway=nowpayments`.
3. Заполни `crypto_api_key` и `crypto_ipn_secret`.
4. IPN URL: `https://<домен>/api/webhooks/crypto/nowpayments`.
5. `crypto_default_asset=any` — клиент сам выбирает монету. `usdt` — фиксирует USDT.

Признак успеха: `payment_status=finished` или `confirmed`. Повторный вебхук игнорируется по статусу счёта.

## Cryptomus

1. Создай merchant, получи UUID и API key.
2. `crypto_gateway=cryptomus`, заполни `crypto_merchant_id` и `crypto_api_key`.
3. Callback URL: `https://<домен>/api/webhooks/crypto/cryptomus`.
4. Успешные статусы: `paid`, `paid_over`.

## Проверка

```bash
# health и создание счёта
curl -s http://127.0.0.1:8787/api/health
# после входа в UI: тариф → «Крипта» → должен открыться hosted invoice
# журнал
sudo journalctl -u abyss-api -n 100 --no-pager
```

Тестовая подпись NOWPayments:

```python
import hashlib, hmac, json
payload = {"order_id": "INV-...", "payment_status": "finished"}
raw = json.dumps(payload, sort_keys=True, separators=(",", ":"))
print(hmac.new(b"<ipn_secret>", raw.encode(), hashlib.sha512).hexdigest())
```

Отправь `raw` на вебхук с заголовком `x-nowpayments-sig`. Счёт должен стать `paid`, кредиты — начислиться.

## Ограничения

- Нужен публичный HTTPS-домен для вебхуков. По IP провайдеры могут не доставить IPN.
- Комиссия шлюза (0.4–1%) заложена в наценку, но сверяй фактическую.
- Возвраты в крипте — вручную, через админку; clawback партнёрских работает автоматически.
- Секреты не попадают в браузер: ключи читает только backend.
