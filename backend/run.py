"""Local FastAPI entrypoint. Run from repository root: python backend/run.py"""

from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

for line in (ROOT / ".env").read_text(encoding="utf-8", errors="replace").splitlines():
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))

os.environ.setdefault("PORT", "8787")

import uvicorn  # noqa: E402

uvicorn.run(
    "app.main:app",
    host=os.environ.get("HOST", "127.0.0.1"),
    port=int(os.environ["PORT"]),
    reload=os.environ.get("RELOAD", "0") == "1",
    app_dir=str(Path(__file__).resolve().parent),
)
