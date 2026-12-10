from __future__ import annotations

import hashlib
import hmac
import json

from app.modern import billing, partners
from app.modern.db import execute, one
from conftest import register


def _crypto_signature(payload: dict, secret: str = "ipn") -> tuple[str, str]:
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return raw, hmac.new(secret.encode(), raw.encode(), hashlib.sha512).hexdigest()


def test_partner_payout_requires_approval(client):
    register(client, intent="partner")
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    execute(
        "INSERT INTO referral_earnings (id,user_id,source_user_id,invoice_id,level,rate,amount_kop,status,available_at,created_at) VALUES ('e1',?,'x','i1',1,100,5000,'approved',?,?)",
        (user["id"], "2026-01-01", "2026-01-01"),
    )
    blocked = billing.request_payout(user, "usdt", "TAddress123456789012345678901234")
    assert blocked["ok"] is False
    partners.set_status(user["id"], "active")
    fresh = one("SELECT * FROM users WHERE id=?", (user["id"],))
    assert billing.request_payout(fresh, "usdt", "TAddress123456789012345678901234")["ok"] is True


def test_custom_partner_rates_are_used(client):
    register(client, email="ref@test.abyss", intent="partner")
    referrer = one("SELECT * FROM users WHERE email='ref@test.abyss'")
    partners.set_status(referrer["id"], "active")
    partners.update_partner = None  # type: ignore[attr-defined]
    execute("UPDATE partners SET first_rate=80, recurring_rate=10 WHERE user_id=?", (referrer["id"],))
    register(client, email="buyer@test.abyss", ref=referrer["ref_code"])
    buyer = one("SELECT * FROM users WHERE email='buyer@test.abyss'")
    invoice = billing.create_invoice(buyer, "shadow", "sbp")
    billing.mark_invoice_paid(invoice["id"], None)
    earning = one("SELECT * FROM referral_earnings WHERE invoice_id=?", (invoice["id"],))
    assert earning["rate"] == 80
    assert earning["amount_kop"] == invoice["amount_kop"] * 80 // 100


def test_invoice_currency_conversion(client):
    register(client, currency="eur")
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    invoice = billing.create_invoice(user, "shadow", "crypto", "eur")
    assert invoice["currency"] == "eur"
    assert invoice["amount_minor"] > 0
    assert invoice["amount_minor"] != invoice["amount_kop"]


def test_expired_webhook_marks_invoice(client):
    register(client)
    execute("INSERT INTO settings (key,value,updated_at) VALUES ('crypto_ipn_secret','ipn',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", ("2026-01-01",))
    invoice = client.post("/api/billing/checkout", json={"offerId": "shadow", "provider": "crypto"}).json()
    payload = {"order_id": invoice["id"], "payment_status": "expired"}
    raw, signature = _crypto_signature(payload)
    response = client.post("/api/webhooks/crypto/nowpayments", content=raw, headers={"x-nowpayments-sig": signature})
    assert response.status_code == 200
    assert one("SELECT status FROM invoices WHERE id=?", (invoice["id"],))["status"] == "expired"


def test_underpaid_then_paid(client):
    register(client)
    execute("INSERT INTO settings (key,value,updated_at) VALUES ('crypto_ipn_secret','ipn',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", ("2026-01-01",))
    invoice = client.post("/api/billing/checkout", json={"offerId": "shadow", "provider": "crypto"}).json()
    execute("UPDATE invoices SET meta=? WHERE id=?", (json.dumps({"cryptoAmountUsd": 9.27}), invoice["id"]))
    low = {"order_id": invoice["id"], "payment_status": "finished", "price_amount": 2.0, "payment_id": "a"}
    raw, signature = _crypto_signature(low)
    client.post("/api/webhooks/crypto/nowpayments", content=raw, headers={"x-nowpayments-sig": signature})
    assert one("SELECT status FROM invoices WHERE id=?", (invoice["id"],))["status"] == "underpaid"
    full = {"order_id": invoice["id"], "payment_status": "finished", "price_amount": 9.27, "payment_id": "b"}
    raw, signature = _crypto_signature(full)
    client.post("/api/webhooks/crypto/nowpayments", content=raw, headers={"x-nowpayments-sig": signature})
    assert one("SELECT status FROM invoices WHERE id=?", (invoice["id"],))["status"] == "paid"
