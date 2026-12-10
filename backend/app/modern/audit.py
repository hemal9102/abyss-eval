"""Audit log on the v2 schema."""

from __future__ import annotations

import json

from .db import execute, now_iso, random_id


def audit(action: str, user_id: str | None = None, entity: str | None = None, entity_id: str | None = None, meta=None, ip: str | None = None) -> None:
    execute(
        "INSERT INTO audit_log (id, user_id, action, entity, entity_id, meta, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        ("aud_" + random_id(14), user_id, action, entity, entity_id, json.dumps(meta, ensure_ascii=False) if meta else None, ip, now_iso()),
    )
