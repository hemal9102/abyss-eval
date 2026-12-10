from __future__ import annotations

import json

from app.modern import llm
from app.modern.db import execute, one, query, scalar
from conftest import register


def _fake(messages, mode, max_tokens, on_delta, model="flash"):
    on_delta("**РћС‚РІРµС‚**")
    on_delta(" РёР· С‚РµСЃС‚Р°.")
    return {"in": 11, "out": 4, "model": "fake", "demo": True}


def _stream(client, text="РџСЂРёРІРµС‚"):
    response = client.post("/api/chat", json={"message": text, "preset": "code", "model": "flash"})
    events = [json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:")]
    return response, events


def test_chat_stream_persists_and_charges(client, monkeypatch):
    register(client)
    monkeypatch.setattr(llm, "call_provider", _fake)
    response, events = _stream(client)
    assert response.status_code == 200
    assert events[0]["type"] == "meta"
    assert "".join(e["text"] for e in events if e["type"] == "delta") == "**РћС‚РІРµС‚** РёР· С‚РµСЃС‚Р°."
    done = [e for e in events if e["type"] == "done"][0]
    assert done["balance"] < 150000
    chat_id = events[0]["chatId"]
    messages = query("SELECT role, content FROM messages WHERE chat_id=? ORDER BY created_at", (chat_id,))
    assert [m["role"] for m in messages] == ["user", "assistant"]
    assert scalar("SELECT COUNT(*) FROM usage_logs") == 1


def test_chat_rename_and_delete(client):
    register(client)
    from unittest.mock import patch

    with patch.object(llm, "call_provider", _fake):
        _, events = _stream(client)
    chat_id = events[0]["chatId"]
    assert client.patch(f"/api/chats/{chat_id}", json={"title": "РќРѕРІРѕРµ"}).status_code == 200
    assert one("SELECT title FROM chats WHERE id=?", (chat_id,))["title"] == "РќРѕРІРѕРµ"
    assert client.delete(f"/api/chats/{chat_id}").json() == {"ok": True}
    assert one("SELECT id FROM chats WHERE id=?", (chat_id,)) is None


def test_chat_ownership(client):
    register(client, email="one@test.abyss")
    from unittest.mock import patch

    with patch.object(llm, "call_provider", _fake):
        _, events = _stream(client)
    chat_id = events[0]["chatId"]
    client.post("/api/auth/logout")
    register(client, email="two@test.abyss")
    assert client.patch(f"/api/chats/{chat_id}", json={"title": "X"}).status_code == 404


def test_chat_requires_auth(client):
    assert client.post("/api/chat", json={"message": "РџСЂРёРІРµС‚"}).status_code == 401


def test_chat_rejects_empty(client):
    register(client)
    assert client.post("/api/chat", json={"message": " "}).status_code == 400


def test_chat_quota_exhausted(client):
    register(client)
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    from app.modern.money import msk_date

    execute("UPDATE users SET credits_milli=0, free_date=? WHERE id=?", (msk_date(), user["id"]))
    response = client.post("/api/chat", json={"message": "РџСЂРёРІРµС‚"})
    assert response.status_code == 402
    assert response.json()["code"] == "NO_CREDITS"


def test_chat_uses_provider_usage_not_estimate(client, monkeypatch):
    register(client)

    def fake(messages, mode, max_tokens, on_delta, model="flash"):
        on_delta("ok")
        return {"in": 1234, "out": 567, "cached": 10, "model": "internal-id"}

    monkeypatch.setattr(llm, "call_provider", fake)
    _, events = _stream(client)
    row = one("SELECT prompt_tokens, completion_tokens, cached_tokens FROM usage_logs")
    assert row["prompt_tokens"] == 1234
    assert row["completion_tokens"] == 567
    done = [e for e in events if e["type"] == "done"][0]
    assert done["promptTokens"] == 1234
    assert done["completionTokens"] == 567
    assert done["tokensRemaining"] < done["tokensLimit"]


def test_chat_token_limit_blocks(client):
    from app.modern.db import execute, now_iso

    register(client)
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    execute(
        "INSERT INTO usage_logs (id, user_id, model, prompt_tokens, completion_tokens, created_at) VALUES ('u_full', ?, 'flash', 600000, 400001, ?)",
        (user["id"], now_iso()),
    )
    response = client.post("/api/chat", json={"message": "Привет"})
    assert response.status_code == 402
    assert response.json()["code"] == "TOKEN_LIMIT"


def test_chat_token_limit_caps_max_output(client):
    from app.modern.db import execute, now_iso

    register(client)
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    execute(
        "INSERT INTO usage_logs (id, user_id, model, prompt_tokens, completion_tokens, created_at) VALUES ('u_near', ?, 'flash', 999000, 0, ?)",
        (user["id"], now_iso()),
    )
    response, events = _stream(client)
    meta = events[0]
    assert meta["type"] == "meta"
    assert meta["tokensRemaining"] == 1000
    assert meta["maxOutput"] <= 1000


def test_old_usage_is_outside_month_window(client, monkeypatch):
    from app.modern.db import execute

    register(client)
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    execute(
        "INSERT INTO usage_logs (id, user_id, model, prompt_tokens, completion_tokens, created_at) VALUES ('u_old', ?, 'flash', 9000000, 0, '2020-01-15T00:00:00Z')",
        (user["id"],),
    )
    monkeypatch.setattr(llm, "call_provider", _fake)
    response, events = _stream(client)
    assert response.status_code == 200
    assert events[0]["type"] == "meta"


def test_chat_provider_error_refunds(client, monkeypatch):
    register(client)
    monkeypatch.setattr(llm, "call_provider", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("down")))
    response, events = _stream(client)
    assert [e for e in events if e["type"] == "error"]
    assert events[-1] == {"type": "refunded"}
    user = one("SELECT credits_milli FROM users WHERE email='user@test.abyss'")
    assert user["credits_milli"] == 150000
    assert scalar("SELECT COUNT(*) FROM messages") == 0
