"""Sessions, users and magic links on the v2 schema."""

from __future__ import annotations

import string
import secrets

from .crypto import hash_password, random_token, sha256, verify_password
from .db import execute, now_iso, one, random_id
from .deps import COOKIE
from .settings import get_number


def create_session(user_id: str, ip: str | None = None, ua: str | None = None) -> str:
    raw = random_token(32)
    from datetime import datetime, timedelta, timezone

    expires = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat().replace("+00:00", "Z")
    execute("INSERT INTO sessions (token_hash, user_id, expires_at, ip, ua, created_at) VALUES (?, ?, ?, ?, ?, ?)", (sha256(raw), user_id, expires, ip, ua, now_iso()))
    execute(
        "DELETE FROM sessions WHERE user_id = ? AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20)",
        (user_id, user_id),
    )
    return raw


def destroy_session(raw: str | None) -> None:
    if raw:
        execute("DELETE FROM sessions WHERE token_hash = ?", (sha256(raw),))


def verify_login(email: str, password: str):
    user = one("SELECT * FROM users WHERE email = ? COLLATE NOCASE LIMIT 1", (email,))
    if not user or user["status"] == "banned" or not verify_password(password, user["password_hash"]):
        return None
    return user


def create_magic_token(user_id: str) -> str:
    raw = random_token(24)
    from datetime import datetime, timedelta, timezone

    expires = (datetime.now(timezone.utc) + timedelta(minutes=20)).isoformat().replace("+00:00", "Z")
    execute("INSERT INTO magic_tokens (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)", (sha256(raw), user_id, expires, now_iso()))
    return raw


def consume_magic_token(raw: str):
    digest = sha256(raw)
    claimed = one(
        "UPDATE magic_tokens SET used = 1 WHERE token_hash = ? AND used = 0 AND expires_at > ? RETURNING user_id",
        (digest, now_iso()),
    )
    if not claimed:
        return None
    user = one("SELECT * FROM users WHERE id = ?", (claimed["user_id"],))
    if not user or user["status"] == "banned":
        return None
    return user


def find_or_create_telegram(telegram_id: str, username: str | None, name: str, ip: str, lang: str = "en"):
    existing = one("SELECT * FROM users WHERE telegram_id = ?", (telegram_id,))
    if existing:
        return existing, False
    alphabet = string.ascii_uppercase + "23456789"
    user_id = "usr_tg_" + random_id(10)
    code = "".join(secrets.choice(alphabet) for _ in range(8))
    execute(
        "INSERT INTO users (id, email, name, telegram_id, telegram_username, lang, currency, credits_milli, ref_code, signup_ip, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?, 0, ?, ?, ?)",
        (user_id, name, telegram_id, username, "ru" if lang == "ru" else "en", "rub" if lang == "ru" else "usd", code, ip, now_iso()),
    )
    return one("SELECT * FROM users WHERE id = ?", (user_id,)), True


def signup_credits() -> int:
    return int(get_number("signup_credits"))
