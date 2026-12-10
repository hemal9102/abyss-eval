"""Invoices, promo codes, payouts and refunds (v2 schema)."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from .audit import audit
from .db import execute, now_iso, one, random_id, translate, tx
from . import notify, partners
from .money import CURRENCIES, currency_amount, money, rub_from_usd, usd
from .offers import get_offer
from .referral import accrue_commissions_tx, grant_referral_bonus
from .settings import get_number, get_setting

PROVIDERS = {"crypto", "stripe", "sbp", "manual", "code", "stars"}
PLAN_RANK = {"free": 0, "shadow": 1, "abyss": 2, "team": 3, "enterprise": 4}


def create_invoice(user, offer_id: str, provider: str = "crypto", currency: str = "", network: str = ""):
    offer = get_offer(offer_id)
    if not offer or offer.get("kind") == "free":
        return {"error": "Plan not found"}
    if provider not in PROVIDERS:
        provider = "crypto"
    currency = currency if currency in CURRENCIES else (user["currency"] if user["currency"] in CURRENCIES else "rub")
    stale = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat().replace("+00:00", "Z")
    execute("UPDATE invoices SET status='expired' WHERE user_id = ? AND status='pending' AND created_at < ?", (user["id"], stale))
    max_open = int(get_number("fraud_max_open_invoices") or 8)
    max_day = int(get_number("fraud_max_daily_invoices") or 20)
    pending = one("SELECT COUNT(*) FROM invoices WHERE user_id = ? AND status IN ('pending','underpaid')", (user["id"],))[0]
    if pending >= max_open:
        return {"error": "Too many unpaid invoices. Close or cancel the old ones."}
    today = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat().replace("+00:00", "Z")
    daily = one("SELECT COUNT(*) FROM invoices WHERE user_id = ? AND created_at >= ?", (user["id"], today))[0]
    if daily >= max_day:
        return {"error": "Daily invoice limit reached. Try again tomorrow."}
    amount_minor = currency_amount(offer["priceCents"], currency, get_number("fx_rub") or 80, get_number("fx_eur_rub") or 100)
    invoice_id = "INV-" + random_id(10).upper()
    execute(
        "INSERT INTO invoices (id, user_id, offer_id, plan, days, credits, amount_kop, currency, amount_minor, provider, status, comment, meta, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)",
        (
            invoice_id,
            user["id"],
            offer["id"],
            offer["plan"],
            offer["days"],
            offer["credits"],
            offer["priceCents"],
            currency,
            amount_minor,
            provider,
            invoice_id,
            json.dumps({"offerName": offer["name"], "network": network[:20]}),
            now_iso(),
        ),
    )
    audit("invoice.created", user["id"], "invoice", invoice_id, {"amount": offer["priceCents"], "currency": currency, "offerId": offer["id"], "provider": provider})
    return one("SELECT * FROM invoices WHERE id = ?", (invoice_id,))


def payment_instructions(invoice) -> str:
    note = get_setting("payment_note")
    amount = money(invoice["amount_minor"] or invoice["amount_kop"], invoice["currency"])
    if invoice["provider"] in ("stripe", "card"):
        return f"Pay {amount} by card in the checkout window. Invoice: {invoice['id']}.\n\n{note}"
    if invoice["provider"] == "manual" and get_setting("card_note"):
        return f"{get_setting('card_note')}\n\nAmount: {amount}. Invoice: {invoice['id']}."
    if invoice["provider"] == "crypto" and get_setting("usdt_trc20"):
        return f"Send {amount} in USDT (TRC-20) to:\n{get_setting('usdt_trc20')}\n\nPut the invoice ID in the memo field: {invoice['id']}\n\n{note}"
    return f"Send {amount} via SBP to {get_setting('sbp_phone')} ({get_setting('sbp_bank')}).\n\nPut the invoice ID in the transfer comment: {invoice['id']}\n\n{note}"


def mark_invoice_paid(invoice_id: str, actor_id: str | None, opts: dict | None = None):
    opts = opts or {}
    settings = {key: get_number(key) for key in ("ref_first_payment_rate", "ref_l1_rate", "ref_l1_months", "ref_l2_rate", "ref_l2_months", "ref_hold_days")}

    def work(conn):
        invoice = one("SELECT * FROM invoices WHERE id = ? FOR UPDATE", (invoice_id,))
        if not invoice or invoice["status"] not in ("pending", "underpaid"):
            return None
        buyer = one("SELECT * FROM users WHERE id = ?", (invoice["user_id"],))
        if not buyer:
            return None
        now = now_iso()
        days = opts.get("days", invoice["days"])
        credits = opts.get("credits", invoice["credits"])
        if invoice["plan"] == "free" and invoice["credits"] > 0:
            conn.execute("UPDATE users SET credits_milli = credits_milli + ? WHERE id = ?", (round(credits * 1000), buyer["id"]))
        else:
            base = buyer["plan_until"] if buyer["plan_until"] and buyer["plan_until"] > now else now
            from datetime import datetime, timedelta, timezone

            until = (datetime.fromisoformat(base.replace("Z", "+00:00")) + timedelta(days=days)).isoformat().replace("+00:00", "Z")
            keep_plan = buyer["plan"] if PLAN_RANK.get(buyer["plan"], 0) > PLAN_RANK.get(invoice["plan"], 0) else invoice["plan"]
            conn.execute("UPDATE users SET plan = ?, plan_until = ?, credits_milli = credits_milli + ? WHERE id = ?", (keep_plan, until, round(credits * 1000), buyer["id"]))
        is_first = invoice["amount_kop"] > 0 and invoice["plan"] != "free" and not buyer["first_paid_at"]
        if is_first:
            conn.execute("UPDATE users SET first_paid_at = ? WHERE id = ?", (now, buyer["id"]))
            buyer = one("SELECT * FROM users WHERE id = ?", (buyer["id"],))
        if invoice["amount_kop"] > 0:
            accrue_commissions_tx(conn, invoice, buyer, is_first)
        conn.execute(
            "UPDATE invoices SET status='paid', paid_at=?, external_id=COALESCE(?, external_id), provider=COALESCE(?, provider) WHERE id=?",
            (now, opts.get("externalId"), opts.get("provider"), invoice_id),
        )
        return one("SELECT * FROM invoices WHERE id = ?", (invoice_id,))

    updated = tx(work)
    if updated:
        buyer = one("SELECT * FROM users WHERE id = ?", (updated["user_id"],))
        grant_referral_bonus(buyer)
        audit("invoice.paid", actor_id, "invoice", invoice_id, {"amount": updated["amount_kop"], "currency": updated["currency"]})
        notify.receipt(updated, buyer)
        from . import payments

        payments.event(updated["id"], updated["provider"], "payment.paid", "paid", updated["external_id"], updated["amount_minor"], updated["currency"])
        if buyer and buyer["referred_by"]:
            partners.postback_async(
                buyer["referred_by"],
                "payment.succeeded",
                {"invoiceId": updated["id"], "buyerId": buyer["id"], "amount": updated["amount_kop"]},
            )
    return updated


def cancel_invoice(invoice_id: str, actor_id: str | None) -> bool:
    changed = execute(
        "UPDATE invoices SET status='rejected', meta = COALESCE(meta, '') || ? WHERE id = ? AND status IN ('pending','underpaid')",
        ("\ncancelled", invoice_id),
    )
    if changed:
        audit("invoice.cancelled", actor_id, "invoice", invoice_id)
    return bool(changed)


def refund_invoice(invoice_id: str, actor_id: str | None, note: str) -> bool:
    def work(conn):
        invoice = one("SELECT * FROM invoices WHERE id = ? FOR UPDATE", (invoice_id,))
        if not invoice or invoice["status"] != "paid":
            return False
        conn.execute("UPDATE invoices SET status='refunded', meta = COALESCE(meta, '') || ? WHERE id = ?", (f"\nrefund:{note}", invoice_id))
        conn.execute("UPDATE users SET credits_milli = GREATEST(0, credits_milli - ?) WHERE id = ?", (round(invoice["credits"] * 1000), invoice["user_id"]))
        buyer = one("SELECT * FROM users WHERE id = ?", (invoice["user_id"],))
        if buyer and buyer["plan"] == invoice["plan"] and buyer["plan_until"]:
            from datetime import datetime, timedelta, timezone

            remaining = datetime.fromisoformat(buyer["plan_until"].replace("Z", "+00:00")) - timedelta(days=invoice["days"])
            if remaining <= datetime.now(timezone.utc):
                conn.execute("UPDATE users SET plan='free', plan_until=NULL WHERE id=?", (buyer["id"],))
            else:
                conn.execute("UPDATE users SET plan_until=? WHERE id=?", (remaining.isoformat().replace("+00:00", "Z"), buyer["id"]))
        still_paid = conn.execute(
            translate("SELECT 1 FROM invoices WHERE user_id=? AND status='paid' AND plan != 'free' LIMIT 1"), (invoice["user_id"],)
        ).fetchone()
        if not still_paid:
            conn.execute("UPDATE users SET first_paid_at=NULL, ref_bonus_granted=0 WHERE id=?", (invoice["user_id"],))
        conn.execute("UPDATE referral_earnings SET status='clawback' WHERE invoice_id = ? AND status IN ('pending','approved')", (invoice_id,))
        return True

    done = tx(work)
    if done:
        audit("invoice.refunded", actor_id, "invoice", invoice_id, {"note": note})
    return done


def redeem_code(user, raw: str):
    code = raw.strip().upper()
    if not code:
        return {"ok": False, "error": "Enter a code"}

    def work(conn):
        row = one("SELECT * FROM redeem_codes WHERE code = ? FOR UPDATE", (code,))
        if not row:
            return {"ok": False, "error": "Code not found"}
        if row["expires_at"] and row["expires_at"] < now_iso():
            return {"ok": False, "error": "Code expired"}
        if row["uses"] >= row["max_uses"]:
            return {"ok": False, "error": "Code already used"}
        if one("SELECT 1 FROM code_redemptions WHERE code = ? AND user_id = ?", (code, user["id"])):
            return {"ok": False, "error": "You already redeemed this code"}
        offer = get_offer(row["offer_id"])
        if not offer:
            return {"ok": False, "error": "Broken code"}
        days = row["days"] if row["days"] is not None else offer["days"]
        credits = row["credits"] if row["credits"] is not None else offer["credits"]
        invoice_id = "INV-" + random_id(10).upper()
        conn.execute(
            translate("INSERT INTO invoices (id, user_id, offer_id, plan, days, credits, amount_kop, provider, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, 'code', 'pending', ?)"),
            (invoice_id, user["id"], offer["id"], offer["plan"], days, credits, now_iso()),
        )
        conn.execute(
            translate("INSERT INTO code_redemptions (code, user_id, invoice_id, created_at) VALUES (?, ?, ?, ?)"),
            (code, user["id"], invoice_id, now_iso()),
        )
        conn.execute(translate("UPDATE redeem_codes SET uses = uses + 1 WHERE code = ?"), (code,))
        return {"ok": True, "invoiceId": invoice_id, "plan": offer["plan"], "credits": credits, "days": days}

    result = tx(work)
    if not result["ok"]:
        return result
    if not mark_invoice_paid(result["invoiceId"], user["id"], {"days": result["days"], "credits": result["credits"], "provider": "code"}):
        return {"ok": False, "error": "Could not redeem the code"}
    audit("code.redeemed", user["id"], "code", code, {"invoiceId": result["invoiceId"]})
    return {"ok": True, "plan": result["plan"], "credits": result["credits"], "days": result["days"]}


def request_payout(user, method: str, destination: str):
    minimum = get_number("ref_min_payout_usd") * 100
    if method not in ("usdt", "btc", "sbp", "card"):
        return {"ok": False, "error": "Unsupported payout method"}
    destination = destination.strip()
    if len(destination) < 4:
        return {"ok": False, "error": "Enter a payout destination"}
    if method == "btc" and not (destination.startswith(("bc1", "1", "3")) and len(destination) >= 26):
        return {"ok": False, "error": "Enter a valid BTC address"}
    if method == "usdt" and not (destination.startswith("T") and len(destination) >= 30):
        return {"ok": False, "error": "Enter a valid USDT TRC-20 address"}
    blocked = partners.payout_block_reason(user)
    if blocked:
        return {"ok": False, "error": blocked}

    def work(conn):
        one("SELECT id FROM users WHERE id = ? FOR UPDATE", (user["id"],))
        approved = conn.execute(
            translate("SELECT COALESCE(SUM(amount_kop),0) AS s FROM referral_earnings WHERE user_id = ? AND status IN ('approved','paid')"),
            (user["id"],),
        ).fetchone()[0]
        used = conn.execute(
            translate("SELECT COALESCE(SUM(amount_kop),0) AS s FROM payouts WHERE user_id = ? AND status IN ('requested','paid')"),
            (user["id"],),
        ).fetchone()[0]
        available = approved - used
        if available < minimum:
            return {"ok": False, "error": f"Minimum payout is {usd(int(minimum))}. Available: {usd(max(0, available))}."}
        if conn.execute(translate("SELECT 1 FROM payouts WHERE user_id = ? AND status = 'requested'"), (user["id"],)).fetchone():
            return {"ok": False, "error": "A payout request is already being processed"}
        payout_id = "PAY-" + random_id(8).upper()
        conn.execute(
            translate("INSERT INTO payouts (id, user_id, amount_kop, method, destination, status, created_at) VALUES (?, ?, ?, ?, ?, 'requested', ?)"),
            (payout_id, user["id"], available, method, destination[:200], now_iso()),
        )
        return {"ok": True, "payoutId": payout_id, "amount": available}

    try:
        result = tx(work)
    except Exception as error:  # unique partial index fallback
        if "duplicate" in str(error).lower() or "unique" in str(error).lower():
            return {"ok": False, "error": "A payout request is already being processed"}
        raise
    if result.get("ok"):
        audit("payout.requested", user["id"], "payout", result["payoutId"], {"amount": result["amount"], "method": method})
        lang = user["lang"] or "en"
        notify.queue(user["id"], "email", lang, "Payout requested" if lang == "en" else "Заявка на вывод", f"Payout of {usd(result['amount'])} requested via {method}. We review within 10 business days.")
        admin = one("SELECT id FROM users WHERE role='admin' ORDER BY created_at LIMIT 1")
        if admin:
            notify.queue(admin["id"], "email", "en", "New payout request", f"{user['email']} requested {usd(result['amount'])} via {method}.")
    return {"ok": result["ok"], "error": result.get("error")}
