"""Optional Stripe Checkout for card payments.

No SDK: signed form-encoded calls and webhook verification. Disabled unless
`stripe_secret_key` and `stripe_webhook_secret` are set in the admin panel.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import time
import urllib.error
import urllib.parse
import urllib.request

from .db import execute, now_iso
from .settings import get_setting

API = "https://api.stripe.com/v1/checkout/sessions"


def is_configured() -> bool:
    return bool(get_setting("stripe_secret_key") and get_setting("stripe_webhook_secret"))


def public_base() -> str:
    from .crypto_gateway import public_base as base

    return base()


def create_payment(invoice) -> dict:
    if not is_configured():
        return {"ok": False, "error": "Stripe is not configured"}
    currency = (invoice["currency"] if invoice["currency"] in ("usd", "eur") else (get_setting("stripe_currency") or "usd")).lower()[:3]
    # Stripe expects the smallest currency unit. For RUB fall back to base USD cents.
    amount = int(invoice["amount_minor"] or invoice["amount_kop"]) if currency == invoice["currency"] else int(invoice["amount_kop"])
    offer = invoice["offer_id"]
    base = public_base()
    payload = {
        "mode": "payment",
        "success_url": f"{base}/app/billing?invoice={invoice['id']}&paid=1",
        "cancel_url": f"{base}/app/billing?invoice={invoice['id']}",
        "client_reference_id": invoice["id"],
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": currency,
        "line_items[0][price_data][unit_amount]": str(amount),
        "line_items[0][price_data][product_data][name]": f"ABYSS — {offer}",
        "metadata[invoiceId]": invoice["id"],
        "payment_intent_data[metadata][invoiceId]": invoice["id"],
    }
    body = urllib.parse.urlencode(payload).encode()
    request = urllib.request.Request(
        API,
        data=body,
        method="POST",
        headers={
            "Authorization": "Bearer " + get_setting("stripe_secret_key"),
            "Content-Type": "application/x-www-form-urlencoded",
            "Idempotency-Key": "abyss-" + invoice["id"],
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            data = json.loads(response.read().decode() or "{}")
    except urllib.error.HTTPError as error:
        detail = error.read().decode(errors="replace")[:400]
        return {"ok": False, "error": f"Stripe HTTP {error.code}: {detail}"}
    except Exception as error:  # noqa: BLE001
        return {"ok": False, "error": str(error)}
    url = data.get("url")
    session_id = data.get("id")
    if not url:
        return {"ok": False, "error": "Stripe did not return a checkout URL"}
    meta = json.loads(invoice["meta"] or "{}")
    meta.update({"payUrl": url, "providerInvoiceId": session_id, "stripeAmount": amount, "stripeCurrency": currency, "chargeCurrency": currency})
    execute("UPDATE invoices SET meta = ?, external_id = ? WHERE id = ?", (json.dumps(meta, ensure_ascii=False), session_id, invoice["id"]))
    return {"ok": True, "url": url, "externalId": session_id}


def verify_signature(raw: bytes, header: str) -> bool:
    secret = get_setting("stripe_webhook_secret")
    if not secret or not header:
        return False
    parts = {}
    for chunk in header.split(","):
        if "=" in chunk:
            key, value = chunk.split("=", 1)
            parts.setdefault(key, []).append(value)
    try:
        timestamp = int(parts["t"][0])
    except (KeyError, ValueError, IndexError):
        return False
    if abs(time.time() - timestamp) > 300:
        return False
    signed = f"{timestamp}.".encode() + raw
    expected = hmac.new(secret.encode(), signed, hashlib.sha256).hexdigest()
    return any(hmac.compare_digest(expected, sig) for sig in parts.get("v1", []))


def webhook_invoice_id(payload: dict) -> str:
    obj = payload.get("data", {}).get("object", {})
    return str(
        obj.get("client_reference_id")
        or (obj.get("metadata") or {}).get("invoiceId")
        or ((obj.get("payment_intent") or {}).get("metadata") or {}).get("invoiceId")
        or ""
    )


def is_success(payload: dict) -> bool:
    obj = payload.get("data", {}).get("object", {})
    return payload.get("type") in ("checkout.session.completed", "checkout.session.async_payment_succeeded") and obj.get("payment_status") in ("paid", "no_payment_required")


def remember(payload: dict, invoice_id: str | None) -> None:
    if not invoice_id:
        return
    from .db import one

    invoice = one("SELECT * FROM invoices WHERE id = ?", (invoice_id,))
    if not invoice:
        return
    try:
        meta = json.loads(invoice["meta"] or "{}")
    except ValueError:
        meta = {}
    if not isinstance(meta, dict):
        meta = {}
    obj = payload.get("data", {}).get("object", {})
    meta["stripeWebhook"] = {"type": payload.get("type"), "payment_status": obj.get("payment_status"), "session": obj.get("id")}
    meta["stripeWebhookAt"] = now_iso()
    execute("UPDATE invoices SET meta = ? WHERE id = ?", (json.dumps(meta, ensure_ascii=False), invoice_id))
