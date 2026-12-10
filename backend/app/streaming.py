"""SSE helpers around the synchronous provider client."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncGenerator
from typing import Any, Callable


def sse(payload: dict[str, Any]) -> str:
    return "data: " + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n\n"


async def provider_events(
    call: Callable[[Callable[[str], None]], dict[str, Any]],
) -> AsyncGenerator[tuple[str, Any], None]:
    """Run a blocking provider call in a worker thread and emit deltas.

    Yields ("delta", text), then ("result", result) or ("error", exception).
    """
    queue: asyncio.Queue[tuple[str, Any]] = asyncio.Queue()
    loop = asyncio.get_running_loop()

    def on_delta(text: str) -> None:
        loop.call_soon_threadsafe(queue.put_nowait, ("delta", text))

    def worker() -> None:
        try:
            result = call(on_delta)
            loop.call_soon_threadsafe(queue.put_nowait, ("result", result))
        except Exception as exc:  # noqa: BLE001 - forwarded to the stream
            loop.call_soon_threadsafe(queue.put_nowait, ("error", exc))

    task = asyncio.create_task(asyncio.to_thread(worker))
    try:
        while True:
            kind, value = await queue.get()
            yield kind, value
            if kind in ("result", "error"):
                break
    finally:
        await task


SSE_HEADERS = {
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
}
