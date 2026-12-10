"""Browser end-to-end tests: Next UI -> FastAPI backend."""

from __future__ import annotations

import os
import re
import subprocess
import sys
import time
import urllib.request
import uuid
from pathlib import Path

import pytest
from playwright.sync_api import expect, sync_playwright

pytestmark = pytest.mark.e2e

ROOT = Path(__file__).resolve().parents[3]
BACKEND = ROOT / "backend"
API_PORT = 8792
WEB_PORT = 3100
API_URL = f"http://127.0.0.1:{API_PORT}"
BASE_URL = f"http://127.0.0.1:{WEB_PORT}"
ADMIN_EMAIL = "admin@test.abyss"
ADMIN_PASSWORD = "AdminPass123"
E2E_DB_URL = "postgresql://postgres:change_me@127.0.0.1:5432/abyss_e2e"


def _reset_db() -> None:
    import psycopg

    with psycopg.connect(E2E_DB_URL, autocommit=True) as conn:
        conn.execute("DROP SCHEMA IF EXISTS public CASCADE")
        conn.execute("CREATE SCHEMA public")


def _kill_port(port: int) -> None:
    out = subprocess.check_output(["netstat", "-ano"], text=True, errors="ignore")
    for line in out.splitlines():
        if f":{port}" in line and "LISTENING" in line.upper():
            pid = line.split()[-1]
            subprocess.run(["taskkill", "/PID", pid, "/T", "/F"], capture_output=True)


def _wait(url: str) -> None:
    for _ in range(150):
        try:
            with urllib.request.urlopen(url, timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.2)
    raise RuntimeError(f"{url} did not start")


@pytest.fixture(scope="module")
def servers(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("e2e")
    _reset_db()
    env = os.environ.copy()
    env.update(
        {
            "DATABASE_URL": E2E_DB_URL,
            "ADMIN_EMAIL": ADMIN_EMAIL,
            "ADMIN_PASSWORD": ADMIN_PASSWORD,
            "SEED_DEMO": "0",
            "PROVIDER_API_KEY": "",
            "PROVIDER_BASE_URL": "",
            "PROVIDER_MODEL_FLASH": "",
            "PROVIDER_MODEL_PRO": "",
            "BASE_URL": API_URL,
            "APP_URL": BASE_URL,
            "FASTAPI_URL": API_URL,
            "NEXT_DIST_DIR": ".next-e2e",
            "NEXT_DB_DEBUG": "1",
            "BOT_SECRET": "test-bot",
            "PAYMENT_WEBHOOK_SECRET": "test-webhook",
        }
    )
    env_local = ROOT / "frontend" / ".env.local"
    env_local.write_text(
        "\n".join(
            [
                f"DATABASE_URL={E2E_DB_URL}",
                f"APP_URL={BASE_URL}",
                f"FASTAPI_URL={API_URL}",
                "NEXT_DB_DEBUG=1",
                "PROVIDER_API_KEY=",
                "PROVIDER_BASE_URL=",
                "PROVIDER_MODEL_FLASH=",
                "PROVIDER_MODEL_PRO=",
                "BOT_SECRET=test-bot",
                "PAYMENT_WEBHOOK_SECRET=test-webhook",
            ]
        ),
        encoding="utf-8",
    )
    _kill_port(API_PORT)
    _kill_port(WEB_PORT)
    api = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(API_PORT), "--log-level", "info"],
        cwd=BACKEND,
        env=env,
        stdout=open(tmp / "api.log", "w", encoding="utf-8"),
        stderr=subprocess.STDOUT,
    )
    web = subprocess.Popen(
        ["cmd.exe", "/c", f"npx next dev frontend -p {WEB_PORT}"],
        cwd=ROOT,
        env=env,
        stdout=open(tmp / "web.log", "w", encoding="utf-8"),
        stderr=subprocess.STDOUT,
    )
    try:
        _wait(f"{API_URL}/api/health")
        _wait(BASE_URL + "/")
        yield BASE_URL
    finally:
        env_local.unlink(missing_ok=True)
        for process in (web, api):
            subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], capture_output=True)


@pytest.fixture(scope="module")
def browser():
    with sync_playwright() as playwright:
        instance = playwright.chromium.launch()
        yield instance
        instance.close()


@pytest.fixture()
def page(browser):
    context = browser.new_context(viewport={"width": 1280, "height": 900})
    page = context.new_page()
    yield page
    context.close()


def _api(page, path, payload):
    import json

    response = page.context.request.post(f"{BASE_URL}{path}", data=json.dumps(payload), headers={"Content-Type": "application/json", "Origin": BASE_URL})
    cookie = response.headers.get("set-cookie", "") or response.headers.get("Set-Cookie", "")
    if cookie:
        pair = cookie.split(";", 1)[0]
        name, _, value = pair.partition("=")
        page.context.add_cookies([{"name": name, "value": value, "url": BASE_URL}])
        page.context.set_extra_http_headers({"Cookie": f"{name}={value}"})
    return response


def _register(page):
    email = f"e2e-{uuid.uuid4().hex[:10]}@test.abyss"
    response = _api(page, "/api/auth/register", {"email": email, "password": "Password123", "name": "E2E", "terms": True})
    assert response.ok, response.text()
    page.goto(f"{BASE_URL}/app")
    expect(page.locator(".composer textarea")).to_be_visible(timeout=15000)
    return email


def test_landing_renders(page, servers):
    page.goto(BASE_URL)
    expect(page).to_have_title(re.compile("ABYSS", re.I))
    expect(page.locator("h1").first).to_be_visible()
    expect(page.locator('nav a[href="/pricing"]')).to_be_visible()


def test_register_send_chat_and_logout(page, servers):
    _register(page)
    page.locator(".composer textarea").fill("Разбери мой оффер")
    page.locator(".send-btn").last.click()
    ai = page.locator(".msg-ai").last
    expect(ai).to_be_visible(timeout=15000)
    expect(ai).not_to_be_empty(timeout=25000)
    page.locator("aside .btn-ghost.btn-sm").click()
    page.wait_for_function("() => location.pathname === '/' || location.pathname === '/login'")


def test_register_validation(page, servers):
    page.goto(f"{BASE_URL}/register")
    inputs = page.locator(".auth-card input.input")
    inputs.nth(0).fill("E2E")
    inputs.nth(1).fill("bad@bad")
    inputs.nth(2).fill("Password123")
    page.locator('.auth-card input[type="checkbox"]').check()
    page.locator('.auth-card button[type="submit"]').click()
    expect(page.locator(".form-error")).to_be_visible(timeout=10000)


def test_admin_login_and_overview(page, servers):
    response = _api(page, "/api/auth/login", {"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert response.ok, response.text()
    page.goto(f"{BASE_URL}/admin")
    expect(page.locator(".kpi").first).to_be_visible(timeout=15000)
    page.goto(f"{BASE_URL}/admin/users")
    expect(page.locator("h1")).to_be_visible()
