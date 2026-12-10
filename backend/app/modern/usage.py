"""Credit reservation, monthly token quota and settlement."""

from __future__ import annotations

import math
from datetime import datetime, timezone

from .db import execute, now_iso, one, random_id, scalar
from .plans import plan_token_limit
from .pricing import calc_cost_and_credits, price_settings, token_rates


def estimate_chars(chars: int) -> int:
    return max(1, math.ceil(chars / 2.6))


def month_start_iso() -> str:
    now = datetime.now(timezone.utc)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0).isoformat(timespec="seconds").replace("+00:00", "Z")


def tokens_used_this_month(user_id: str) -> int:
    return int(scalar("SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0) FROM usage_logs WHERE user_id = ? AND created_at >= ?", (user_id, month_start_iso())) or 0)


def token_status(user) -> dict:
    """Месячный лимит токенов по тарифу. У админа — без лимита."""
    if user["role"] == "admin":
        return {"limit": 0, "used": 0, "remaining": -1, "unlimited": True}
    limit = plan_token_limit(user["plan"])
    used = tokens_used_this_month(user["id"])
    return {"limit": limit, "used": used, "remaining": max(0, limit - used), "unlimited": False}


def reserve_credits(user, model: str, prompt_chars: int, max_output_wanted: int, token_cap: int | None = None) -> dict:
    if user["role"] == "admin":
        return {"reservedMilli": 0, "maxOutput": max_output_wanted, "estimatedInput": estimate_chars(prompt_chars)}
    settings = price_settings()
    rates = token_rates(settings, model)
    estimated_input = estimate_chars(prompt_chars)
    available = max(0, user["credits_milli"])
    if available < 50:
        return {"error": "Out of credits. Top up or upgrade your plan."}
    input_cost = estimated_input * rates["input"]
    max_by_balance = math.floor((available - input_cost - 20) / max(rates["output"], 0.000001))
    max_output = min(max_output_wanted, max(0, max_by_balance))
    if token_cap is not None:
        max_output = min(max_output, max(0, token_cap - estimated_input))
    if max_output < 120:
        return {"error": "Not enough credits for one answer. Top up your balance."}
    reserved = min(available, max(1, math.ceil(input_cost + max_output * rates["output"])))
    changed = execute(
        "UPDATE users SET credits_milli = credits_milli - ? WHERE id = ? AND credits_milli >= ?",
        (reserved, user["id"], reserved),
    )
    if not changed:
        return {"error": "Balance changed during reservation. Retry."}
    return {"reservedMilli": reserved, "maxOutput": max_output, "estimatedInput": estimated_input}


def settle_usage(user_id: str, model: str, prompt_tokens: int, cached_tokens: int, completion_tokens: int, reserved_milli: int, chat_id: str, message_id: str, free: bool = False) -> dict:
    settings = price_settings()
    cost_micros, credits_milli = calc_cost_and_credits(settings, model, {"input": prompt_tokens, "cached": cached_tokens, "output": completion_tokens})
    charged = max(1, credits_milli)
    if not free:
        execute("UPDATE users SET credits_milli = MAX(0, credits_milli + ?) WHERE id = ?", (reserved_milli - charged, user_id))
    execute(
        "INSERT INTO usage_logs (id, user_id, chat_id, message_id, model, prompt_tokens, cached_tokens, completion_tokens, cost_micros, credits_milli, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (random_id(16), user_id, chat_id, message_id, model, prompt_tokens, cached_tokens, completion_tokens, cost_micros, charged, now_iso()),
    )
    return {"chargedMilli": charged, "costMicros": cost_micros}


def refund_reservation(user_id: str, reserved_milli: int) -> None:
    if reserved_milli > 0:
        execute("UPDATE users SET credits_milli = credits_milli + ? WHERE id = ?", (reserved_milli, user_id))
