"""Crypto helpers compatible with the Next implementation (scrypt + sha256)."""

from __future__ import annotations

import hashlib
import hmac as hmaclib
import secrets


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16).hex()
    digest = hashlib.scrypt(password.encode(), salt=salt.encode(), n=2**14, r=8, p=1, dklen=64).hex()
    return f"scrypt${salt}${digest}"


def verify_password(password: str, stored: str | None) -> bool:
    if not stored:
        return False
    try:
        scheme, salt, expected = stored.split("$")
        if scheme != "scrypt" or not salt or not expected:
            return False
        candidate = hashlib.scrypt(password.encode(), salt=salt.encode(), n=2**14, r=8, p=1, dklen=64)
        return hmaclib.compare_digest(candidate.hex(), expected)
    except Exception:
        return False


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def random_token(num_bytes: int = 32) -> str:
    return secrets.token_urlsafe(num_bytes)


def hmac(secret: str, payload: str) -> str:
    return hmaclib.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()


def safe_compare(a: str, b: str) -> bool:
    return hmaclib.compare_digest(a.encode(), b.encode())
