"""Крипто-эквайринг: NOWPayments и Cryptomus.

Оба провайдера работают по hosted invoice: мы создаём локальный счёт,
получаем ссылку на оплату и отдаём её клиенту. Доступ выдаёт только
подписанный IPN-вебхук. Если ключей нет — остаётся ручной USDT-счёт.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import urllib.error
import urllib.request

from .db import execute, now_iso, one
from .settings import get_number, get_setting

NOWPAYMENTS_API = "https://api.nowpayments.io/v1/invoice"
CRYPTOMUS_API = "https://api.cryptomus.com/v1/payment"

SUCCESS_STATUSES = {"finished", "confirmed", "paid", "paid_over"}


def _post(url: str, payload: dict, headers: dict[str, str]) -> dict:
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
    request = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json", **headers}, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return json.loads(response.read().decode() or "{}")
    except urllib.error.HTTPError as error:
        detail = error.read().decode(errors="replace")[:400]
        raise RuntimeError(f"HTTP {error.code}: {detail}") from error
    except Exception as error:  # noqa: BLE001
        raise RuntimeError(str(error)) from error


def gateway() -> str:
    value = (get_setting("crypto_gateway") or "manual").strip().lower()
    return value if value in ("nowpayments", "cryptomus", "manual") else "manual"


def is_configured() -> bool:
    kind = gateway()
    if kind == "nowpayments":
        return bool(get_setting("crypto_api_key") and get_setting("crypto_ipn_secret"))
    if kind == "cryptomus":
        return bool(get_setting("crypto_merchant_id") and get_setting("crypto_api_key"))
    return False


def usd_amount(amount_cents: int) -> float:
    markup = max(0.0, get_number("crypto_markup_pct")) / 100
    return max(get_number("crypto_min_usd"), round(amount_cents / 100 * (1 + markup), 2))


def public_base() -> str:
    return (get_setting("app_url") or os.environ.get("APP_URL") or "http://localhost:3000").rstrip("/")


def create_payment(invoice) -> dict:
    """Создаёт платёж у выбранного шлюза и сохраняет ссылку в meta счёта."""
    kind = gateway()
    amount = usd_amount(invoice["amount_kop"])  # invoice amounts are USD cents
    try:
        parsed = json.loads(invoice["meta"] or "{}")
        network = parsed.get("network") if isinstance(parsed, dict) else None
    except ValueError:
        network = None
    asset = str(network or get_setting("crypto_default_asset") or "any").strip().lower()[:16]
    asset = {"usdt_trc20": "usdt", "usdt_erc20": "usdt"}.get(asset, asset)
    success = f"{public_base()}/app/billing?invoice={invoice['id']}"
    cancel = f"{public_base()}/app/billing?invoice={invoice['id']}"
    callback = f"{public_base()}/api/webhooks/crypto/{kind}"
    try:
        if kind == "nowpayments":
            payload = {
                "price_amount": amount,
                "price_currency": "usd",
                "order_id": invoice["id"],
                "order_description": f"ABYSS {invoice['offer_id']}",
                "ipn_callback_url": callback,
                "success_url": success,
                "cancel_url": cancel,
            }
            if asset and asset != "any":
                payload["pay_currency"] = asset
            data = _post(NOWPAYMENTS_API, payload, {"x-api-key": get_setting("crypto_api_key")})
            url = data.get("invoice_url") or data.get("payment_url")
            external = str(data.get("id") or data.get("invoice_id") or "")
        elif kind == "cryptomus":
            payload = {
                "amount": str(amount),
                "currency": "USD",
                "order_id": invoice["id"],
                "url_return": success,
                "url_callback": callback,
                "lifetime": 3600,
            }
            data = _post(CRYPTOMUS_API, payload, _cryptomus_headers(payload))
            result = data.get("result") or {}
            url = result.get("url") or data.get("url")
            external = str(result.get("uuid") or "")
        else:
            return {"ok": False, "error": "Gateway not selected"}
        if not url:
            return {"ok": False, "error": "Provider did not return a payment URL"}
        meta = json.loads(invoice["meta"] or "{}")
        meta.update({"payUrl": url, "providerInvoiceId": external, "cryptoAmountUsd": amount, "cryptoAsset": asset, "cryptoGateway": kind})
        execute("UPDATE invoices SET meta = ?, external_id = ? WHERE id = ?", (json.dumps(meta, ensure_ascii=False), external or None, invoice["id"]))
        return {"ok": True, "url": url, "externalId": external, "amount": amount}
    except RuntimeError as error:
        return {"ok": False, "error": str(error)}


def _cryptomus_headers(payload: dict) -> dict[str, str]:
    raw = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode()
    sign = hashlib.md5(base64.b64encode(raw) + get_setting("crypto_api_key").encode()).hexdigest()


USDT_TRC20_CONTRACT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"
TRONGRID_API = "https://api.trongrid.io/v1/accounts/{address}/transactions/trc20"


def _get_json(url: str, headers: dict[str, str] | None = None) -> dict:
    request = urllib.request.Request(url, headers={"Accept": "application/json", **(headers or {})}, method="GET")
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return json.loads(response.read().decode() or "{}")
    except urllib.error.HTTPError as error:
        detail = error.read().decode(errors="replace")[:400]
        raise RuntimeError(f"HTTP {error.code}: {detail}") from error
    except Exception as error:  # noqa: BLE001
        raise RuntimeError(str(error)) from error


def verify_trc20_onchain(invoice, txid: str | None = None, fetcher=_get_json) -> dict:
    """Verify a manual USDT TRC-20 payment on-chain via TronGrid with txid replay protection."""
    wallet = (get_setting("usdt_trc20") or os.environ.get("USDT_TRC20") or "").strip()
    if not wallet:
        return {"ok": False, "error": "USDT_TRC20 wallet is not configured"}

    expected_usdt = usd_amount(invoice["amount_kop"])
    url = TRONGRID_API.format(address=wallet) + "?only_confirmed=true&only_to=true&limit=50"
    headers = {}
    api_key = (get_setting("trongrid_api_key") or os.environ.get("TRONGRID_API_KEY") or "").strip()
    if api_key:
        headers["TRON-PRO-API-KEY"] = api_key

    try:
        payload = fetcher(url, headers)
    except RuntimeError as error:
        return {"ok": False, "error": f"TronGrid lookup failed: {error}"}

    txs = payload.get("data") or []
    target_txid = (txid or "").strip()
    for tx_item in txs:
        token_info = tx_item.get("token_info") or {}
        if token_info.get("address") != USDT_TRC20_CONTRACT:
            continue
        if (tx_item.get("to") or "").strip() != wallet:
            continue
        tx_hash = (tx_item.get("transaction_id") or "").strip()
        if not tx_hash:
            continue
        if target_txid and tx_hash != target_txid:
            continue

        decimals = int(token_info.get("decimals") or 6)
        raw_value = int(tx_item.get("value") or 0)
        received_usdt = raw_value / (10 ** decimals)
        if received_usdt + 0.01 < expected_usdt:
            continue

        # Replay guard: ensure this txid hasn't already settled another paid invoice
        existing = one("SELECT id FROM invoices WHERE external_id = ? AND status = 'paid'", (tx_hash,))
        if existing and existing["id"] != invoice["id"]:
            continue

        return {
            "ok": True,
            "txid": tx_hash,
            "amountUsdt": round(received_usdt, 6),
            "expectedUsdt": expected_usdt,
        }

    return {"ok": False, "error": "No matching confirmed USDT TRC-20 transfer found"}
    return {"merchant": get_setting("crypto_merchant_id"), "sign": sign}


def verify_nowpayments(raw: bytes, signature: str) -> bool:
    secret = get_setting("crypto_ipn_secret")
    if not secret or not signature:
        return False
    try:
        payload = json.loads(raw.decode())
    except ValueError:
        return False
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
    digest = hmac.new(secret.encode(), canonical, hashlib.sha512).hexdigest()
    return hmac.compare_digest(digest, signature)


def verify_cryptomus(raw: bytes, signature: str) -> bool:
    key = get_setting("crypto_api_key")
    if not key or not signature:
        return False
    digest = hashlib.md5(base64.b64encode(raw) + key.encode()).hexdigest()
    return hmac.compare_digest(digest, signature)


def webhook_status(payload: dict) -> str:
    return str(payload.get("payment_status") or payload.get("status") or "").lower()


def webhook_order_id(payload: dict) -> str:
    return str(payload.get("order_id") or payload.get("orderId") or "")


def invoice_by_order(order_id: str):
    return one("SELECT * FROM invoices WHERE id = ?", (order_id,)) if order_id else None


def is_success(status: str) -> bool:
    return status in SUCCESS_STATUSES


def remember_webhook(invoice, payload: dict) -> None:
    try:
        meta = json.loads(invoice["meta"] or "{}")
    except ValueError:
        meta = {}
    if not isinstance(meta, dict):
        meta = {}
    meta["cryptoWebhook"] = {k: payload.get(k) for k in ("payment_status", "status", "pay_amount", "pay_currency", "actually_paid")}
    meta["cryptoWebhookAt"] = now_iso()
    execute("UPDATE invoices SET meta = ? WHERE id = ?", (json.dumps(meta, ensure_ascii=False), invoice["id"]))
