"""Session dependencies for the v2 schema."""

from __future__ import annotations

from typing import Annotated

from fastapi import Cookie, Depends, Request

from ..errors import ApiError
from .crypto import sha256
from .db import execute, now_iso, one
from .money import utc_date
from .settings import get_number

COOKIE = "abyss_session"


def _user(raw: str | None):
    if not raw:
        return None
    row = one(
        "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? LIMIT 1",
        (sha256(raw), now_iso()),
    )
    if not row or row["status"] == "banned":
        return None
    return row


def optional_user(abyss_session: Annotated[str | None, Cookie()] = None):
    return _user(abyss_session)


def require_user(user=Depends(optional_user)):
    if not user:
        raise ApiError("Authentication required", 401)
    return sync_user_state(user)


def require_admin(user=Depends(require_user)):
    if user["role"] != "admin":
        raise ApiError("Owner only", 403)
    return user


def sync_user_state(user):
    now = now_iso()
    current = user
    if current["plan"] != "free" and current["plan_until"] and current["plan_until"] < now:
        execute("UPDATE users SET plan='free', plan_until=NULL WHERE id=?", (current["id"],))
        current = one("SELECT * FROM users WHERE id=?", (current["id"],))
    if current["plan"] == "free" and current["role"] != "admin":
        today = utc_date()
        if current["free_date"] != today:
            target = max(current["credits_milli"], int(get_number("free_daily_credits")) * 1000)
            execute("UPDATE users SET credits_milli=?, free_date=? WHERE id=?", (target, today, current["id"]))
            current = one("SELECT * FROM users WHERE id=?", (current["id"],))
    return current


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    return forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "")


def user_agent(request: Request) -> str:
    return request.headers.get("user-agent", "")[:300]


def same_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if not origin:
        return
    from urllib.parse import urlparse

    from .settings import get_setting

    netloc = urlparse(origin).netloc
    parsed = urlparse(origin)
    app = urlparse(get_setting("app_url"))
    allowed = {
        request.headers.get("host", ""),
        request.headers.get("x-forwarded-host", ""),
        app.netloc,
        "localhost:3000",
        "127.0.0.1:3000",
    }
    allowed_hosts = {app.hostname, "localhost", "127.0.0.1"}
    if netloc in allowed or (parsed.hostname and parsed.hostname in allowed_hosts):
        return
    raise ApiError(f"Bad origin: {origin} | host={request.headers.get('host')} | xfh={request.headers.get('x-forwarded-host')}", 403)


def rate_limit(bucket: str, limit: int, window: int) -> bool:
    import random
    from datetime import datetime, timedelta, timezone

    now = datetime.now(timezone.utc)
    now_text = now.isoformat().replace("+00:00", "Z")
    reset = (now + timedelta(seconds=window)).isoformat().replace("+00:00", "Z")
    row = one(
        """INSERT INTO rate_limits (bucket, count, reset_at) VALUES (?, 1, ?)
           ON CONFLICT (bucket) DO UPDATE SET
             count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
             reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END
           RETURNING count""",
        (bucket, reset, now_text, now_text, reset),
    )
    if random.random() < 0.01:
        execute("DELETE FROM rate_limits WHERE reset_at < ?", (now_text,))
    return bool(row and row["count"] <= limit)
