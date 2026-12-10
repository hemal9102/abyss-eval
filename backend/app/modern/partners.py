"""Partner profiles, attribution telemetry, flags and signed postbacks."""

from __future__ import annotations

import hashlib
import hmac
import json
import threading
import urllib.error
import urllib.request

from .db import execute, init_db, now_iso, one, query, random_id, scalar
from .settings import get_bool, get_number, get_setting


def ensure_partner(user_id: str) -> None:
    exists = one("SELECT 1 FROM partners WHERE user_id = ?", (user_id,))
    if exists:
        return
    approved = get_bool("partner_auto_approve")
    now = now_iso()
    execute(
        "INSERT INTO partners (user_id, status, approved_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id) DO NOTHING",
        (user_id, "active" if approved else "new", now if approved else None, now, now),
    )


def get_partner(user_id: str):
    row = one("SELECT * FROM partners WHERE user_id = ?", (user_id,))
    if row:
        return row
    ensure_partner(user_id)
    return one("SELECT * FROM partners WHERE user_id = ?", (user_id,))


def record_click(code: str, ip: str, ua: str, referrer: str, utm: dict) -> None:
    if not code or not one("SELECT 1 FROM users WHERE ref_code = ?", (code,)):
        return
    execute(
        "INSERT INTO referral_clicks (id, code, ip, ua, referrer, utm_source, utm_medium, utm_campaign, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            "clk_" + random_id(14),
            code,
            ip[:64],
            ua[:300],
            referrer[:300],
            str(utm.get("source") or "")[:80],
            str(utm.get("medium") or "")[:80],
            str(utm.get("campaign") or "")[:80],
            now_iso(),
        ),
    )


def rates_for(partner_id: str) -> dict:
    partner = one("SELECT * FROM partners WHERE user_id = ?", (partner_id,))
    first = partner["first_rate"] if partner and partner["first_rate"] is not None else get_number("ref_first_payment_rate")
    recurring = partner["recurring_rate"] if partner and partner["recurring_rate"] is not None else get_number("ref_l1_rate")
    months = partner["recurring_months"] if partner and partner["recurring_months"] is not None else get_number("ref_l1_months")
    l2 = partner["l2_rate"] if partner and partner["l2_rate"] is not None else get_number("ref_l2_rate")
    l2_months = partner["l2_months"] if partner and partner["l2_months"] is not None else get_number("ref_l2_months")
    return {
        "first": int(min(100, max(0, first))),
        "recurring": int(min(100, max(0, recurring))),
        "recurring_months": int(max(0, months)),
        "l2": int(min(100, max(0, l2))),
        "l2_months": int(max(0, l2_months)),
    }


def flag(partner_id: str, kind: str, severity: str = "warn", meta: dict | None = None) -> None:
    execute(
        "INSERT INTO partner_flags (id, user_id, kind, severity, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        ("flg_" + random_id(12), partner_id, kind[:40], severity, json.dumps(meta or {}, ensure_ascii=False), now_iso()),
    )


def flags(partner_id: str):
    return query("SELECT * FROM partner_flags WHERE user_id = ? AND resolved = 0 ORDER BY created_at DESC", (partner_id,))


def resolve_flags(partner_id: str) -> None:
    execute("UPDATE partner_flags SET resolved = 1 WHERE user_id = ?", (partner_id,))


def stats(partner_id: str) -> dict:
    clicks = scalar("SELECT COUNT(*) FROM referral_clicks c JOIN users u ON u.ref_code = c.code WHERE u.id = ?", (partner_id,))
    invited = scalar("SELECT COUNT(*) FROM users WHERE referred_by = ?", (partner_id,))
    paying = scalar("SELECT COUNT(*) FROM users WHERE referred_by = ? AND first_paid_at IS NOT NULL", (partner_id,))
    return {"clicks": int(clicks), "invited": int(invited), "paying": int(paying), "conversion": (paying / invited * 100) if invited else 0}


def set_status(partner_id: str, status: str) -> None:
    allowed = {"new", "active", "paused", "rejected"}
    if status not in allowed:
        return
    ensure_partner(partner_id)
    now = now_iso()
    execute(
        "UPDATE partners SET status = ?, approved_at = COALESCE(approved_at, ?), updated_at = ? WHERE user_id = ?",
        (status, now if status == "active" else None, now, partner_id),
    )


def _sign(secret: str, body: bytes) -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def deliver_postback(partner_id: str, event: str, payload: dict) -> None:
    try:
        init_db()
        partner = one("SELECT postback_url, postback_secret FROM partners WHERE user_id = ?", (partner_id,))
    except Exception:  # noqa: BLE001 - schema may be mid-reset in tests
        return
    if not partner or not partner["postback_url"]:
        return
    url = partner["postback_url"]
    secret = partner["postback_secret"] or ""
    body = json.dumps({"event": event, "sentAt": now_iso(), "data": payload}, ensure_ascii=False).encode()
    request = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json", "X-ABYSS-Signature": _sign(secret, body) if secret else ""},
        method="POST",
    )
    delivery_id = "pst_" + random_id(14)
    try:
        with urllib.request.urlopen(request, timeout=8) as response:
            code = response.status
        ok = 200 <= code < 300
        error = None
    except urllib.error.HTTPError as exc:
        code = exc.code
        ok = False
        error = exc.read().decode(errors="replace")[:300]
    except Exception as exc:  # noqa: BLE001
        code = None
        ok = False
        error = str(exc)[:300]
    execute(
        "INSERT INTO postback_deliveries (id, user_id, event, url, status_code, ok, error, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (delivery_id, partner_id, event, url, code, int(ok), error, body.decode(errors="replace")[:2000], now_iso()),
    )
    if not ok:
        flag(partner_id, "postback_failed", "info", {"event": event, "code": code})


def postback_async(partner_id: str, event: str, payload: dict) -> None:
    threading.Thread(target=deliver_postback, args=(partner_id, event, payload), daemon=True).start()


def payouts_paused() -> bool:
    return get_bool("payouts_paused")


def payout_block_reason(user) -> str | None:
    if payouts_paused():
        return "Payouts are temporarily paused. We will resume shortly."
    partner = get_partner(user["id"])
    if partner["status"] != "active":
        return "Your partner account is under review. Payouts unlock after approval."
    today = now_iso()[:10]
    count = scalar("SELECT COUNT(*) FROM payouts WHERE user_id = ? AND created_at >= ?", (user["id"], today))
    if count >= get_number("fraud_max_payouts_day"):
        return "Daily payout request limit reached."
    return None
