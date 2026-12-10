"""Send queued notifications. Cron: every 5 minutes. Usage: .venv/bin/python backend/scripts/notifications.py"""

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

from app.modern import notify  # noqa: E402

if __name__ == "__main__":
    print(notify.flush(100))
