"""Бэкап Postgres через pg_dump. Usage: python scripts/backup.py"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
for line in (ROOT / ".env").read_text(encoding="utf-8", errors="replace").splitlines():
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())

URL = os.environ.get("DATABASE_URL")
if not URL:
    raise SystemExit("Нужен DATABASE_URL в .env")
binary = os.environ.get("PG_DUMP") or shutil.which("pg_dump") or r"C:\Program Files\PostgreSQL\18\bin\pg_dump.exe"
target_dir = ROOT / "backups"
target_dir.mkdir(exist_ok=True)
stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
target = target_dir / f"abyss-{stamp}.dump"
subprocess.run([binary, "--format=custom", "--no-owner", "--file", str(target), URL], check=True)
print("Бэкап:", target, f"{target.stat().st_size / 1024 / 1024:.2f} МБ")
