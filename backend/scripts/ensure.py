"""Гарантирует схему БД; код 1 — база пустая (нужен seed). Usage: python backend/scripts/ensure.py"""

from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.stdout.reconfigure(encoding="utf-8")
for line in (ROOT / ".env").read_text(encoding="utf-8", errors="replace").splitlines():
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())

sys.path.insert(0, str(ROOT / "backend"))
from app.modern import db as mdb  # noqa: E402

try:
    mdb.init_db()
    users = mdb.scalar("SELECT COUNT(*) FROM users")
except Exception as exc:  # noqa: BLE001
    print("БД недоступна:", exc)
    raise SystemExit(2)
print("Пользователей:", users)
raise SystemExit(0 if users else 1)
