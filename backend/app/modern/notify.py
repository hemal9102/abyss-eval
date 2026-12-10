"""Transactional notifications: DB outbox + optional SMTP / Telegram delivery."""

from __future__ import annotations

import json
import smtplib
import urllib.request
from email.message import EmailMessage

from .db import execute, now_iso, one, query, random_id
from .money import money
from .settings import get_number, get_setting


def queue(user_id: str | None, channel: str, lang: str, subject: str, body: str) -> str:
    nid = "ntf_" + random_id(14)
    execute(
        "INSERT INTO notifications (id, user_id, channel, lang, subject, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'queued', ?)",
        (nid, user_id, channel, "en" if lang == "en" else "ru", subject[:180], body, now_iso()),
    )
    return nid


def email_for(user_id: str | None) -> str:
    if user_id:
        row = one("SELECT email FROM users WHERE id = ?", (user_id,))
        if row and row["email"]:
            return row["email"]
    return get_setting("support_email")


def welcome(user) -> None:
    lang = user["lang"] or "en"
    if lang == "en":
        subject = "Your ABYSS access is ready"
        body = (
            f"Welcome to ABYSS, {user['name']}.\n\n"
            "150 credits are already on your account. Open the chat, pick a mode and give it a real task.\n"
            "Your partner link (5% of every payment): {base}/r/{code}\n\n"
            "If you need anything, reply to this email."
        )
    else:
        subject = "Доступ в ABYSS готов"
        body = (
            f"Добро пожаловать в ABYSS, {user['name']}.\n\n"
            "150 кредитов уже на аккаунте. Открой чат, выбери режим и дай реальную задачу.\n"
            "Твоя партнёрская ссылка (5% с каждого платежа): {base}/r/{code}\n\n"
            "Если что-то нужно — ответь на это письмо."
        )
    base = (get_setting("app_url") or "").rstrip("/")
    queue(user["id"], "email", lang, subject, body.format(base=base, code=user["ref_code"]))


def receipt(invoice, user) -> None:
    lang = user["lang"] or "en"
    amount = money(invoice["amount_minor"] or invoice["amount_kop"], invoice["currency"])
    if lang == "en":
        subject = f"Payment received — {invoice['id']}"
        body = f"Payment of {amount} received. Plan: {invoice['plan']}, credits: {invoice['credits']}.\nInvoice: {invoice['id']}\n\nThank you."
    else:
        subject = f"Платёж получен — {invoice['id']}"
        body = f"Получен платёж {amount}. Тариф: {invoice['plan']}, кредитов: {invoice['credits']}.\nСчёт: {invoice['id']}\n\nСпасибо."
    queue(user["id"], "email", lang, subject, body)


def payment_failed(invoice, reason: str) -> None:
    user = one("SELECT * FROM users WHERE id = ?", (invoice["user_id"],)) if invoice.get("user_id") else None
    lang = (user["lang"] if user else None) or "en"
    subject = "Payment issue — " + invoice["id"]
    body = f"Provider status: {reason}. Open the invoice and retry, or contact support.\nInvoice: {invoice['id']}"
    queue(invoice.get("user_id"), "email", lang, subject, body)


def partner_event(partner_id: str, event: str, amount: str = "") -> None:
    partner = one("SELECT u.* FROM partners p JOIN users u ON u.id = p.user_id WHERE p.user_id = ?", (partner_id,))
    if not partner:
        return
    lang = partner["lang"] or "en"
    subject = "New partner payment" if lang == "en" else "Новая партнёрская оплата"
    body = f"Event: {event}. Amount: {amount}. Open your dashboard for details."
    queue(partner_id, "email", lang, subject, body)


def admin_alert(subject: str, body: str) -> None:
    admin = one("SELECT id, email FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1")
    if admin:
        queue(admin["id"], "email", "en", subject, body)
    tg = get_setting("notify_admin_tg")
    if tg:
        queue(admin["id"] if admin else None, "telegram", "en", subject, body)


def _smtp_send(to: str, subject: str, body: str) -> None:
    host = get_setting("smtp_host")
    if not host:
        raise RuntimeError("smtp not configured")
    msg = EmailMessage()
    msg["From"] = get_setting("smtp_from") or get_setting("support_email")
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)
    port = int(get_number("smtp_port") or 587)
    cls = smtplib.SMTP_SSL if port == 465 else smtplib.SMTP
    with cls(host, port, timeout=15) as smtp:
        if port != 465:
            smtp.starttls()
        if get_setting("smtp_user"):
            smtp.login(get_setting("smtp_user"), get_setting("smtp_password"))
        smtp.send_message(msg)


def _tg_send(chat_id: str, text: str) -> None:
    token = __import__("os").environ.get("BOT_TOKEN")
    if not token:
        raise RuntimeError("bot token not configured")
    data = json.dumps({"chat_id": chat_id, "text": text}).encode()
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/sendMessage",
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as response:
        if response.status >= 300:
            raise RuntimeError(f"telegram HTTP {response.status}")


def flush(limit: int = 20) -> dict:
    rows = query("SELECT * FROM notifications WHERE status = 'queued' ORDER BY created_at LIMIT ?", (limit,))
    sent = failed = 0
    for row in rows:
        try:
            if row["channel"] == "email":
                _smtp_send(email_for(row["user_id"]), row["subject"], row["body"])
            elif row["channel"] == "telegram":
                tid = one("SELECT telegram_id FROM users WHERE id = ?", (row["user_id"],)) if row["user_id"] else None
                _tg_send((tid and tid["telegram_id"]) or get_setting("notify_admin_tg"), f"{row['subject']}\n\n{row['body']}")
            else:
                raise RuntimeError("unknown channel")
            execute("UPDATE notifications SET status='sent', sent_at=? WHERE id=?", (now_iso(), row["id"]))
            sent += 1
        except Exception as error:  # noqa: BLE001
            execute("UPDATE notifications SET status='failed', error=? WHERE id=?", (str(error)[:300], row["id"]))
            failed += 1
    return {"sent": sent, "failed": failed}
