from __future__ import annotations

from app.modern.db import execute, one
from conftest import ADMIN_EMAIL, ADMIN_PASSWORD, login, modern_user, register


def test_register_login_logout(client):
    response = register(client)
    user = modern_user()
    assert user["plan"] == "free"
    assert user["credits_milli"] == 150000
    assert user["ref_code"]
    assert "abyss_session" in client.cookies

    assert client.post("/api/auth/logout").json() == {"ok": True}
    bad = client.post("/api/auth/login", json={"email": "user@test.abyss", "password": "nope"})
    assert bad.status_code == 401

    login(client, "user@test.abyss", "Password123")
    assert client.cookies.get("abyss_session")


def test_register_validation(client):
    assert client.post("/api/auth/register", json={"email": "bad", "password": "Password123", "terms": True}).json()["code"] == "bad_request"
    assert client.post("/api/auth/register", json={"email": "ab@bb.ru", "password": "short", "terms": True}).status_code == 400
    assert client.post("/api/auth/register", json={"email": "ab@bb.ru", "password": "Password123"}).status_code == 400
    register(client)
    duplicate = client.post("/api/auth/register", json={"email": "USER@test.abyss", "password": "Password123", "terms": True})
    assert duplicate.status_code == 400


def test_admin_login_and_me_shape(client):
    response = login(client)
    assert response.json() == {"ok": True}
    admin = one("SELECT * FROM users WHERE email=?", (ADMIN_EMAIL,))
    assert admin["role"] == "admin"


def test_banned_user_cannot_login(client):
    register(client)
    user = modern_user()
    execute("UPDATE users SET status='banned' WHERE id=?", (user["id"],))
    client.post("/api/auth/logout")
    response = client.post("/api/auth/login", json={"email": user["email"], "password": "Password123"})
    assert response.status_code == 401


def test_referral_attribution(client):
    referrer = one("SELECT * FROM users WHERE role='admin'")
    register(client, email="friend@test.abyss", ref=referrer["ref_code"])
    friend = modern_user("friend@test.abyss")
    assert friend["referred_by"] == referrer["id"]
    assert friend["credits_milli"] == 150000 + 150000


def test_login_rate_limit(client):
    register(client)
    client.post("/api/auth/logout")
    for _ in range(8):
        client.post("/api/auth/login", json={"email": "user@test.abyss", "password": "bad"})
    response = client.post("/api/auth/login", json={"email": "user@test.abyss", "password": "bad"})
    assert response.status_code == 429
