from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

from app.modern import billing, usage
from app.modern.db import execute, one
from conftest import register


def test_mark_invoice_paid_is_idempotent_under_race(client):
    register(client)
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    invoice = billing.create_invoice(user, "shadow", "crypto")
    with ThreadPoolExecutor(max_workers=2) as pool:
        first, second = list(pool.map(lambda _: billing.mark_invoice_paid(invoice["id"], None), range(2)))
    assert bool(first) ^ bool(second)
    fresh = one("SELECT * FROM users WHERE id=?", (user["id"],))
    assert fresh["credits_milli"] == 150000 + 2000000
    assert one("SELECT COUNT(*) AS n FROM referral_earnings")["n"] == 0
    assert one("SELECT COUNT(*) AS n FROM invoices WHERE status='paid'")["n"] == 1


def test_reservation_cannot_overdraw(client):
    register(client)
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    execute("UPDATE users SET credits_milli=1000 WHERE id=?", (user["id"],))
    fresh = one("SELECT * FROM users WHERE id=?", (user["id"],))

    def reserve(_):
        return usage.reserve_credits(fresh, "flash", 200, 500)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(reserve, range(2)))
    assert sum(1 for result in results if "reservedMilli" in result) == 1
    balance = one("SELECT credits_milli FROM users WHERE id=?", (user["id"],))["credits_milli"]
    assert balance >= 0


def test_request_payout_only_once(client):
    register(client)
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    execute(
        "INSERT INTO referral_earnings (id,user_id,source_user_id,invoice_id,level,rate,amount_kop,status,available_at,created_at) VALUES ('e1',?,'x','i1',1,100,5000,'approved',?,?)",
        (user["id"], "2026-01-01", "2026-01-01"),
    )
    execute("INSERT INTO partners (user_id,status,approved_at,created_at,updated_at) VALUES (?, 'active', ?, ?, ?)", (user["id"], "2026-01-01", "2026-01-01", "2026-01-01"))
    fresh = one("SELECT * FROM users WHERE id=?", (user["id"],))
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: billing.request_payout(fresh, "usdt", "TAddress123456789012345678901234"), range(2)))
    assert sum(1 for result in results if result["ok"]) == 1
    assert one("SELECT COUNT(*) AS n FROM payouts WHERE user_id=? AND status='requested'", (user["id"],))["n"] == 1


def test_redeem_code_once_under_race(client):
    register(client)
    execute("INSERT INTO redeem_codes (code,offer_id,max_uses,uses,days,credits,created_at) VALUES ('RACE','shadow',5,0,7,10,?)", ("2026-01-01",))
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: billing.redeem_code(user, "RACE"), range(2)))
    assert sum(1 for result in results if result["ok"]) == 1
    assert one("SELECT uses FROM redeem_codes WHERE code='RACE'")["uses"] == 1
    assert one("SELECT COUNT(*) AS n FROM code_redemptions WHERE code='RACE'")["n"] == 1
