"""Token pricing in USD. COGS is stored in USD micros."""

from __future__ import annotations

import math

from .settings import get_setting


def price_settings() -> dict:
    def num(key: str, fallback: float) -> float:
        try:
            return float(get_setting(key)) or fallback
        except ValueError:
            return fallback

    return {
        "markup": num("markup", 10),
        "credit_retail_cents": num("credit_retail_cents", 1),
        "price_flash_input_usd": num("price_flash_input_usd", 0.3),
        "price_flash_output_usd": num("price_flash_output_usd", 1.2),
        "price_flash_cached_usd": num("price_flash_cached_usd", 0.006),
        "price_pro_input_usd": num("price_pro_input_usd", 1.32),
        "price_pro_output_usd": num("price_pro_output_usd", 3.96),
        "price_pro_cached_usd": num("price_pro_cached_usd", 0.044),
    }


def calc_cost_and_credits(settings: dict, model: str, tokens: dict) -> tuple[int, int]:
    inp = settings["price_pro_input_usd"] if model == "pro" else settings["price_flash_input_usd"]
    out = settings["price_pro_output_usd"] if model == "pro" else settings["price_flash_output_usd"]
    cached = settings["price_pro_cached_usd"] if model == "pro" else settings["price_flash_cached_usd"]
    uncached = max(0, tokens["input"] - tokens["cached"])
    usd = (uncached * inp + tokens["cached"] * cached + tokens["output"] * out) / 1_000_000
    cost = round(usd * 1_000_000)
    markup = max(1, settings["markup"])
    retail_micros = max(1, settings["credit_retail_cents"]) * 10_000
    credits = max(1, math.ceil((cost * markup * 1000) / retail_micros))
    return cost, credits


def token_rates(settings: dict, model: str) -> dict:
    inp = settings["price_pro_input_usd"] if model == "pro" else settings["price_flash_input_usd"]
    out = settings["price_pro_output_usd"] if model == "pro" else settings["price_flash_output_usd"]
    markup = max(1, settings["markup"])
    retail_micros = max(1, settings["credit_retail_cents"]) * 10_000
    return {
        "input": (inp / 1_000_000) * 1_000_000 * markup * 1000 / retail_micros,
        "output": (out / 1_000_000) * 1_000_000 * markup * 1000 / retail_micros,
    }
