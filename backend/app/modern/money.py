"""Money and time helpers. Persisted amounts are USD cents."""

from __future__ import annotations

from datetime import datetime, timezone


def usd(cents: int) -> str:
    value = (cents or 0) / 100
    if value == int(value):
        return f"${int(value):,}"
    return f"${value:,.2f}"


CURRENCIES = ("usd", "eur", "rub")


def currency_amount(base_cents: int, currency: str, usd_rub: float, eur_rub: float) -> int:
    """Convert base USD cents into the currency's smallest unit."""
    value = max(0, int(base_cents or 0))
    if currency == "rub":
        return max(1, round(value * max(1.0, usd_rub)))
    if currency == "eur":
        return max(1, round(value * max(1.0, eur_rub) / max(1.0, usd_rub)))
    return max(1, value)


def money(minor: int, currency: str) -> str:
    value = (minor or 0) / 100
    if currency == "rub":
        return f"₽{value:,.0f}"
    symbol = "€" if currency == "eur" else "$"
    return f"{symbol}{value:,.2f}" if value != int(value) else f"{symbol}{int(value):,}"


def rub_from_usd(cents: int, fx: float) -> str:
    value = round((cents or 0) / 100 * max(1.0, fx))
    return f"₽{value:,}"


def rub(cents: int) -> str:
    """Kept for old call sites; the argument is USD cents."""
    return usd(cents)


def utc_date() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


msk_date = utc_date


def days_left(iso: str | None) -> int:
    if not iso:
        return 0
    try:
        target = datetime.fromisoformat(iso.replace("Z", "+00:00"))
        return max(0, int((target - datetime.now(timezone.utc)).total_seconds() // 86400))
    except ValueError:
        return 0
