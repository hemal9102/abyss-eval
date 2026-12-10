"""Run the test suite with a hard timeout and terminal-friendly output.

Usage:
  python backend/scripts/run_tests.py            # unit + integration, no e2e
  python backend/scripts/run_tests.py --e2e      # only browser e2e
  python backend/scripts/run_tests.py --all      # everything
  python backend/scripts/run_tests.py --cov      # with coverage
"""

from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def main() -> int:
    args = set(sys.argv[1:])
    target = "backend/tests"
    marker: list[str] = []
    cov: list[str] = []
    if "--e2e" in args:
        target = "backend/tests/e2e"
        marker = ["-m", "e2e"]
    elif "--all" not in args:
        marker = ["-m", "not e2e"]
    if "--cov" in args:
        cov = ["--cov=backend/app", "--cov-report=term-missing"]
    cmd = [sys.executable, "-m", "pytest", target, "-q", "--tb=short", *marker, *cov]
    started = time.time()
    proc = subprocess.Popen(cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        out, _ = proc.communicate(timeout=600)
    except subprocess.TimeoutExpired:
        proc.kill()
        out, _ = proc.communicate()
        print(out)
        print(f"TIMEOUT after {time.time() - started:.0f}s")
        return 124
    print(out)
    print(f"exit={proc.returncode} time={time.time() - started:.1f}s")
    return proc.returncode or 0


if __name__ == "__main__":
    raise SystemExit(main())
