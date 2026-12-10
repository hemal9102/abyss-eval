"""Stop servers started by serve.py. Usage: python backend/scripts/stop.py"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PIDS = ROOT / ".run" / "pids.json"


def main() -> int:
    if not PIDS.exists():
        print("not running")
        return 0
    data = json.loads(PIDS.read_text(encoding="utf-8"))
    for pid in data.values():
        subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True)
    PIDS.unlink(missing_ok=True)
    print("stopped")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
