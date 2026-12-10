from __future__ import annotations

import hashlib
import hmac
import json

from app.modern import billing
from app.modern.db import execute, one
from conftest import register


def _invoice(client, provider="crypto"):
    register(client)
    response = client.post("/api/billing/checkout", json={"offerId": "shadow", "provider": provider})
    assert response.status_code == 200
    return response.json()["id"]


def test_crypto_webhook_rejects_underpayment(client):
    invoice_id = _invoice(client)
    execute(
        "UPDATE invoices SET meta=? WHERE id=?",
        (json.dumps({"cryptoAmountUsd": 9.27}), invoice_id),
    )
    execute("INSERT INTO settings (key,value,updated_at) VALUES ('crypto_ipn_secret','ipn',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", ("2026-01-01",))
    payload = {"order_id": invoice_id, "payment_status": "finished", "price_amount": 2.0, "payment_id": "np-x"}
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    signature = hmac.new(b"ipn", raw.encode(), hashlib.sha512).hexdigest()
    response = client.post("/api/webhooks/crypto/nowpayments", content=raw, headers={"x-nowpayments-sig": signature})
    assert response.status_code == 200
    assert response.json().get("underpaid") is True
    assert one("SELECT status FROM invoices WHERE id=?", (invoice_id,))["status"] == "underpaid"


def test_crypto_webhook_accepts_full_amount(client):
    invoice_id = _invoice(client)
    execute(
        "UPDATE invoices SET meta=? WHERE id=?",
        (json.dumps({"cryptoAmountUsd": 9.27}), invoice_id),
    )
    execute("INSERT INTO settings (key,value,updated_at) VALUES ('crypto_ipn_secret','ipn',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", ("2026-01-01",))
    payload = {"order_id": invoice_id, "payment_status": "finished", "price_amount": 9.27, "payment_id": "np-y"}
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    signature = hmac.new(b"ipn", raw.encode(), hashlib.sha512).hexdigest()
    response = client.post("/api/webhooks/crypto/nowpayments", content=raw, headers={"x-nowpayments-sig": signature})
    assert response.status_code == 200
    assert one("SELECT status FROM invoices WHERE id=?", (invoice_id,))["status"] == "paid"


def test_stripe_signature_and_underpayment(client, monkeypatch):
    invoice_id = _invoice(client, provider="stripe")
    secret = "whsec_test"
    execute("INSERT INTO settings (key,value,updated_at) VALUES ('stripe_webhook_secret',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (secret, "2026-01-01"))
    payload = {"type": "checkout.session.completed", "data": {"object": {"id": "cs_1", "client_reference_id": invoice_id, "payment_status": "paid", "amount_total": 100}}}
    raw = json.dumps(payload)
    import time

    timestamp = int(time.time())
    signature = hmac.new(secret.encode(), f"{timestamp}.{raw}".encode(), hashlib.sha256).hexdigest()
    response = client.post("/api/webhooks/stripe", content=raw, headers={"stripe-signature": f"t={timestamp},v1={signature}"})
    assert response.status_code == 200
    assert response.json().get("underpaid") is True


def test_cancel_invoice(client):
    invoice_id = _invoice(client)
    assert billing.cancel_invoice(invoice_id, None)
    assert one("SELECT status FROM invoices WHERE id=?", (invoice_id,))["status"] == "rejected"
    assert not billing.cancel_invoice(invoice_id, None)
