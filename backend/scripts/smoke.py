"""Fast billing checks against a real database. Usage: python backend/scripts/smoke.py"""

from __future__ import annotations

import os
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
ROOT = Path(__file__).resolve().parents[2]
for line in (ROOT / ".env").read_text(encoding="utf-8", errors="replace").splitlines():
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())
os.environ["DATABASE_URL"] = os.environ.get("SMOKE_DATABASE_URL") or "postgresql://postgres:change_me@127.0.0.1:5432/abyss_smoke"

sys.path.insert(0, str(ROOT / "backend"))
from app.modern import db as mdb  # noqa: E402
from app.modern.billing import create_invoice, mark_invoice_paid, redeem_code  # noqa: E402
from app.modern.crypto import hash_password  # noqa: E402
from app.modern.offers import get_offer  # noqa: E402
from app.modern.pricing import calc_cost_and_credits, token_rates  # noqa: E402
from app.modern.referral import attribute_referral  # noqa: E402
from app.modern.schema import SCHEMA  # noqa: E402


def assert_ok(condition, label):
    if not condition:
        raise SystemExit("FAIL: " + label)
    print("ok  " + label)


def run() -> None:
    mdb.reset()
    with mdb.db().cursor() as cur:
        cur.execute("DROP SCHEMA IF EXISTS public CASCADE")
        cur.execute("CREATE SCHEMA public")
        cur.execute(SCHEMA)
    mdb.db().commit()
    mdb.init_db()
    mdb.INIT_DONE = True

    admin = mdb.one("SELECT * FROM users WHERE role='admin'")
    assert_ok(admin, "admin created")
    assert_ok(mdb.scalar("SELECT COUNT(*) FROM presets") >= 6, "presets created")
    assert_ok(mdb.one("SELECT 1 FROM redeem_codes WHERE code='DARKSTART'"), "launch code exists")
    assert_ok(mdb.one("SELECT 1 FROM settings WHERE key='ref_first_payment_rate' AND value='5'"), "5% referral rate")
    assert_ok(mdb.one("SELECT 1 FROM settings WHERE key='pricing_model' AND value='usd_v1'"), "USD pricing model")

    now = mdb.now_iso()
    mdb.execute("INSERT INTO users (id, email, password_hash, name, ref_code, credits_milli, created_at) VALUES ('u1','ref@test',?,'Referrer','REF1',0,?)", (hash_password("12345678"), now))
    mdb.execute("INSERT INTO users (id, email, password_hash, name, ref_code, credits_milli, created_at) VALUES ('u2','buyer@test',?,'Buyer','BUY1',0,?)", (hash_password("12345678"), now))
    assert_ok(attribute_referral("u2", "REF1", "127.0.0.1"), "referral attributed")
    buyer = mdb.one("SELECT * FROM users WHERE id='u2'")
    offer = get_offer("shadow")
    assert_ok(offer and offer["priceCents"] == 900, "offer at $9")
    invoice = create_invoice(buyer, "shadow", "crypto")
    assert_ok(invoice and "error" not in invoice, "invoice created")
    assert_ok(invoice["amount_kop"] == 900, "invoice is 900 USD cents")
    mark_invoice_paid(invoice["id"], "u1")
    earn = mdb.one("SELECT * FROM referral_earnings WHERE invoice_id=? AND level=1", (invoice["id"],))
    assert_ok(earn and earn["amount_kop"] == invoice["amount_kop"] * 5 // 100, "5% referral commission")
    fresh = mdb.one("SELECT * FROM users WHERE id='u2'")
    assert_ok(fresh["plan"] == "shadow" and fresh["credits_milli"] > 0, "plan and credits granted")
    assert_ok(mdb.one("SELECT 1 FROM users WHERE id='u2' AND ref_bonus_granted=1"), "referrer bonus recorded")
    code = redeem_code(fresh, "DARKSTART")
    assert_ok(code["ok"], "promo code redeemed")
    assert_ok(not redeem_code(fresh, "DARKSTART")["ok"], "repeat promo rejected")

    settings = {"markup": 10, "credit_retail_cents": 1, "price_flash_input_usd": 0.3, "price_flash_output_usd": 1.2, "price_flash_cached_usd": 0.006, "price_pro_input_usd": 1.32, "price_pro_output_usd": 3.96, "price_pro_cached_usd": 0.044}
    cost, credits = calc_cost_and_credits(settings, "flash", {"input": 2000, "cached": 0, "output": 2000})
    retail_micros = credits * 10_000 / 1000
    assert_ok(retail_micros >= cost * 9.5, "markup >= 10x at peak price")
    assert_ok(token_rates(settings, "flash")["output"] > token_rates(settings, "flash")["input"], "output costs more than input")
    print(f"SMOKE PASS. 2k/2k answer: COGS ${cost / 1_000_000:.5f}; charge {credits / 1000:.3f} credits.")


if __name__ == "__main__":
    run()
