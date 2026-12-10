"""Plan catalogue (ported from shared/plans.ts).

`tokens` — hard monthly limit (input + output). `priceCents` is USD cents.
"""

from __future__ import annotations

PLANS = {
    "free": dict(id="free", plan="free", name="Spark", tagline="Try it without a card", priceCents=0, credits=30, tokens=1_000_000, days=0, model="flash", maxOutput=2048, seats=1, kind="free", perks=["150 credits on signup", "40,000 tokens per day", "7-day history", "No card, no VPN"]),
    "shadow": dict(id="shadow", plan="shadow", name="Shadow", tagline="For work and copy", priceCents=900, credits=2000, tokens=2_000_000, days=30, model="flash", maxOutput=4096, seats=1, kind="plan", perks=["2M tokens per month", "Every preset", "Unlimited history", "Priority queue"]),
    "abyss": dict(id="abyss", plan="abyss", name="Abyss", tagline="For professionals", priceCents=1900, credits=16500, tokens=5_000_000, days=30, model="pro", maxOutput=8192, seats=1, popular=True, kind="plan", perks=["5M tokens per month", "ABYSS-1 Pro", "Long answers up to 8,192 tokens", "Public share links", "API key included"]),
    "team": dict(id="team", plan="team", name="Syndicate", tagline="Five seats, one brain", priceCents=7900, credits=49500, tokens=15_000_000, days=30, model="pro", maxOutput=8192, seats=5, best=True, kind="plan", perks=["15M tokens per team", "5 members", "Shared preset library", "ABYSS-1 Pro for everyone", "Invoice and seat management"]),
    "enterprise": dict(id="enterprise", plan="enterprise", name="Legion", tagline="White-label and API", priceCents=49000, credits=165000, tokens=50_000_000, days=30, model="pro", maxOutput=16384, seats=25, kind="plan", perks=["50M tokens", "White-label and custom domain", "API access", "99.5% SLA and account manager", "Contract and invoices"]),
}

YEARLY = {
    "shadow_year": {**PLANS["shadow"], "id": "shadow_year", "name": "Shadow · annual", "tagline": "Two months free", "priceCents": 9000, "credits": 24000, "tokens": 2_000_000, "days": 365, "perks": ["2M tokens every month", "Price of 10 months", "Everything in Shadow", "Credits never expire while subscribed"]},
    "abyss_year": {**PLANS["abyss"], "id": "abyss_year", "name": "Abyss · annual", "tagline": "Two months free", "priceCents": 19000, "credits": 198000, "tokens": 5_000_000, "days": 365, "perks": ["5M tokens every month", "Price of 10 months", "Everything in Abyss", "Credits never expire while subscribed"]},
    "team_year": {**PLANS["team"], "id": "team_year", "name": "Syndicate · annual", "tagline": "Two months free", "priceCents": 79000, "credits": 594000, "tokens": 15_000_000, "days": 365, "perks": ["15M tokens every month", "Price of 10 months", "Everything in Syndicate", "Priority support"]},
}

TOPUP = dict(id="topup", plan="free", name="Top-up · 200 credits", tagline="Add to any plan", priceCents=300, credits=200, tokens=200_000, days=0, model="flash", maxOutput=4096, seats=1, kind="topup", perks=["200 credits", "Never expire", "Stack as many as you want"])

PRICE_KEYS = {
    "shadow": "plan_shadow_price_kop",
    "abyss": "plan_abyss_price_kop",
    "team": "plan_team_price_kop",
    "enterprise": "plan_enterprise_price_kop",
    "shadow_year": "plan_shadow_year_price_kop",
    "abyss_year": "plan_abyss_year_price_kop",
    "team_year": "plan_team_year_price_kop",
    "topup": "topup_price_kop",
}
CREDIT_KEYS = {
    "shadow": "plan_shadow_credits",
    "abyss": "plan_abyss_credits",
    "team": "plan_team_credits",
    "enterprise": "plan_enterprise_credits",
    "shadow_year": "plan_shadow_year_credits",
    "abyss_year": "plan_abyss_year_credits",
    "team_year": "plan_team_year_credits",
    "topup": "topup_credits",
}
TOKEN_KEYS = {
    "shadow": "plan_shadow_tokens",
    "abyss": "plan_abyss_tokens",
    "team": "plan_team_tokens",
    "enterprise": "plan_enterprise_tokens",
    "shadow_year": "plan_shadow_year_tokens",
    "abyss_year": "plan_abyss_year_tokens",
    "team_year": "plan_team_year_tokens",
}


def base_offer(offer_id: str) -> dict | None:
    if offer_id in PLANS:
        return PLANS[offer_id]
    if offer_id in YEARLY:
        return YEARLY[offer_id]
    if offer_id == "topup":
        return TOPUP
    return None


def plan_model_allowed(plan: str) -> bool:
    return plan in ("abyss", "team", "enterprise")


def plan_max_output(plan: str) -> int:
    return PLANS.get(plan, PLANS["free"])["maxOutput"]


def plan_token_limit(plan: str) -> int:
    return PLANS.get(plan, PLANS["free"])["tokens"]


def plan_credits_default(plan: str) -> int:
    return PLANS.get(plan, PLANS["free"])["credits"]
