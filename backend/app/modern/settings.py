"""Settings access on the v2 schema."""

from __future__ import annotations

from .db import now_iso, one, execute
from .schema import DEFAULT_SETTINGS


def get_setting(key: str) -> str:
    row = one("SELECT value FROM settings WHERE key = ?", (key,))
    return row["value"] if row else DEFAULT_SETTINGS.get(key, "")


def get_number(key: str) -> float:
    try:
        return float(get_setting(key))
    except (TypeError, ValueError):
        return 0.0


def get_bool(key: str) -> bool:
    return get_setting(key) == "1"


def set_setting(key: str, value: str) -> None:
    execute(
        "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
        (key, value, now_iso()),
    )

