"""Payment event journal and reconciliation helpers."""

from __future__ import annotations

from .db import execute, now_iso, query, random_id


def event(
    invoice_id: str | None,
    provider: str,
    kind: str,
    status: str | None = None,
    external_id: str | None = None,
    amount_minor: int | None = None,
    currency: str | None = None,
    raw: str = "",
    signature_ok: bool = True,
) -> None:
    execute(
        "INSERT INTO payment_events (id, invoice_id, provider, kind, status, external_id, amount_minor, currency, raw, signature_ok, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            "pev_" + random_id(14),
            invoice_id,
            provider[:20],
            kind[:40],
            (status or "")[:40] or None,
            (external_id or "")[:120] or None,
            amount_minor,
            currency,
            raw[:4000],
            int(signature_ok),
            now_iso(),
        ),
    )


def recent(limit: int = 100):
    return query(
        "SELECT e.*, i.status AS invoice_status, u.email FROM payment_events e LEFT JOIN invoices i ON i.id = e.invoice_id LEFT JOIN users u ON u.id = i.user_id ORDER BY e.created_at DESC LIMIT ?",
        (limit,),
    )


def failures(days: int = 7):
    return query(
        "SELECT * FROM payment_events WHERE (signature_ok = 0 OR status IN ('underpaid','expired','failed')) AND created_at::timestamptz >= now() - (? || ' days')::interval ORDER BY created_at DESC LIMIT 200",
        (str(days),),
    )


def reconciliation(days: int = 30):
    return query(
        """
        SELECT i.id, i.provider, i.status, i.currency, i.amount_minor, i.amount_kop,
               i.external_id, i.created_at, i.paid_at, u.email,
               (SELECT COUNT(*) FROM payment_events e WHERE e.invoice_id = i.id) AS events
        FROM invoices i LEFT JOIN users u ON u.id = i.user_id
        WHERE i.created_at::timestamptz >= now() - (? || ' days')::interval
        ORDER BY i.created_at DESC
        """,
        (str(days),),
    )
