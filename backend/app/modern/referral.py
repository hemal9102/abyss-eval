"""Two-level referral programme (ported from shared/referral.ts)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from .audit import audit
from . import partners
from .db import execute, now_iso, one, random_id, tx
from .settings import get_number


def attribute_referral(user_id: str, code_raw: str, ip: str) -> bool:
    code = code_raw.strip().upper()
    if not code:
        return False
    referrer = one("SELECT * FROM users WHERE ref_code = ? AND status = 'active' LIMIT 1", (code,))
    if not referrer or referrer["id"] == user_id:
        return False
    invited = one("SELECT * FROM users WHERE id = ?", (user_id,))
    if not invited or invited["referred_by"]:
        return False
    partners.ensure_partner(referrer["id"])
    execute("UPDATE users SET referred_by = ?, ref_source = 'link' WHERE id = ?", (referrer["id"], user_id))
    bonus = get_number("ref_friend_bonus_credits")
    if bonus > 0:
        execute("UPDATE users SET credits_milli = credits_milli + ? WHERE id = ?", (round(bonus * 1000), user_id))
    same_ip = bool(ip and referrer["signup_ip"] and referrer["signup_ip"] == ip)
    if same_ip:
        partners.flag(referrer["id"], "same_ip_signup", "warn", {"buyerId": user_id})
    audit("referral.attributed", user_id, "user", referrer["id"], {"code": code, "sameIp": same_ip}, ip)
    partners.postback_async(referrer["id"], "referral.registered", {"userId": user_id, "code": code, "sameIp": same_ip})
    return True


def _months_between(later: datetime, earlier: datetime) -> float:
    return (later - earlier).total_seconds() / (30 * 86400)


def accrue_commissions_tx(conn, invoice, buyer, is_first: bool = False) -> None:
    if not buyer["referred_by"]:
        return
    now = datetime.now(timezone.utc)
    first_paid = datetime.fromisoformat(buyer["first_paid_at"].replace("Z", "+00:00")) if buyer["first_paid_at"] else now
    level1 = one("SELECT * FROM users WHERE id = ?", (buyer["referred_by"],))
    if not level1 or level1["status"] != "active":
        return
    hold = get_number("ref_hold_days")
    available_at = (now + timedelta(days=hold)).isoformat().replace("+00:00", "Z")
    rates = partners.rates_for(level1["id"])
    first_rate = rates["first"]
    l1 = rates["recurring"]
    l2 = rates["l2"]
    rate = 0
    if is_first and first_rate > 0:
        rate = first_rate
    elif not is_first and _months_between(now, first_paid) <= rates["recurring_months"] and l1 > 0:
        rate = l1
    if rate > 0:
        amount = int(invoice["amount_kop"] * rate // 100)
        if amount > 0:
            conn.execute(
                "INSERT INTO referral_earnings (id, user_id, source_user_id, invoice_id, level, rate, amount_kop, status, available_at, created_at) VALUES (?, ?, ?, ?, 1, ?, ?, 'pending', ?, ?) ON CONFLICT (invoice_id, user_id, level) DO NOTHING",
                (random_id(14), level1["id"], buyer["id"], invoice["id"], int(rate), amount, available_at, now_iso()),
            )
    if level1["referred_by"] and l2 > 0:
        level2 = one("SELECT * FROM users WHERE id = ?", (level1["referred_by"],))
        if level2 and level2["status"] == "active":
            first_l1 = datetime.fromisoformat(level1["first_paid_at"].replace("Z", "+00:00")) if level1["first_paid_at"] else first_paid
            if _months_between(now, first_l1) <= rates["l2_months"]:
                amount = int(invoice["amount_kop"] * l2 // 100)
                if amount > 0:
                    conn.execute(
                        "INSERT INTO referral_earnings (id, user_id, source_user_id, invoice_id, level, rate, amount_kop, status, available_at, created_at) VALUES (?, ?, ?, ?, 2, ?, ?, 'pending', ?, ?) ON CONFLICT (invoice_id, user_id, level) DO NOTHING",
                        (random_id(14), level2["id"], level1["id"], invoice["id"], int(l2), amount, available_at, now_iso()),
                    )
    partners.postback_async(
        level1["id"],
        "commission.accrued",
        {"invoiceId": invoice["id"], "level": 1, "rate": rate, "amount": int(invoice["amount_kop"] * rate // 100)},
    )


def grant_referral_bonus(buyer) -> None:
    if not buyer["referred_by"] or buyer["ref_bonus_granted"]:
        return
    referrer = one("SELECT * FROM users WHERE id = ?", (buyer["referred_by"],))
    if not referrer:
        return
    execute("UPDATE users SET ref_bonus_granted = 1 WHERE id = ?", (buyer["id"],))
    bonus = get_number("ref_bonus_credits")
    if bonus > 0:
        execute("UPDATE users SET credits_milli = credits_milli + ? WHERE id = ?", (round(bonus * 1000), referrer["id"]))
    audit("referral.bonus", referrer["id"], "user", buyer["id"], {"credits": bonus})


def release_earnings(user_id: str | None = None) -> None:
    now = now_iso()
    if user_id:
        execute("UPDATE referral_earnings SET status = 'approved' WHERE user_id = ? AND status = 'pending' AND available_at <= ?", (user_id, now))
    else:
        execute("UPDATE referral_earnings SET status = 'approved' WHERE status = 'pending' AND available_at <= ?", (now,))


def referral_summary(user_id: str) -> dict:
    release_earnings(user_id)
    total_invited = scalar_count("SELECT COUNT(*) FROM users WHERE referred_by = ?", (user_id,))
    level_two = scalar_count("SELECT COUNT(*) FROM users u JOIN users p ON u.referred_by = p.id WHERE p.referred_by = ?", (user_id,))
    paying = scalar_count("SELECT COUNT(*) FROM users WHERE referred_by = ? AND first_paid_at IS NOT NULL", (user_id,))
    earned = scalar_sum("SELECT COALESCE(SUM(amount_kop),0) FROM referral_earnings WHERE user_id = ? AND status != 'clawback'", (user_id,))
    pending = scalar_sum("SELECT COALESCE(SUM(amount_kop),0) FROM referral_earnings WHERE user_id = ? AND status = 'pending'", (user_id,))
    approved = scalar_sum("SELECT COALESCE(SUM(amount_kop),0) FROM referral_earnings WHERE user_id = ? AND status IN ('approved','paid')", (user_id,))
    paid_out = scalar_sum("SELECT COALESCE(SUM(amount_kop),0) FROM payouts WHERE user_id = ? AND status IN ('requested','paid')", (user_id,))
    return {
        "totalInvited": total_invited,
        "payingInvited": paying,
        "earned": earned,
        "pending": pending,
        "available": max(0, approved - paid_out),
        "paidOut": paid_out,
        "level2": level_two,
        "hasPendingPayout": bool(one("SELECT 1 FROM payouts WHERE user_id = ? AND status = 'requested'", (user_id,))),
    }


def scalar_count(sql: str, args: tuple) -> int:
    row = one(sql, args)
    return int(row[0]) if row else 0


def scalar_sum(sql: str, args: tuple) -> int:
    row = one(sql, args)
    return int(row[0] or 0) if row else 0
