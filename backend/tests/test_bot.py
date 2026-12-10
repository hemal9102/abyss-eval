from __future__ import annotations

from app.modern.db import one
from conftest import register

BOT = {"x-bot-secret": "test-bot"}


def test_bot_requires_secret(client):
    assert client.post("/api/bot/me", json={"telegramId": "1"}).status_code == 401


def test_bot_login_and_me(client):
    response = client.post("/api/bot/login", headers=BOT, json={"telegramId": "123", "name": "TG"})
    assert response.status_code == 200
    payload = response.json()
    assert payload["created"] is True
    assert "/auth/magic?token=" in payload["url"]
    user = one("SELECT * FROM users WHERE telegram_id='123'")
    assert user["credits_milli"] == 150000

    me = client.post("/api/bot/me", headers=BOT, json={"telegramId": "123"}).json()
    assert me["name"] == "TG"
    assert me["creditsMilli"] == 150000

    second = client.post("/api/bot/login", headers=BOT, json={"telegramId": "123", "name": "TG"})
    assert second.json()["created"] is False


def test_bot_offers_and_purchase(client):
    client.post("/api/bot/login", headers=BOT, json={"telegramId": "321", "name": "TG2"})
    offers = client.get("/api/bot/offers", headers=BOT)
    assert offers.status_code == 200
    assert offers.json()["offers"]
    first = offers.json()["offers"][0]
    purchase = client.post("/api/bot/purchase", headers=BOT, json={"telegramId": "321", "offerId": first["id"], "chargeId": "ch-1", "stars": first["stars"]})
    assert purchase.status_code == 200
    assert one("SELECT status FROM invoices WHERE external_id='ch-1'")["status"] == "paid"
    duplicate = client.post("/api/bot/purchase", headers=BOT, json={"telegramId": "321", "offerId": first["id"], "chargeId": "ch-1"})
    assert duplicate.json()["duplicate"] is True


def test_bot_magic_consumed_once(client):
    url = client.post("/api/bot/login", headers=BOT, json={"telegramId": "999"}).json()["url"]
    token = url.split("token=")[1]
    first = client.get(f"/auth/magic?token={token}", follow_redirects=False)
    assert first.status_code in (302, 307)
    second = client.get(f"/auth/magic?token={token}", follow_redirects=False)
    assert "/login" in second.headers["location"]


def test_bot_unknown_user(client):
    assert client.post("/api/bot/me", headers=BOT, json={"telegramId": "404"}).status_code == 404
    assert client.post("/api/bot/purchase", headers=BOT, json={"telegramId": "404", "offerId": "shadow"}).status_code == 404
