"""Start FastAPI + Next dev detached and wait until both answer.

Usage: python backend/scripts/serve.py
Logs:  .run/api.log, .run/web.log; PIDs: .run/pids.json
No blocking shell loops, no PowerShell.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RUN = ROOT / ".run"
API_PORT = int(os.environ.get("API_PORT", "8787"))
WEB_PORT = int(os.environ.get("WEB_PORT", "3000"))
API = f"http://127.0.0.1:{API_PORT}"
WEB = f"http://127.0.0.1:{WEB_PORT}"


def kill_port(port: int) -> None:
    out = subprocess.check_output(["netstat", "-ano"], text=True, errors="ignore")
    for line in out.splitlines():
        if f":{port}" in line and "LISTENING" in line.upper():
            subprocess.run(["taskkill", "/PID", line.split()[-1], "/T", "/F"], capture_output=True)


def wait(url: str, seconds: int = 60) -> None:
    deadline = time.time() + seconds
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1) as response:
                if response.status < 500:
                    return
        except Exception:
            time.sleep(0.2)
    raise RuntimeError(f"{url} did not start in {seconds}s")


def spawn(args: list[str], cwd: Path, log: Path) -> subprocess.Popen:
    stream = open(log, "w", encoding="utf-8")
    return subprocess.Popen(
        args,
        cwd=cwd,
        stdout=stream,
        stderr=subprocess.STDOUT,
        creationflags=getattr(subprocess, "DETACHED_PROCESS", 0),
    )


def main() -> int:
    RUN.mkdir(exist_ok=True)
    kill_port(API_PORT)
    kill_port(WEB_PORT)
    api = spawn([sys.executable, "backend/run.py"], ROOT, RUN / "api.log")
    web = spawn(["cmd.exe", "/c", f"npx next dev frontend -p {WEB_PORT}"], ROOT, RUN / "web.log")
    (RUN / "pids.json").write_text(json.dumps({"api": api.pid, "web": web.pid}), encoding="utf-8")
    try:
        wait(f"{API}/api/health")
        wait(f"{WEB}/")
    except Exception as exc:
        (RUN / "error.txt").write_text(str(exc), encoding="utf-8")
        print(f"FAIL: {exc}")
        return 1
    print(f"OK api={API} ui={WEB} pids={RUN / 'pids.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
