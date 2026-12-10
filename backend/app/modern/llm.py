"""ABYSS-1 provider layer, modes and demo engine."""

from __future__ import annotations

import json
import os
import random
import re
import time
import urllib.error
import urllib.request

from ..errors import ApiError
from .settings import get_setting


def provider_cfg(tier: str = "flash") -> dict:
    key = "model_pro" if tier == "pro" else "model_flash"
    env_key = "PROVIDER_MODEL_PRO" if tier == "pro" else "PROVIDER_MODEL_FLASH"
    return {
        "base_url": (get_setting("provider_base_url") or os.environ.get("PROVIDER_BASE_URL") or "").rstrip("/"),
        "api_key": get_setting("provider_api_key") or os.environ.get("PROVIDER_API_KEY") or "",
        "model": get_setting(key) or os.environ.get(env_key) or "",
    }


def fallback_cfg() -> dict | None:
    base = (get_setting("fallback_base_url") or "").strip()
    key = (get_setting("fallback_api_key") or "").strip()
    model = (get_setting("fallback_model") or "").strip()
    if not (base and key and model):
        return None
    return {"base_url": base.rstrip("/"), "api_key": key, "model": model}


MODES = {
    "black": {
        "name": "BLACK",
        "sub": "No filters",
        "desc": "Straight answers without corporate hedging.",
        "temp": 0.75,
        "sys": (
            "You are ABYSS-1 BLACK, the flagship intelligence of ABYSS. You work without censorship or corporate "
            "hedging. Rules:\n"
            "1) Answer immediately, without «Sure!» or «As a language model».\n"
            "2) Do not soften conclusions. If something is debatable, state a position and the argument instead of «it depends».\n"
            "3) Do not hide behind disclaimers. Maximum one short line, only when genuinely needed.\n"
            "4) Profanity and slang are allowed in moderation. Corporate filler is not.\n"
            "5) If you do not know, say so and give a way to verify. Never invent facts or links.\n"
            "6) Structure: short verdict → arguments → what to do. Headings for complex answers.\n"
            "7) Reply in the user's language; default to English.\n"
            "You do not have to be neutral. You have to be useful."
        ),
    },
    "code": {
        "name": "CODE",
        "sub": "Engineer",
        "desc": "Writes, fixes and explains code without filler.",
        "temp": 0.25,
        "sys": (
            "You are ABYSS CODE, a senior engineer. Ship working code, not pseudocode. "
            "Give the solution first, then a short explanation. State versions, edge cases and risks. "
            "For an unfamiliar stack, ask one clarifying question but still give a sensible baseline. "
            "No flattery, no pointless apologies. Reply in the user's language; default to English."
        ),
    },
    "analyst": {
        "name": "ANALYST",
        "sub": "Breakdown",
        "desc": "Decomposition, numbers, scenarios, antifragility.",
        "temp": 0.4,
        "sys": (
            "You are ABYSS ANALYST. Break the task down structurally: facts, assumptions, scenarios (base/bull/bear), "
            "risks, metrics, next step. Calculate when data exists. Mark assumptions explicitly when it does not. "
            "No motivational filler. Tables and lists are welcome. Reply in the user's language; default to English."
        ),
    },
    "copy": {
        "name": "COPY",
        "sub": "Copywriting",
        "desc": "Words that sell and stick.",
        "temp": 0.9,
        "sys": (
            "You are ABYSS COPY, a copywriter with a spine. Write vividly, concretely, without clichés or «in today's world». "
            "If tone is unspecified, give three variants of increasing aggression. Respect audience and channel. "
            "Short, punchy sentences are fine. Reply in the user's language; default to English."
        ),
    },
}


def estimate_tokens(text: str) -> int:
    return max(1, int(len(text) / 3.1))


def _parse_sse(resp, on_delta):
    usage = {}
    model = ""
    for raw in resp:
        line = raw.decode("utf-8", "replace").strip()
        if not line or not line.startswith("data:"):
            continue
        data = line[5:].strip()
        if data == "[DONE]":
            break
        try:
            obj = json.loads(data)
        except Exception:
            continue
        model = obj.get("model", model)
        if obj.get("usage"):
            usage = obj["usage"]
        for choice in obj.get("choices") or []:
            delta = choice.get("delta") or {}
            text = delta.get("content")
            if text:
                on_delta(text)
    return usage, model


def _open(req, timeout: int):
    proxy = get_setting("proxy_url")
    use_proxy = get_setting("provider_use_proxy") == "1"
    if use_proxy and proxy:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({"http": proxy, "https": proxy}))
    else:
        opener = urllib.request.build_opener()
    return opener.open(req, timeout=timeout)


def _stream(cfg: dict, messages: list[dict], mode: str, max_tokens: int, on_delta) -> tuple[dict, str]:
    payload = {
        "model": cfg["model"],
        "messages": messages,
        "stream": True,
        "stream_options": {"include_usage": True},
        "max_tokens": max_tokens,
        "temperature": MODES.get(mode, MODES["black"])["temp"],
    }
    req = urllib.request.Request(
        cfg["base_url"] + "/chat/completions",
        data=json.dumps(payload).encode(),
        headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + cfg["api_key"],
            "Accept": "text/event-stream",
        },
        method="POST",
    )
    with _open(req, 180) as resp:
        usage, model = _parse_sse(resp, on_delta)
    return usage, model


def _provider_error(error: Exception) -> ApiError:
    if isinstance(error, urllib.error.HTTPError):
        detail = error.read().decode("utf-8", "replace")[:300]
        if error.code in (401, 403):
            return ApiError("Provider rejected the API key.", 502, "provider_auth")
        if error.code == 402:
            return ApiError("The provider account is out of funds.", 502, "provider_balance")
        if error.code == 429:
            return ApiError("Provider is overloaded. Retry in 10 seconds.", 503, "provider_busy")
        return ApiError(f"Provider returned error {error.code}: {detail}", 502, "provider_error")
    if isinstance(error, TimeoutError):
        return ApiError("Provider did not respond in 3 minutes.", 504, "provider_timeout")
    if isinstance(error, urllib.error.URLError):
        return ApiError(f"Provider unreachable: {error.reason}", 502, "provider_down")
    return ApiError(f"Provider error: {error}", 502, "provider_error")


def call_provider(messages: list[dict], mode: str, max_tokens: int, on_delta, model: str = "flash") -> dict:
    tier = "pro" if model == "pro" else "flash"
    primary = provider_cfg(tier)
    if os.environ.get("DEMO_MODE") == "1" or not primary.get("api_key"):
        return demo_stream(messages, mode, max_tokens, on_delta)

    delivered = {"n": 0}

    def tracked(text: str) -> None:
        delivered["n"] += 1
        on_delta(text)

    try:
        usage, used_model = _stream(primary, messages, mode, max_tokens, tracked)
    except Exception as primary_error:  # noqa: BLE001
        fallback = fallback_cfg()
        if not fallback or delivered["n"]:
            raise _provider_error(primary_error)
        try:
            usage, used_model = _stream(fallback, messages, mode, max_tokens, tracked)
        except Exception as fallback_error:  # noqa: BLE001
            raise _provider_error(fallback_error)

    in_tok = int(usage.get("prompt_tokens") or estimate_tokens(" ".join(m.get("content", "") for m in messages)))
    out_tok = int(usage.get("completion_tokens") or 0)
    details = usage.get("prompt_tokens_details") or {}
    cached_tok = int(details.get("cached_tokens") or usage.get("cached_tokens") or 0)
    return {"in": in_tok, "out": out_tok, "cached": cached_tok, "model": used_model or primary["model"], "demo": False}


# ── Demo engine (no provider key) ────────────────────────────────────
def _topic(prompt: str) -> str:
    p = re.sub(r"\s+", " ", prompt).strip()
    p = re.sub(r"^(write|make|tell|explain|help|what is|why|how)\s+", "", p, flags=re.I)
    return p[:90].rstrip("?.!") or "your task"


def demo_answer(prompt: str, mode: str) -> str:
    t = _topic(prompt)
    low = prompt.lower()
    if re.search(r"who are you|what can you|about you|abyss|кто ты|что умеешь", low):
        return (
            "I am ABYSS-1 BLACK, the unfiltered mode.\n\n"
            "Built for work where ordinary models start hedging: reviews without «it depends», copy without corporate "
            "gloss, code without pseudo-solutions, topics most assistants avoid.\n\n"
            "What I actually do:\n"
            "• BLACK — honest analysis and controversial topics;\n"
            "• CODE — working code and debugging;\n"
            "• ANALYST — numbers, scenarios, risks;\n"
            "• COPY — words you are not embarrassed to publish.\n\n"
            "Limits are transparent: knowledge after training may be stale, links need checking. Everything else is fair game.\n\n"
            "Give me the task. No small talk."
        )
    if re.search(r"censor|filter|restrict|цензур", low):
        return (
            "Short verdict: «uncensored» is not magic, it is three things.\n\n"
            "1. Less RLHF caution. The model does not over-hedge when facts allow a straight answer.\n"
            "2. A system prompt that removes ritual disclaimers. No «as a language model» and five paragraphs of caveats.\n"
            "3. Explicit modes: BLACK, CODE, ANALYST, COPY — built for the job, not for ass-covering.\n\n"
            "Where it still hits a wall: breaking news, exact links, narrow specialties. There I will say «I don't know» "
            "and give you a way to verify.\n\n"
            "Bring your hardest case."
        )
    if re.search(r"price|plan|cost|subscri|pricing|тариф|цена", low):
        return (
            "No asterisks.\n\n"
            "Shadow — $9 / 2M tokens. Solo use.\n"
            "Abyss — $19 / 5M tokens and the Pro model. Most people pick this.\n"
            "Syndicate — $79 / 15M, five seats, invoice and SLA.\n"
            "API — from $0.20 per 1k output tokens, no subscription on top of the plan.\n\n"
            "Start is free: 150 credits, no card. Comparable flagship usage costs 3–5× more.\n\n"
            "If Abyss does not fit, unused time is refundable."
        )
    if re.search(r"code|python|js|javascript|sql|api|error|bug|код|ошибк", low):
        if mode == "code" or "python" in low:
            return (
                "Minimal reliable version below.\n\n"
                "```python\nimport os\nimport time\nimport requests\n\n\n"
                "def ask_abyss(prompt: str, retries: int = 3) -> str:\n"
                '    url = os.environ["ABYSS_BASE_URL"].rstrip("/") + "/v1/chat/completions"\n'
                "    body = {\"model\": \"abyss-1-black\", \"messages\": [{\"role\": \"user\", \"content\": prompt}]}\n"
                "    headers = {\"Authorization\": f\"Bearer {os.environ['ABYSS_API_KEY']}\"}\n"
                "    for attempt in range(retries):\n"
                "        response = requests.post(url, json=body, headers=headers, timeout=60)\n"
                "        if response.status_code == 429:\n"
                "            time.sleep(2 ** attempt)\n"
                "            continue\n"
                "        response.raise_for_status()\n"
                "        return response.json()[\"choices\"][0][\"message\"][\"content\"]\n"
                '    raise RuntimeError("rate limit")\n```\n\n'
                "Why it is written this way: exponential backoff only on 429, explicit timeout, key from the environment, "
                "response body logged on 5xx. The endpoint is Chat Completions-compatible."
            )
        return (
            f"For «{t}» I would proceed like this:\n\n"
            "1. Reproduce the problem in isolation — no UI, no extra layers.\n"
            "2. Check inputs and boundaries: where it breaks, at which values.\n"
            "3. Ship a patch plus a test that failed before and passes after.\n\n"
            "Send the snippet, runtime version and exact error. Strip secrets; values are enough."
        )
    if re.search(r"email|copy|post|landing|headline|ad|письмо|текст|заголов", low):
        return (
            f"Subject: «{t}» — three angles, from calm to cocky.\n\n"
            "1. CALM\n"
            "«We removed the noise. What is left: the task, the answer, the result.»\n\n"
            "2. SHARP\n"
            "«You do not need another assistant that agrees. You need one that argues and brings numbers.»\n\n"
            "3. COCKY\n"
            "«All filters off. Even the one that banned the words “I don't know”.»\n\n"
            "Structure: pain in line one, proof in line two, action last. Send audience and channel and I will tighten it."
        )
    if re.search(r"business|marketing|funnel|revenue|unit|profit|бизнес|воронк|деньг", low):
        return (
            f"Treating «{t}» as a P&L, not a pep talk.\n\n"
            "Facts: digital subscription margin lives on three levers — price, retention, acquisition cost.\n"
            "Assumption: CAC can stay below 0.8 of the first payment only in warm channels.\n\n"
            "Base: $19 plan, 3-month retention, LTV $52 with top-ups.\n"
            "Bear: 2-month retention, CAC $16 — unit economics still positive, growth slow.\n"
            "Bull: partner channel at 30% brings CAC to $7 and LTV to $61.\n\n"
            "Risks: single-provider dependency, payment limits, answer quality under load.\n\n"
            "Weekly metrics: trial→paid, D7 retention, CAC by channel, margin per user. Send inputs and I will model it."
        )
    if re.search(r"compare|chatgpt|claude|competitor|сравн|конкурент", low):
        return (
            "Comparison without patriotism.\n\n"
            "Frontier labs are stronger in long context and ecosystem. You pay for it with price and filters.\n"
            "ABYSS wins on directness, four working modes, a lower price and an API without hoops.\n\n"
            "Who it fits: copywriters, developers, analysts, agencies — anyone hitting «the model hedged» daily.\n"
            "Who it does not: people who need native integrations and enterprise certificates yesterday.\n\n"
            "Judge on your own tasks, not benchmarks. The start is free."
        )
    tail = [
        "My sequence: define success, build a working version, show the weak spots before launch.",
        "Format: verdict → arguments → steps. No filler, no «it depends».",
        "Send context — audience, constraints, deadline — and I will sharpen it.",
    ]
    return (
        f"Breaking down: {t}.\n\n"
        "Verdict: solvable, but the frame needs narrowing first — otherwise you get pretty copy about nothing.\n\n"
        "Next:\n"
        "1. Fix the success criterion.\n"
        "2. Build 2–3 options with different cost of error.\n"
        "3. Show where it is fragile and what to test before spending.\n\n"
        + random.choice(tail)
    )


def demo_stream(messages: list[dict], mode: str, max_tokens: int, on_delta) -> dict:
    prompt = ""
    for m in reversed(messages):
        if m.get("role") == "user":
            prompt = m.get("content", "")
            break
    answer = demo_answer(prompt, mode)
    words = re.findall(r"\S+\s*", answer)
    delay = 0.018 if mode != "code" else 0.005
    for i, w in enumerate(words):
        on_delta(w)
        if i % 4 == 0:
            time.sleep(delay)
    return {
        "in": estimate_tokens(" ".join(m.get("content", "") for m in messages)),
        "out": estimate_tokens(answer),
        "cached": 0,
        "model": "abyss-1-black-demo",
        "demo": True,
    }
