"""ABYSS FastAPI backend. The Next app is the UI, this service owns data and API."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.encoders import jsonable_encoder
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse

from .errors import ApiError, api_error_handler
from .modern import db as modern_db
from .modern.routers import auth_router, billing_router, bot_router, chat_router, misc_router, api_router, share_router


@asynccontextmanager
async def lifespan(_: FastAPI):
    modern_db.init_db()
    yield


app = FastAPI(
    title="ABYSS API",
    version="2.0.0",
    description="ABYSS backend: auth, streaming chat, credits, subscriptions, partners, bot and admin API.",
    lifespan=lifespan,
)

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
}


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    for key, value in SECURITY_HEADERS.items():
        response.headers.setdefault(key, value)
    if request.url.path.startswith(("/api/", "/v1/")):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin for origin in {os.environ.get("APP_URL", "").rstrip("/"), "http://localhost:3000", "http://127.0.0.1:3000"} if origin],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "x-bot-secret", "x-abyss-signature", "stripe-signature", "x-nowpayments-sig"],
)
app.add_exception_handler(ApiError, api_error_handler)


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, exc: RequestValidationError):
    return JSONResponse({"error": "Invalid request", "code": "validation", "detail": jsonable_encoder(exc.errors())}, status_code=422)


app.include_router(misc_router)
app.include_router(auth_router)
app.include_router(chat_router)
app.include_router(billing_router)
app.include_router(share_router)
app.include_router(bot_router)
app.include_router(api_router)


@app.get("/", include_in_schema=False)
def root():
    return RedirectResponse(os.environ.get("APP_URL") or "http://localhost:3000")
