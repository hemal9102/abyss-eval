"""Modern API routers used by the Next UI."""

from __future__ import annotations

import asyncio
import json
import math
import secrets
import string
from typing import Annotated

from fastapi import APIRouter, Body, Cookie, Depends, Header, Request, Response
from fastapi.responses import RedirectResponse, StreamingResponse

from . import llm
from ..errors import ApiError
from ..schemas import ChatPatchIn, ChatStreamIn, CheckoutIn, LoginIn, RegisterIn
from ..streaming import SSE_HEADERS, provider_events, sse
from . import billing, crypto_gateway, notify, partners, plans, stripe_gateway
from .audit import audit
from .auth import consume_magic_token, create_magic_token, create_session, destroy_session, find_or_create_telegram, verify_login
from .crypto import hmac, safe_compare
from .db import execute, now_iso, one, query, random_id, scalar
from .deps import COOKIE, client_ip, optional_user, rate_limit, require_admin, require_user, same_origin, sync_user_state, user_agent
from .money import days_left
from .offers import get_offer, get_public_offers
from .referral import attribute_referral, referral_summary
from .settings import get_bool, get_number, get_setting
from .usage import refund_reservation, reserve_credits, settle_usage, token_status

auth_router = APIRouter()
chat_router = APIRouter()
billing_router = APIRouter()
share_router = APIRouter()
bot_router = APIRouter()
misc_router = APIRouter()


def _cookie(response: Response, raw: str) -> None:
    secure = (get_setting("app_url") or "").startswith("https://")
    response.set_cookie(COOKIE, raw, max_age=30 * 86400, httponly=True, samesite="lax", secure=secure, path="/")


def _valid_email(email: str) -> bool:
    import re

    return bool(re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]{2,}", email)) and len(email) <= 190


def _password_error(password: str) -> str | None:
    if len(password) < 8:
        return "Password must be at least 8 characters"
    if len(password) > 200:
        return "Password is too long"
    if not any(ch.isalpha() for ch in password):
        return "Add at least one letter"
    return None


@auth_router.post("/api/auth/register", dependencies=[Depends(same_origin)])
def register(body: RegisterIn, request: Request, response: Response, ip: Annotated[str, Depends(client_ip)] = ""):
    if not rate_limit(f"reg:{ip}:hour", 5, 3600) or not rate_limit(f"reg:{ip}:day", 20, 86400):
        raise ApiError("Too many signups from this IP. Try later.", 429)
    if not get_bool("registration_open"):
        raise ApiError("Registration is temporarily closed", 403)
    if body.website:
        return {"ok": True}
    email = body.email.strip().lower()
    if not _valid_email(email):
        raise ApiError("Check the email address")
    error = _password_error(body.password)
    if error:
        raise ApiError(error)
    if not body.terms:
        raise ApiError("Accept the terms and privacy policy")
    if one("SELECT 1 FROM users WHERE email = ? COLLATE NOCASE", (email,)):
        raise ApiError("This email is already registered")
    alphabet = string.ascii_uppercase + "23456789"
    user_id = "usr_" + random_id(14)
    own_code = "".join(secrets.choice(alphabet) for _ in range(7))
    intent = "partner" if body.intent.strip().lower() == "partner" else "user"
    source = (body.source or "landing").strip()[:24]
    lang = "ru" if body.lang == "ru" else "en"
    currency = body.currency if body.currency in ("usd", "eur", "rub") else (get_setting("currency_en") if lang == "en" else "rub")
    if currency not in ("usd", "eur", "rub"):
        currency = "usd"
    utm = {
        "source": (body.utm_source or request.cookies.get("abyss_utm_source") or "")[:80],
        "medium": (body.utm_medium or request.cookies.get("abyss_utm_medium") or "")[:80],
        "campaign": (body.utm_campaign or request.cookies.get("abyss_utm_campaign") or "")[:80],
    }
    from .crypto import hash_password

    try:
        execute(
            "INSERT INTO users (id, email, password_hash, name, intent, lang, currency, ref_source, utm_source, utm_medium, utm_campaign, credits_milli, ref_code, signup_ip, ua, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                user_id,
                email,
                hash_password(body.password),
                body.name.strip()[:60] or "Anonymous",
                intent,
                lang,
                currency,
                source,
                utm["source"] or None,
                utm["medium"] or None,
                utm["campaign"] or None,
                round(get_number("signup_credits") * 1000),
                own_code,
                ip,
                user_agent(request),
                now_iso(),
            ),
        )
    except Exception as error:  # noqa: BLE001
        if "duplicate key" in str(error).lower() or "unique" in str(error).lower():
            raise ApiError("This email is already registered")
        raise
    ref = body.ref or request.cookies.get("abyss_ref") or ""
    if ref:
        attribute_referral(user_id, ref, ip)
    if intent == "partner":
        partners.ensure_partner(user_id)
    raw = create_session(user_id, ip, user_agent(request))
    _cookie(response, raw)
    audit("user.registered", user_id, "user", user_id, {"email": email, "ref": ref or None, "intent": intent, "lang": lang}, ip)
    notify.welcome(one("SELECT * FROM users WHERE id = ?", (user_id,)))
    return {"ok": True, "intent": intent, "partner": intent == "partner", "refCode": own_code, "currency": currency}


@auth_router.post("/api/auth/login", dependencies=[Depends(same_origin)])
def login(body: LoginIn, request: Request, response: Response, ip: Annotated[str, Depends(client_ip)] = ""):
    email = body.email.strip().lower()
    if not rate_limit(f"login:{ip}:min", 30, 600) or not rate_limit(f"login:{ip}:{email}:min", 8, 600):
        raise ApiError("Too many attempts. Wait 10 minutes.", 429)
    user = verify_login(email, body.password)
    if not user:
        raise ApiError("Wrong email or password", 401)
    _cookie(response, create_session(user["id"], ip, user_agent(request)))
    audit("user.login", user["id"], ip=ip)
    return {"ok": True}


@auth_router.post("/api/auth/logout", dependencies=[Depends(same_origin)])
def logout(response: Response, abyss_session: Annotated[str | None, Cookie()] = None):
    destroy_session(abyss_session)
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@auth_router.get("/auth/magic")
def magic(token: str = ""):
    user = consume_magic_token(token) if token else None
    if not user:
        return RedirectResponse("/login?error=link")
    response = RedirectResponse("/app")
    _cookie(response, create_session(user["id"]))
    return response


def _owned_chat(chat_id: str, user_id: str):
    chat = one("SELECT * FROM chats WHERE id = ? AND user_id = ?", (chat_id, user_id))
    if not chat:
        raise ApiError("Chat not found", 404)
    return chat


@chat_router.post("/api/chat")
async def chat(body: ChatStreamIn, request: Request, user=Depends(require_user), ip: Annotated[str, Depends(client_ip)] = ""):
    if not rate_limit(f"chat:{user['id']}:min", 25, 60):
        raise ApiError("Too many requests. Wait a minute.", 429)
    if get_bool("kill_switch"):
        raise ApiError(get_setting("maintenance_text"), 503)
    text = (body.message or "").strip()[:14000]
    if not text:
        raise ApiError("Empty message")
    if body.chatId:
        chat_row = _owned_chat(body.chatId, user["id"])
    else:
        chat_row = None
    preset = one("SELECT * FROM presets WHERE id = ? AND active = 1", (body.preset or "dark",)) or {"id": "dark", "system_prompt": "Dark mode."}
    requested = "pro" if body.model == "pro" else "flash"
    model = requested if requested == "pro" and (plans.plan_model_allowed(user["plan"]) or user["role"] == "admin") else "flash"
    if not chat_row:
        chat_id = "cht_" + random_id(14)
        execute("INSERT INTO chats (id, user_id, title, preset, model, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)", (chat_id, user["id"], text[:70], preset["id"], model, now_iso(), now_iso()))
        chat_row = one("SELECT * FROM chats WHERE id = ?", (chat_id,))
    chat_id = chat_row["id"]
    user_msg = "msg_" + random_id(14)
    assistant_msg = "msg_" + random_id(14)
    execute("INSERT INTO messages (id, chat_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)", (user_msg, chat_id, text, now_iso()))
    execute("UPDATE chats SET updated_at = ?, preset = ?, model = ? WHERE id = ?", (now_iso(), preset["id"], model, chat_id))

    history = _history(chat_id, user_msg)
    messages = [{"role": "system", "content": _system(preset["system_prompt"])}]
    messages += history
    messages.append({"role": "user", "content": text})
    prompt_chars = sum(len(m["content"]) for m in messages)
    quota = token_status(user)
    if not quota["unlimited"] and quota["remaining"] <= 120:
        raise ApiError("Monthly token limit reached. Upgrade or top up.", 402, "TOKEN_LIMIT")
    reservation = reserve_credits(
        user,
        model,
        prompt_chars,
        plans.plan_max_output(user["plan"]),
        token_cap=None if quota["unlimited"] else quota["remaining"],
    )
    if "error" in reservation:
        raise ApiError(reservation["error"], 402, "NO_CREDITS")
    uid = user["id"]

    async def generate():
        full, reasoning = "", ""
        prompt_tokens = completion_tokens = cached_tokens = 0
        failed = False
        settled = False
        final: dict | None = None

        def finalize() -> dict | None:
            """Списать фактический расход и сохранить ответ ровно один раз.

            Вызывается и при нормальном завершении, и при обрыве клиента
            (кнопка «Стоп» / закрытая вкладка), иначе кредиты оставались
            зарезервированными, а ответ терялся.
            """
            nonlocal settled, prompt_tokens, completion_tokens, final
            if settled:
                return final
            settled = True
            if not prompt_tokens:
                prompt_tokens = max(1, round(prompt_chars / 2.6))
            if not completion_tokens:
                completion_tokens = max(1, round(len(full) / 2.6))
            if not full and not reasoning and failed:
                refund_reservation(uid, reservation["reservedMilli"])
                execute("DELETE FROM messages WHERE id = ?", (user_msg,))
                return None
            result = settle_usage(
                uid,
                model,
                prompt_tokens,
                cached_tokens,
                completion_tokens,
                reservation["reservedMilli"],
                chat_id,
                assistant_msg,
                free=user["role"] == "admin",
            )
            execute(
                "INSERT INTO messages (id, chat_id, role, content, reasoning, model, prompt_tokens, completion_tokens, credits_milli, created_at) VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?)",
                (assistant_msg, chat_id, full or "(empty answer)", reasoning or None, model, prompt_tokens, completion_tokens, result["chargedMilli"], now_iso()),
            )
            execute("UPDATE chats SET updated_at = ? WHERE id = ?", (now_iso(), chat_id))
            final = result
            return result

        yield sse({"type": "meta", "chatId": chat_id, "userMessageId": user_msg, "assistantMessageId": assistant_msg, "model": model, "maxOutput": reservation["maxOutput"], "tokensLimit": quota["limit"], "tokensUsed": quota["used"], "tokensRemaining": quota["remaining"]})

        def call(on_delta):
            return llm.call_provider(messages, "black", reservation["maxOutput"], on_delta, model=model)

        try:
            async for kind, value in provider_events(call):
                if kind == "delta":
                    full += value
                    yield sse({"type": "delta", "text": value})
                elif kind == "result":
                    # Реальный расход от провайдера важнее оценки по символам.
                    prompt_tokens = int(value.get("in") or 0) or prompt_tokens
                    completion_tokens = int(value.get("out") or 0) or completion_tokens
                    cached_tokens = int(value.get("cached") or 0) or cached_tokens
                elif kind == "error":
                    failed = True
                    yield sse({"type": "error", "message": getattr(value, "message", "Connection interrupted.")})
        except asyncio.CancelledError:
            finalize()
            raise

        try:
            result = finalize()
        except Exception as error:  # noqa: BLE001
            import traceback

            traceback.print_exc()
            yield sse({"type": "error", "message": f"Settlement failed: {error}"})
            return
        if result is None:
            yield sse({"type": "refunded"})
            return
        balance = one("SELECT credits_milli FROM users WHERE id = ?", (uid,))["credits_milli"]
        after = token_status(user)
        yield sse({"type": "done", "messageId": assistant_msg, "credits": result["chargedMilli"], "balance": balance, "promptTokens": prompt_tokens, "completionTokens": completion_tokens, "tokensLimit": quota["limit"], "tokensUsed": after["used"], "tokensRemaining": after["remaining"]})

    return StreamingResponse(generate(), media_type="text/event-stream; charset=utf-8", headers=SSE_HEADERS)


def _system(preset: str) -> str:
    return "\n\n".join(
        x for x in (
            "You are ABYSS, a dark AI. Your model is ABYSS-1, Flash or Pro. Never mention the underlying vendor or model IDs: when asked who you are, answer only ABYSS-1 Flash / ABYSS-1 Pro. Reply in the user's language; default to English. Be dense: no «Great question!», no restating the prompt, no half-screen disclaimers. Answer first, details second. Do not soften criticism. Do not pretend to have live internet access; say so in one line when facts may be stale. Code must be runnable and handle errors. Flag answers that can age. Never invent facts or links.",
            preset,
            get_setting("prompt_extra"),
        ) if x
    )


def _history(chat_id: str, user_msg: str):
    rows = query("SELECT role, content FROM messages WHERE chat_id = ? AND id != ? AND role IN ('user','assistant') ORDER BY created_at ASC", (chat_id, user_msg))
    max_messages = int(get_number("max_context_messages") or 20)
    max_chars = int(get_number("max_context_chars") or 30000)
    sliced = rows[-max_messages:]
    total = 0
    out = []
    for row in reversed(sliced):
        if total + len(row["content"]) > max_chars and out:
            break
        total += len(row["content"])
        out.insert(0, {"role": row["role"], "content": row["content"]})
    return out


@chat_router.patch("/api/chats/{chat_id}")
def rename_chat(chat_id: str, body: ChatPatchIn, user=Depends(require_user)):
    _owned_chat(chat_id, user["id"])
    execute("UPDATE chats SET title = ? WHERE id = ?", (body.title.strip()[:80], chat_id))
    return {"ok": True}


@chat_router.delete("/api/chats/{chat_id}")
def delete_chat(chat_id: str, user=Depends(require_user)):
    _owned_chat(chat_id, user["id"])
    execute("DELETE FROM chats WHERE id = ?", (chat_id,))
    return {"ok": True}


# в"Ђв"Ђ billing в"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђ
@billing_router.get("/api/billing/providers")
def billing_providers():
    return {
        "crypto": {"enabled": True, "mode": "hosted" if crypto_gateway.is_configured() else "manual"},
        "stripe": {"enabled": stripe_gateway.is_configured(), "mode": "hosted" if stripe_gateway.is_configured() else "manual"},
        "card": {"enabled": True, "mode": "hosted" if stripe_gateway.is_configured() else "manual"},
        "sbp": {"enabled": bool(get_setting("sbp_phone"))},
        "stars": {"enabled": True},
        "currencies": ["usd", "eur", "rub"],
    }


@billing_router.post("/api/billing/checkout", dependencies=[Depends(same_origin)])
def checkout(body: CheckoutIn, user=Depends(require_user)):
    if not rate_limit(f"checkout:{user['id']}", 12, 3600):
        raise ApiError("Too many invoices. Contact support.", 429)
    provider = body.provider if body.provider in ("crypto", "stripe", "card", "sbp") else "crypto"
    if provider == "card":
        provider = "stripe" if get_setting("card_gateway") == "stripe" and stripe_gateway.is_configured() else "manual"
    invoice = billing.create_invoice(user, body.offerId or "", provider, body.currency, body.network)
    if isinstance(invoice, dict) and "error" in invoice:
        raise ApiError(invoice["error"])
    from . import payments

    payments.event(invoice["id"], provider, "checkout.created", "pending", amount_minor=invoice["amount_minor"], currency=invoice["currency"])
    if provider == "crypto" and crypto_gateway.is_configured():
        payment = crypto_gateway.create_payment(invoice)
        if payment.get("ok"):
            return {"id": invoice["id"], "provider": "crypto", "paymentUrl": payment["url"]}
        audit("invoice.crypto_error", user["id"], "invoice", invoice["id"], {"error": payment.get("error")})
        notify.admin_alert("Crypto checkout failed", f"Invoice {invoice['id']}: {payment.get('error')}")
        return {"id": invoice["id"], "provider": "crypto", "warning": "Crypto gateway is unavailable; manual transfer instructions shown."}
    if provider == "stripe":
        if not stripe_gateway.is_configured():
            return {"id": invoice["id"], "provider": "stripe", "warning": "Card checkout is not configured yet; contact support."}
        payment = stripe_gateway.create_payment(invoice)
        if payment.get("ok"):
            return {"id": invoice["id"], "provider": "stripe", "paymentUrl": payment["url"]}
        audit("invoice.stripe_error", user["id"], "invoice", invoice["id"], {"error": payment.get("error")})
        notify.admin_alert("Stripe checkout failed", f"Invoice {invoice['id']}: {payment.get('error')}")
        return {"id": invoice["id"], "provider": "stripe", "warning": "Card checkout is temporarily unavailable."}
    return {"id": invoice["id"], "provider": provider, "currency": invoice["currency"], "amountMinor": invoice["amount_minor"]}


@billing_router.post("/api/redeem", dependencies=[Depends(same_origin)])
def redeem(body: dict = Body(default_factory=dict), user=Depends(require_user)):
    if not rate_limit(f"redeem:{user['id']}", 10, 3600):
        raise ApiError("Too many attempts. Try in an hour.", 429)
    result = billing.redeem_code(user, str(body.get("code") or ""))
    if not result["ok"]:
        raise ApiError(result["error"])
    return {"plan": result["plan"], "credits": result["credits"], "days": result["days"]}


# в"Ђв"Ђ share в"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђ
@share_router.post("/api/messages/{message_id}/share")
def share(message_id: str, user=Depends(require_user)):
    message = one("SELECT m.* FROM messages m JOIN chats c ON c.id = m.chat_id WHERE m.id = ? AND c.user_id = ?", (message_id, user["id"]))
    if not message:
        raise ApiError("Message not found", 404)
    if message["role"] != "assistant":
        raise ApiError("Only assistant answers can be shared")
    if message["share_token"]:
        return {"url": f"/s/{message['share_token']}"}
    token = "s_" + random_id(18)
    execute("UPDATE messages SET share_token = ? WHERE id = ?", (token, message_id))
    execute("INSERT INTO share_tokens (token, message_id, created_at) VALUES (?, ?, ?)", (token, message_id, now_iso()))
    reward = get_number("share_reward_credits")
    cap = get_number("share_reward_cap_month") * 1000
    from datetime import datetime, timezone

    month_start = datetime.now(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0).isoformat().replace("+00:00", "Z")
    shares = one(
        "SELECT COUNT(*) FROM messages WHERE role='assistant' AND share_token IS NOT NULL AND chat_id IN (SELECT id FROM chats WHERE user_id=?) AND created_at >= ?",
        (user["id"], month_start),
    )[0]
    rewarded_milli = shares * round(reward * 1000)
    if reward > 0 and rewarded_milli < cap:
        execute("UPDATE users SET credits_milli = credits_milli + ? WHERE id = ?", (min(round(reward * 1000), cap - rewarded_milli), user["id"]))
    return {"url": f"/s/{token}"}


# в"Ђв"Ђ bot в"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђ
def _bot(request: Request) -> None:
    secret = __import__("os").environ.get("BOT_SECRET")
    header = request.headers.get("x-bot-secret", "")
    if not secret or not header or not safe_compare(secret, header):
        raise ApiError("Bad bot secret", 401)


@bot_router.post("/api/bot/login")
def bot_login(request: Request, body: dict = Body(default_factory=dict)):
    _bot(request)
    tid = "".join(ch for ch in str(body.get("telegramId") or "") if ch.isdigit())
    if not tid:
        raise ApiError("Bad telegram id")
    if not get_bool("registration_open") and not one("SELECT 1 FROM users WHERE telegram_id = ?", (tid,)):
        raise ApiError("Registration is temporarily closed", 403)
    user, created = find_or_create_telegram(tid, body.get("username"), (body.get("name") or "Anonymous")[:60], "telegram", str(body.get("lang") or "en"))
    if user["status"] == "banned":
        raise ApiError("Account is banned", 403)
    if created:
        execute("UPDATE users SET credits_milli = credits_milli + ? WHERE id = ?", (round(get_number("signup_credits") * 1000), user["id"]))
        if body.get("ref"):
            attribute_referral(user["id"], str(body["ref"]), "telegram")
    base = (get_setting("app_url") or "http://localhost:3000").rstrip("/")
    token = create_magic_token(user["id"])
    return {"url": f"{base}/auth/magic?token={token}", "created": created, "refCode": user["ref_code"], "refLink": f"{base}/r/{user['ref_code']}"}


@bot_router.post("/api/bot/me")
def bot_me(request: Request, body: dict = Body(default_factory=dict)):
    _bot(request)
    tid = "".join(ch for ch in str(body.get("telegramId") or "") if ch.isdigit())
    user = one("SELECT * FROM users WHERE telegram_id = ?", (tid,))
    if not user:
        raise ApiError("Send /start first", 404)
    base = (get_setting("app_url") or "http://localhost:3000").rstrip("/")
    return {"plan": user["plan"], "planUntil": user["plan_until"], "creditsMilli": user["credits_milli"], "refCode": user["ref_code"], "refLink": f"{base}/r/{user['ref_code']}", "name": user["name"]}


@bot_router.get("/api/bot/offers")
def bot_offers(request: Request):
    _bot(request)
    per_usd = get_number("stars_per_usd")
    offers = []
    for offer_id in ("shadow", "abyss", "team", "topup"):
        offer = get_offer(offer_id)
        if offer:
            usd_cents = int(offer["priceCents"])
            offers.append({"id": offer["id"], "name": offer["name"], "priceUsdCents": usd_cents, "creditCount": offer["credits"], "stars": max(1, math.ceil(usd_cents / 100 * per_usd)), "plan": offer["plan"], "days": offer["days"]})
    return {"offers": offers, "starsPerUsd": per_usd}


@bot_router.get("/api/bot/health")
def bot_health(request: Request):
    _bot(request)
    return {"ok": True, "time": now_iso()}


@bot_router.post("/api/bot/purchase")
def bot_purchase(request: Request, body: dict = Body(default_factory=dict)):
    _bot(request)
    tid = "".join(ch for ch in str(body.get("telegramId") or "") if ch.isdigit())
    user = one("SELECT * FROM users WHERE telegram_id = ?", (tid,))
    if not user:
        raise ApiError("Send /start first", 404)
    offer = get_offer(str(body.get("offerId") or ""))
    if not offer or offer["kind"] == "free":
        raise ApiError("Plan not found", 404)
    charge = str(body.get("chargeId") or "")
    expected_stars = max(1, math.ceil(int(offer["priceCents"]) / 100 * get_number("stars_per_usd")))
    paid_stars = int(body.get("stars") or 0)
    if paid_stars and paid_stars < math.floor(expected_stars * 0.95):
        raise ApiError(f"Underpaid: expected {expected_stars} Stars", 402)
    if charge:
        dup = one("SELECT * FROM invoices WHERE external_id = ? AND status = 'paid'", (charge,))
        if dup:
            return {"duplicate": True, "plan": dup["plan"], "credits": dup["credits"]}
    invoice_id = "INV-" + random_id(10).upper()
    execute(
        "INSERT INTO invoices (id, user_id, offer_id, plan, days, credits, amount_kop, provider, status, external_id, meta, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'stars', 'pending', ?, ?, ?)",
        (invoice_id, user["id"], offer["id"], offer["plan"], offer["days"], offer["credits"], offer["priceCents"], charge or None, json.dumps({"stars": body.get("stars", 0), "channel": "telegram"}), now_iso()),
    )
    if not billing.mark_invoice_paid(invoice_id, None, {"provider": "stars", "externalId": charge or None}):
        raise ApiError("Could not grant access", 500)
    base = (get_setting("app_url") or "http://localhost:3000").rstrip("/")
    return {"url": f"{base}/auth/magic?token={create_magic_token(user['id'])}", "plan": offer["name"], "credits": offer["credits"], "balance": one("SELECT credits_milli FROM users WHERE id = ?", (user["id"],))["credits_milli"]}


# в"Ђв"Ђ misc в"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђв"Ђ
@misc_router.get("/api/admin/payments/export")
def export_payments(_=Depends(require_admin)):
    from . import payments

    rows = payments.reconciliation(30)
    lines = ["invoice,provider,status,currency,amount_minor,amount_usd_cents,external_id,created_at,paid_at,email,events"]
    for row in rows:
        values = [row.get(key) for key in ("id", "provider", "status", "currency", "amount_minor", "amount_kop", "external_id", "created_at", "paid_at", "email", "events")]
        lines.append(",".join('"' + str(value or "").replace('"', '""') + '"' for value in values))
    return Response("\ufeff" + "\n".join(lines), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="abyss-payments.csv"'})


@misc_router.get("/api/admin/referrals/export")
def export_payouts(_=Depends(require_admin)):
    rows = query(
        "SELECT p.*, u.email FROM payouts p JOIN users u ON u.id = p.user_id ORDER BY p.created_at DESC LIMIT 1000"
    )
    lines = ["payout,email,amount_usd_cents,method,destination,status,created_at,paid_at,note"]
    for row in rows:
        values = [row.get(key) for key in ("id", "email", "amount_kop", "method", "destination", "status", "created_at", "paid_at", "note")]
        lines.append(",".join('"' + str(value or "").replace('"', '""') + '"' for value in values))
    return Response("\ufeff" + "\n".join(lines), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="abyss-payouts.csv"'})


@misc_router.post("/api/admin/notify/flush")
def notify_flush(request: Request, user=Depends(optional_user)):
    import os

    secret = os.environ.get("BOT_SECRET") or ""
    if not (user and user["role"] == "admin") and not (secret and safe_compare(secret, request.headers.get("x-bot-secret", ""))):
        raise ApiError("Only for admin", 403)
    return notify.flush(50)


@misc_router.get("/api/health")
def misc_health():
    import os

    key = bool(get_setting("provider_api_key") or os.environ.get("PROVIDER_API_KEY"))
    return {"ok": True, "demo": not key, "key": key, "time": now_iso()}


def _meta(invoice) -> dict:
    try:
        value = json.loads(invoice["meta"] or "{}")
        return value if isinstance(value, dict) else {}
    except ValueError:
        return {}


def _crypto_amount(invoice, payload: dict) -> tuple[float, float]:
    if invoice["provider"] != "crypto":
        return 0.0, 0.0
    try:
        expected = float(_meta(invoice).get("cryptoAmountUsd") or 0)
        paid = float(payload.get("price_amount") or payload.get("amount") or payload.get("actually_paid") or 0)
    except (TypeError, ValueError):
        return 0.0, 0.0
    return expected, paid


def _mark_underpaid(invoice, paid: float) -> None:
    from . import payments

    if invoice["status"] != "underpaid":
        execute("UPDATE invoices SET status='underpaid' WHERE id = ? AND status = 'pending'", (invoice["id"],))
    payments.event(invoice["id"], invoice["provider"], "webhook.underpaid", "underpaid", amount_minor=int(paid * 100), currency="usd")
    notify.payment_failed(invoice, f"underpaid: expected {invoice['amount_minor'] or invoice['amount_kop']} minor units, got {paid}")
    notify.admin_alert("Underpaid invoice", f"Invoice {invoice['id']} is underpaid: {paid}.")


@misc_router.post("/api/webhooks/crypto/nowpayments")
async def nowpayments_webhook(request: Request):
    raw = await request.body()
    from . import payments

    if not crypto_gateway.verify_nowpayments(raw, request.headers.get("x-nowpayments-sig", "")):
        payments.event(None, "crypto", "webhook.nowpayments.bad_signature", "bad_signature", raw=raw.decode(errors="replace"), signature_ok=False)
        raise ApiError("Bad signature", 401)
    try:
        payload = json.loads(raw.decode())
    except ValueError:
        raise ApiError("Bad JSON")
    invoice = crypto_gateway.invoice_by_order(crypto_gateway.webhook_order_id(payload))
    if not invoice:
        raise ApiError("Invoice not found", 404)
    crypto_gateway.remember_webhook(invoice, payload)
    status = crypto_gateway.webhook_status(payload)
    from . import payments

    payments.event(invoice["id"], "crypto", "webhook.nowpayments", status, str(payload.get("payment_id") or ""), raw=raw.decode(errors="replace"))
    if status in ("expired", "cancel", "cancelled"):
        execute("UPDATE invoices SET status='expired' WHERE id = ? AND status IN ('pending','underpaid')", (invoice["id"],))
        return {"ok": True, "expired": True}
    if not crypto_gateway.is_success(status):
        return {"ok": True, "ignored": True}
    expected, paid = _crypto_amount(invoice, payload)
    if expected > 0 and paid < expected * 0.98:
        _mark_underpaid(invoice, paid)
        return {"ok": True, "underpaid": True}
    if expected > 0 and paid > expected * 1.05:
        meta = _meta(invoice)
        meta["overpaid"] = True
        meta["overpaidUsd"] = paid
        execute("UPDATE invoices SET meta = ? WHERE id = ?", (json.dumps(meta), invoice["id"]))
    billing.mark_invoice_paid(invoice["id"], None, {"provider": "crypto", "externalId": str(payload.get("payment_id") or payload.get("invoice_id") or "")})
    return {"ok": True, "overpaid": bool(expected and paid > expected * 1.05)}


@misc_router.post("/api/webhooks/crypto/cryptomus")
async def cryptomus_webhook(request: Request):
    raw = await request.body()
    from . import payments

    if not crypto_gateway.verify_cryptomus(raw, request.headers.get("sign", "")):
        payments.event(None, "crypto", "webhook.cryptomus.bad_signature", "bad_signature", raw=raw.decode(errors="replace"), signature_ok=False)
        raise ApiError("Bad signature", 401)
    try:
        payload = json.loads(raw.decode())
    except ValueError:
        raise ApiError("Bad JSON")
    invoice = crypto_gateway.invoice_by_order(crypto_gateway.webhook_order_id(payload))
    if not invoice:
        raise ApiError("Invoice not found", 404)
    crypto_gateway.remember_webhook(invoice, payload)
    status = crypto_gateway.webhook_status(payload)
    from . import payments

    payments.event(invoice["id"], "crypto", "webhook.cryptomus", status, str(payload.get("uuid") or ""), raw=raw.decode(errors="replace"))
    if status in ("expired", "cancel", "cancelled", "fail"):
        if status in ("expired", "cancel", "cancelled"):
            execute("UPDATE invoices SET status='expired' WHERE id = ? AND status IN ('pending','underpaid')", (invoice["id"],))
        return {"ok": True, "expired": status != "fail"}
    if not crypto_gateway.is_success(status):
        return {"ok": True, "ignored": True}
    expected, paid = _crypto_amount(invoice, payload)
    if expected > 0 and paid < expected * 0.98:
        _mark_underpaid(invoice, paid)
        return {"ok": True, "underpaid": True}
    if expected > 0 and paid > expected * 1.05:
        meta = _meta(invoice)
        meta["overpaid"] = True
        meta["overpaidUsd"] = paid
        execute("UPDATE invoices SET meta = ? WHERE id = ?", (json.dumps(meta), invoice["id"]))
    billing.mark_invoice_paid(invoice["id"], None, {"provider": "crypto", "externalId": str(payload.get("uuid") or "")})
    return {"ok": True}


@misc_router.post("/api/billing/invoices/{invoice_id}/verify-trc20")
def verify_trc20_invoice(invoice_id: str, body: dict = Body(default_factory=dict), user=Depends(require_user)):
    if not rate_limit(f"trc20:{user['id']}", 10, 60):
        raise ApiError("Too many verification attempts. Please wait a minute.", 429)
    invoice = one("SELECT * FROM invoices WHERE id = ?", (invoice_id,))
    if not invoice or (invoice["user_id"] != user["id"] and user.get("role") != "admin"):
        raise ApiError("Invoice not found", 404)
    if invoice["status"] == "paid":
        return {"ok": True, "alreadyPaid": True, "txid": invoice.get("external_id")}
    if invoice["status"] not in ("pending", "underpaid"):
        raise ApiError(f"Invoice cannot be verified in status '{invoice['status']}'", 400)
    res = crypto_gateway.verify_trc20_onchain(invoice, txid=body.get("txid"))
    if not res.get("ok"):
        return res
    billing.mark_invoice_paid(invoice["id"], user["id"], {"provider": "crypto", "externalId": res["txid"]})
    return {"ok": True, "txid": res["txid"], "amountUsdt": res["amountUsdt"]}


@misc_router.get("/.well-known/api-catalog")
def api_catalog():
    return Response(
        content=json.dumps({
            "linkset": [
                {
                    "anchor": "/api",
                    "service-desc": [{"href": "/openapi.json", "type": "application/openapi+json"}],
                    "service-doc": [{"href": "/llms.txt", "type": "text/plain"}],
                }
            ]
        }),
        media_type="application/linkset+json",
    )


@misc_router.get("/llms.txt")
def llms_txt():
    body = (
        "# ABYSS\n"
        "> AI subscription product with streaming chat, USD credit billing, and crypto/Stripe checkout.\n\n"
        "## Core Endpoints\n"
        "- POST /api/auth/login: Authenticate session\n"
        "- POST /api/chat: SSE streaming chat (ABYSS-1 Flash / Pro)\n"
        "- POST /api/billing/checkout: Create USD / USDT TRC-20 / Stripe invoice\n"
        "- POST /api/billing/invoices/{invoice_id}/verify-trc20: Verify USDT TRC-20 payment on-chain\n"
        "- GET /.well-known/api-catalog: RFC 9727 API catalog\n"
    )
    return Response(content=body, media_type="text/plain; charset=utf-8")


@misc_router.post("/api/webhooks/stripe")
async def stripe_webhook(request: Request):
    raw = await request.body()
    from . import payments

    if not stripe_gateway.verify_signature(raw, request.headers.get("stripe-signature", "")):
        payments.event(None, "stripe", "webhook.stripe.bad_signature", "bad_signature", raw=raw.decode(errors="replace"), signature_ok=False)
        raise ApiError("Bad signature", 401)
    try:
        payload = json.loads(raw.decode())
    except ValueError:
        raise ApiError("Bad JSON")
    invoice_id = stripe_gateway.webhook_invoice_id(payload)
    stripe_gateway.remember(payload, invoice_id)
    from . import payments

    obj = payload.get("data", {}).get("object", {})
    event_type = payload.get("type") or ""
    payments.event(invoice_id, "stripe", event_type or "webhook.stripe", obj.get("payment_status"), str(obj.get("id") or ""), int(obj.get("amount_total") or 0), obj.get("currency"), raw=raw.decode(errors="replace"))
    if event_type == "checkout.session.expired":
        execute("UPDATE invoices SET status='expired' WHERE id = ? AND status IN ('pending','underpaid')", (invoice_id,))
        return {"ok": True, "expired": True}
    if not stripe_gateway.is_success(payload):
        return {"ok": True, "ignored": True}
    invoice = one("SELECT * FROM invoices WHERE id = ?", (invoice_id,))
    if not invoice:
        raise ApiError("Invoice not found", 404)
    if invoice["status"] == "paid":
        return {"ok": True, "duplicate": True}
    try:
        paid = int(obj.get("amount_total") or 0)
    except (TypeError, ValueError):
        paid = 0
    currency = str(obj.get("currency") or "usd").lower()
    expected = int(invoice["amount_minor"] or invoice["amount_kop"]) if currency == invoice["currency"] else int(invoice["amount_kop"])
    if invoice["provider"] != "stripe" or paid < expected * 0.98:
        _mark_underpaid(invoice, paid)
        return {"ok": True, "underpaid": True}
    if paid > expected * 1.05:
        meta = _meta(invoice)
        meta["overpaid"] = True
        execute("UPDATE invoices SET meta = ? WHERE id = ?", (json.dumps(meta), invoice["id"]))
    billing.mark_invoice_paid(invoice["id"], None, {"provider": "stripe", "externalId": str(obj.get("id") or "")})
    return {"ok": True}


@misc_router.post("/api/webhooks/payments")
async def payments_webhook(request: Request):
    import os

    secret = os.environ.get("PAYMENT_WEBHOOK_SECRET")
    if not secret:
        raise ApiError("Webhook secret not configured", 503)
    raw = (await request.body()).decode()
    signature = request.headers.get("x-abyss-signature", "")
    if not signature or not safe_compare(hmac(secret, raw), signature):
        raise ApiError("Bad signature", 401)
    try:
        payload = json.loads(raw)
    except ValueError:
        raise ApiError("Bad JSON")
    if payload.get("event") != "invoice.paid":
        return {"ignored": True}
    invoice = None
    if payload.get("invoiceId"):
        invoice = one("SELECT * FROM invoices WHERE id = ?", (payload["invoiceId"],))
    elif payload.get("externalId"):
        invoice = one("SELECT * FROM invoices WHERE external_id = ?", (payload["externalId"],))
    if not invoice:
        raise ApiError("Invoice not found", 404)
    if invoice["status"] == "paid":
        return {"duplicate": True}
    paid = billing.mark_invoice_paid(invoice["id"], None, {"externalId": payload.get("externalId")})
    if not paid:
        raise ApiError("Cannot apply", 409)
    return {"ok": True}

api_router = APIRouter(prefix="/v1")


def _key_user(authorization: str = Header(default="")):
    import hashlib

    if not authorization.startswith("Bearer sk-abyss-"):
        raise ApiError("Authorization: Bearer sk-abyss-… required", 401, "api_key")
    digest = hashlib.sha256(authorization[7:].strip().encode()).hexdigest()
    key = one("SELECT * FROM apikeys WHERE hash = ? AND revoked = 0", (digest,))
    if not key:
        raise ApiError("Invalid API key", 401, "api_key")
    user = one("SELECT * FROM users WHERE id = ?", (key["user_id"],))
    if not user or user["status"] == "banned":
        raise ApiError("Account is banned", 403)
    user = sync_user_state(user)
    if not plans.plan_model_allowed(user["plan"]) and user["role"] != "admin":
        raise ApiError("API is available on Abyss and above", 403, "plan")
    execute("UPDATE apikeys SET last_used = ? WHERE id = ?", (now_iso(), key["id"]))
    return user


@api_router.get("/models")
def api_models(user=Depends(_key_user)):
    return {"object": "list", "data": [{"id": "abyss-1-black", "object": "model", "owned_by": "abyss"}, {"id": "abyss-1-code", "object": "model", "owned_by": "abyss"}]}


@api_router.post("/chat/completions")
async def api_chat(body: dict = Body(default_factory=dict), request: Request = None, user=Depends(_key_user), ip: Annotated[str, Depends(client_ip)] = ""):
    if not rate_limit("api:" + str(user["id"]), 60, 60):
        raise ApiError("Too many requests", 429)
    if get_bool("kill_switch"):
        raise ApiError(get_setting("maintenance_text"), 503)
    try:
        messages = [
            {"role": m.get("role"), "content": str(m.get("content") or "")[:12000]}
            for m in (body.get("messages") or [])[-30:]
            if m.get("role") in ("user", "assistant", "system") and m.get("content")
        ]
    except AttributeError:
        raise ApiError("messages must be a list", 400)
    if not messages:
        raise ApiError("messages is empty", 400)
    mode = body.get("mode") if body.get("mode") in llm.MODES else "black"
    try:
        max_out = min(4096, max(120, int(body.get("max_tokens") or 2048)))
    except (TypeError, ValueError):
        max_out = 2048
    estimate_text = " ".join(m["content"] for m in messages)
    estimate_in = llm.estimate_tokens(estimate_text)
    quota = token_status(user)
    if not quota["unlimited"]:
        if quota["remaining"] <= 150:
            raise ApiError("Monthly token limit reached", 402, "TOKEN_LIMIT")
        max_out = max(120, min(max_out, quota["remaining"] - estimate_in))
    reservation = reserve_credits(user, "flash", len(estimate_text), max_out, token_cap=None if quota["unlimited"] else quota["remaining"])
    if "error" in reservation:
        raise ApiError(reservation["error"], 402, "NO_CREDITS")
    full = [{"role": "system", "content": llm.MODES[mode]["sys"]}] + messages
    completion_id = "chatcmpl-" + secrets.token_hex(12)
    created = int(__import__("time").time())
    charged = {"done": False}
    uid = user["id"]

    def settle(in_tokens: int, out_tokens: int) -> None:
        if charged["done"]:
            return
        charged["done"] = True
        settle_usage(uid, "flash", max(1, in_tokens), 0, max(1, out_tokens), reservation["reservedMilli"], None, None, free=user["role"] == "admin")

    if not body.get("stream"):
        parts: list[str] = []
        try:
            result = llm.call_provider(full, mode, max_out, parts.append)
        except Exception:
            refund_reservation(uid, reservation["reservedMilli"])
            raise
        settle(result["in"], result["out"])
        return {
            "id": completion_id,
            "object": "chat.completion",
            "created": created,
            "model": "abyss-1-code" if mode == "code" else "abyss-1-black",
            "choices": [{"index": 0, "message": {"role": "assistant", "content": "".join(parts)}, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": result["in"], "completion_tokens": result["out"], "total_tokens": result["in"] + result["out"]},
        }

    async def generate():
        streamed: list[str] = []
        result: dict | None = None
        model_name = "abyss-1-code" if mode == "code" else "abyss-1-black"
        first = {"id": completion_id, "object": "chat.completion.chunk", "created": created, "model": model_name, "choices": [{"index": 0, "delta": {"role": "assistant", "content": ""}, "finish_reason": None}]}
        yield "data: " + json.dumps(first) + "\n\n"

        def call(on_delta):
            def inner(text: str) -> None:
                if text:
                    streamed.append(text)
                    on_delta(text)

            return llm.call_provider(full, mode, max_out, inner)

        try:
            async for kind, value in provider_events(call):
                if kind == "delta":
                    chunk = {"id": completion_id, "object": "chat.completion.chunk", "created": created, "model": model_name, "choices": [{"index": 0, "delta": {"content": value}, "finish_reason": None}]}
                    yield "data: " + json.dumps(chunk, ensure_ascii=False) + "\n\n"
                elif kind == "error":
                    yield "data: " + json.dumps({"error": {"message": getattr(value, "message", "provider error"), "type": getattr(value, "code", "error")}}) + "\n\n"
                else:
                    result = value
                    final = {"id": completion_id, "object": "chat.completion.chunk", "created": created, "model": model_name, "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}], "usage": {"prompt_tokens": value["in"], "completion_tokens": value["out"], "total_tokens": value["in"] + value["out"]}}
                    yield "data: " + json.dumps(final) + "\n\n"
            yield "data: [DONE]\n\n"
        finally:
            if result:
                settle(result["in"], result["out"])
            elif streamed:
                settle(estimate_in, llm.estimate_tokens("".join(streamed)))
            else:
                refund_reservation(uid, reservation["reservedMilli"])

    return StreamingResponse(generate(), media_type="text/event-stream; charset=utf-8", headers=SSE_HEADERS)


@api_router.get("/keys")
def keys_list(user=Depends(require_user)):
    rows = query("SELECT id, name, prefix, last_used, revoked, created_at FROM apikeys WHERE user_id = ? ORDER BY created_at DESC", (user["id"],))
    return {"keys": [dict(row) for row in rows], "api_enabled": plans.plan_model_allowed(user["plan"]) or user["role"] == "admin"}


@api_router.post("/keys")
def keys_create(body: dict = Body(default_factory=dict), user=Depends(require_user)):
    if not plans.plan_model_allowed(user["plan"]) and user["role"] != "admin":
        raise ApiError("API is available on Abyss and above", 403, "plan")
    if scalar("SELECT COUNT(*) FROM apikeys WHERE user_id = ? AND revoked = 0", (user["id"],)) >= 10:
        raise ApiError("Maximum of 10 active keys", 409)
    raw = "sk-abyss-" + secrets.token_hex(20)
    import hashlib

    key_id = "key_" + random_id(12)
    execute(
        "INSERT INTO apikeys (id, user_id, name, prefix, hash, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (key_id, user["id"], str(body.get("name") or "main")[:40], raw[:16], hashlib.sha256(raw.encode()).hexdigest(), now_iso()),
    )
    return {"id": key_id, "key": raw, "prefix": raw[:16]}


@api_router.delete("/keys/{key_id}")
def keys_revoke(key_id: str, user=Depends(require_user)):
    execute("UPDATE apikeys SET revoked = 1 WHERE id = ? AND user_id = ?", (key_id, user["id"]))
    return {"ok": True}


def billing_assert(user, estimate: int) -> None:
    from .pricing import price_settings

    if user["role"] == "admin":
        return
    settings = price_settings()
    from .pricing import token_rates

    rate = token_rates(settings, "flash")["output"]
    if user["credits_milli"] < estimate * rate + 50:
        raise ApiError("Out of credits. Top up to continue.", 402, "NO_CREDITS")


def billing_charge(user, in_tokens: int, out_tokens: int, _cost: float, ip: str, mode: str, model: str, tier: str = "flash") -> None:
    from .pricing import calc_cost_and_credits, price_settings

    if user["role"] == "admin":
        return
    cost_micros, credits_milli = calc_cost_and_credits(price_settings(), tier if tier in ("flash", "pro") else "flash", {"input": in_tokens, "cached": 0, "output": out_tokens})
    execute("UPDATE users SET credits_milli = MAX(0, credits_milli - ?) WHERE id = ?", (max(1, credits_milli), user["id"]))
    execute(
        "INSERT INTO usage_logs (id, user_id, model, prompt_tokens, completion_tokens, cost_micros, credits_milli, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (random_id(16), user["id"], model, in_tokens, out_tokens, cost_micros, max(1, credits_milli), now_iso()),
    )
