"""ABYSS FastAPI application package."""

from __future__ import annotations

import sys
from pathlib import Path

# The legacy core/billing/llm/seed modules live in the repository root.
ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
