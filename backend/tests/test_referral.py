from __future__ import annotations

from app.modern import billing
from app.modern.db import execute, one, query

from conftest import register


def _buyer_with_referrer(client):
    register(client, email="ref@test.abyss")
    referrer = one("SELECT * FROM users WHERE email='ref@test.abyss'")
    register(client, email="buyer@test.abyss", ref=referrer["ref_code"])
    buyer = one("SELECT * FROM users WHERE email='buyer@test.abyss'")
    assert buyer["referred_by"] == referrer["id"]
    return referrer, buyer


def test_first_payment_pays_5_percent(client):
    referrer, buyer = _buyer_with_referrer(client)
    invoice = billing.create_invoice(buyer, "shadow", "sbp")
    billing.mark_invoice_paid(invoice["id"], None)
    earning = one("SELECT * FROM referral_earnings WHERE user_id=? AND level=1", (referrer["id"],))
    assert earning["rate"] == 5
    assert earning["amount_kop"] == invoice["amount_kop"] * 5 // 100


def test_renewal_pays_5_percent(client):
    referrer, buyer = _buyer_with_referrer(client)
    first = billing.create_invoice(buyer, "shadow", "sbp")
    billing.mark_invoice_paid(first["id"], None)
    second = billing.create_invoice(buyer, "shadow", "sbp")
    billing.mark_invoice_paid(second["id"], None)
    rows = query("SELECT * FROM referral_earnings WHERE user_id=? AND level=1 ORDER BY created_at", (referrer["id"],))
    assert [row["rate"] for row in rows] == [5, 5]
    assert rows[1]["amount_kop"] == first["amount_kop"] * 5 // 100


def test_crypto_webhook_nowpayments(client):
    register(client)
    execute(
        "INSERT INTO settings (key,value,updated_at) VALUES ('crypto_gateway','nowpayments',?), ('crypto_ipn_secret','ipn-test',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        ("2026-01-01", "2026-01-01"),
    )
    invoice = client.post("/api/billing/checkout", json={"offerId": "shadow", "provider": "crypto"}).json()
    assert invoice["id"]
    import hashlib
    import hmac
    import json

    payload = {"order_id": invoice["id"], "payment_status": "finished", "payment_id": "np-1"}
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    signature = hmac.new(b"ipn-test", raw.encode(), hashlib.sha512).hexdigest()
    response = client.post("/api/webhooks/crypto/nowpayments", content=raw, headers={"x-nowpayments-sig": signature})
    assert response.status_code == 200
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    assert user["plan"] == "shadow"
    duplicate = client.post("/api/webhooks/crypto/nowpayments", content=raw, headers={"x-nowpayments-sig": signature})
    assert duplicate.status_code == 200
