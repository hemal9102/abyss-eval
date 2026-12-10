"""Offer lookup with admin overrides."""

from __future__ import annotations

from .plans import CREDIT_KEYS, PLANS, PRICE_KEYS, TOKEN_KEYS, YEARLY, TOPUP, base_offer
from .settings import get_setting


def get_offer(offer_id: str) -> dict | None:
    base = base_offer(offer_id)
    if not base:
        return None
    price_key = PRICE_KEYS.get(offer_id)
    credit_key = CREDIT_KEYS.get(offer_id)
    token_key = TOKEN_KEYS.get(offer_id)
    price = float(get_setting(price_key)) if price_key else base["priceCents"]
    credits = float(get_setting(credit_key)) if credit_key else base["credits"]
    tokens = float(get_setting(token_key)) if token_key else base["tokens"]
    offer = dict(base)
    offer["priceCents"] = int(price) if price > 0 else base["priceCents"]
    offer["credits"] = int(credits) if credits > 0 else base["credits"]
    offer["tokens"] = int(tokens) if tokens > 0 else base["tokens"]
    return offer


def get_public_offers() -> list[dict]:
    ids = ("shadow", "abyss", "team", "shadow_year", "abyss_year", "team_year")
    return [offer for offer_id in ids if (offer := get_offer(offer_id))]
