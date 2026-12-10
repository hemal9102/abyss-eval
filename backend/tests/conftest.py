from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app.modern import db as mdb  # noqa: E402

ADMIN_EMAIL = "admin@test.abyss"
ADMIN_PASSWORD = "AdminPass123"
TEST_DATABASE_URL = "postgresql://postgres:change_me@127.0.0.1:5432/abyss_test"


def _drop_all() -> None:
    import psycopg

    with psycopg.connect(TEST_DATABASE_URL, autocommit=True) as conn:
        conn.execute("DROP SCHEMA IF EXISTS public CASCADE")
        conn.execute("CREATE SCHEMA public")


@pytest.fixture()
def db_path(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", TEST_DATABASE_URL)
    monkeypatch.setenv("ADMIN_EMAIL", ADMIN_EMAIL)
    monkeypatch.setenv("ADMIN_PASSWORD", ADMIN_PASSWORD)
    monkeypatch.setenv("PROVIDER_API_KEY", "")
    monkeypatch.setenv("PROVIDER_BASE_URL", "")
    monkeypatch.setenv("PROVIDER_MODEL_FLASH", "")
    monkeypatch.setenv("PROVIDER_MODEL_PRO", "")
    monkeypatch.setenv("BOT_SECRET", "test-bot")
    monkeypatch.setenv("PAYMENT_WEBHOOK_SECRET", "test-webhook")
    mdb.reset()
    _drop_all()
    mdb.init_db()
    mdb.execute("UPDATE settings SET value='0' WHERE key='provider_use_proxy'")
    yield TEST_DATABASE_URL
    mdb.reset()


@pytest.fixture()
def client(db_path):
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as test_client:
        yield test_client


def register(client, email="user@test.abyss", password="Password123", name="Тест", **extra):
    response = client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "name": name, "terms": True, **extra},
        headers={"Origin": "http://testserver"},
    )
    assert response.status_code == 200, response.text
    return response


def login(client, email=ADMIN_EMAIL, password=ADMIN_PASSWORD):
    response = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
        headers={"Origin": "http://testserver"},
    )
    assert response.status_code == 200, response.text
    return response


def modern_user(email="user@test.abyss"):
    return mdb.one("SELECT * FROM users WHERE email=?", (email,))
