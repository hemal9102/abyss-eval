"""Pydantic request models. Response shapes intentionally mirror the legacy API."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class RegisterIn(BaseModel):
    email: str = ""
    password: str = ""
    name: str = ""
    ref: str = ""
    intent: str = "user"
    source: str = "landing"
    lang: str = "en"
    currency: str = ""
    utm_source: str = ""
    utm_medium: str = ""
    utm_campaign: str = ""
    terms: bool = False
    website: bool = False
    next: str = ""


class LoginIn(BaseModel):
    email: str = ""
    password: str = ""


class EventIn(BaseModel):
    kind: str = "visit"
    meta: str = ""


class LeadIn(BaseModel):
    name: str = ""
    contact: str = ""
    source: str = "landing"
    interest: str = ""


class ChatMessageIn(BaseModel):
    role: str
    content: str


class DemoChatIn(BaseModel):
    message: str = ""
    history: list[ChatMessageIn] | None = None
    mode: str = "black"


class ChatStreamIn(BaseModel):
    message: str = ""
    mode: str = "black"
    chat_id: int | None = None
    chatId: str | None = None
    preset: str = "dark"
    model: str = "flash"


class ChatPatchIn(BaseModel):
    title: str = ""


class CheckoutIn(BaseModel):
    plan_id: str = ""
    offerId: str = ""
    promo: str = ""
    use_balance: bool = False
    provider: str = "crypto"
    currency: str = ""
    network: str = ""


class KeyIn(BaseModel):
    name: str = "main"


class ProfileIn(BaseModel):
    name: str = ""
    tg: str = ""


class PasswordIn(BaseModel):
    old: str = ""
    new: str = ""


class AdminUserPatch(BaseModel):
    plan_id: str | None = None
    balance: int | None = None
    quota: int | None = None
    banned: bool | None = None
    role: str | None = None
    reset_password: bool | None = None


class AdminLeadPatch(BaseModel):
    status: str | None = None
    note: str | None = None
    interest: str | None = None
    contact: str | None = None
    name: str | None = None


class AdminLeadCreate(BaseModel):
    name: str = ""
    contact: str = ""
    source: str = "manual"
    interest: str = ""
    note: str = ""


class PromoIn(BaseModel):
    code: str = ""
    percent: int = 10
    max_uses: int = 100
    days: int = 30


class PromoPatch(BaseModel):
    active: bool | None = None


class TaskIn(BaseModel):
    title: str = ""
    desc: str = ""
    lane: str = "growth"
    prio: str = "P1"


class TaskPatch(BaseModel):
    title: str | None = None
    desc: str | None = None
    lane: str | None = None
    status: str | None = None
    prio: str | None = None


class ContentIn(BaseModel):
    day: str = ""
    platform: str = "Telegram"
    title: str = ""
    hook: str = ""


class ContentPatch(BaseModel):
    status: str | None = None
    title: str | None = None
    hook: str | None = None
    platform: str | None = None
    day: str | None = None


class PlanPatch(BaseModel):
    name: str | None = None
    price: int | None = None
    tokens: int | None = None
    period_days: int | None = None
    api: int | None = None
    badge: str | None = None
    active: int | None = None
    sort: int | None = None
    features: list[str] | None = None


class BroadcastIn(BaseModel):
    text: str = ""


class ApiMessage(BaseModel):
    role: str
    content: str


class ApiChatIn(BaseModel):
    messages: list[ApiMessage] = Field(default_factory=list)
    mode: str = "black"
    max_tokens: int = 2048
    stream: bool = False


class AnyPatch(BaseModel):
    model_config = {"extra": "allow"}

    def as_dict(self) -> dict[str, Any]:
        return dict(self.model_dump(exclude_none=True))
