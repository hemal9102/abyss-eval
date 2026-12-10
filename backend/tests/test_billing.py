from __future__ import annotations

from app.modern.db import execute, one, query
from conftest import register


def test_checkout_creates_invoice(client):
    register(client)
    response = client.post("/api/billing/checkout", json={"offerId": "shadow", "provider": "sbp"})
    assert response.status_code == 200
    invoice = one("SELECT * FROM invoices WHERE id=?", (response.json()["id"],))
    assert invoice["amount_kop"] == 900
    assert invoice["status"] == "pending"


def test_checkout_unknown_offer(client):
    register(client)
    assert client.post("/api/billing/checkout", json={"offerId": "nope"}).status_code == 400


def test_checkout_pending_limit(client):
    register(client)
    execute("UPDATE settings SET value='8' WHERE key='fraud_max_open_invoices'")
    for _ in range(8):
        assert client.post("/api/billing/checkout", json={"offerId": "shadow"}).status_code == 200
    assert client.post("/api/billing/checkout", json={"offerId": "shadow"}).status_code == 400


def test_redeem_code_grants_plan(client):
    register(client)
    execute("INSERT INTO redeem_codes (code, offer_id, max_uses, uses, days, credits, created_at) VALUES ('GIFT', 'abyss', 3, 0, 7, 300, ?)", ("2026-01-01T00:00:00Z",))
    response = client.post("/api/redeem", json={"code": "gift"})
    assert response.status_code == 200
    assert response.json()["plan"] == "abyss"
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    assert user["plan"] == "abyss"
    assert user["credits_milli"] == 150000 + 300000
    assert one("SELECT uses FROM redeem_codes WHERE code='GIFT'")["uses"] == 1
    assert client.post("/api/redeem", json={"code": "GIFT"}).status_code == 400


def test_redeem_unknown(client):
    register(client)
    assert client.post("/api/redeem", json={"code": "NOPE"}).status_code == 400


def test_share_only_assistant(client):
    register(client)
    from unittest.mock import patch
    from app.modern import llm

    def fake(messages, mode, max_tokens, on_delta, model="flash"):
        on_delta("РћС‚РІРµС‚")
        return {"in": 2, "out": 1, "model": "fake", "demo": True}

    with patch.object(llm, "call_provider", fake):
        import json

        response = client.post("/api/chat", json={"message": "РџСЂРёРІРµС‚"})
        events = [json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:")]
    assistant_id = events[0]["assistantMessageId"]
    share = client.post(f"/api/messages/{assistant_id}/share")
    assert share.status_code == 200
    assert share.json()["url"].startswith("/s/")
    assert client.post(f"/api/messages/{assistant_id}/share").json()["url"] == share.json()["url"]
    assert query("SELECT * FROM share_tokens")


def test_webhook_payment(client):
    register(client)
    invoice = client.post("/api/billing/checkout", json={"offerId": "shadow"}).json()
    invoice_id = invoice["id"]
    assert one("SELECT credits FROM invoices WHERE id=?", (invoice_id,))["credits"] == 2000
    import hashlib
    import hmac
    import json

    raw = json.dumps({"event": "invoice.paid", "invoiceId": invoice_id})
    signature = hmac.new(b"test-webhook", raw.encode(), hashlib.sha256).hexdigest()
    response = client.post("/api/webhooks/payments", content=raw, headers={"x-abyss-signature": signature})
    assert response.json() == {"ok": True}
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    assert user["plan"] == "shadow"
    assert user["credits_milli"] == 150000 + 2000000
    duplicate = client.post("/api/webhooks/payments", content=raw, headers={"x-abyss-signature": signature})
    assert duplicate.json() == {"duplicate": True}


def test_webhook_bad_signature(client):
    assert client.post("/api/webhooks/payments", content="{}", headers={"x-abyss-signature": "bad"}).status_code == 401
