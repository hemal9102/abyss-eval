from __future__ import annotations

import json

from app.modern import llm
from app.modern.db import execute, one
from conftest import register


def _key(client) -> str:
    register(client)
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    execute("UPDATE users SET plan='abyss' WHERE id=?", (user["id"],))
    return client.post("/v1/keys", json={"name": "test"}).json()["key"]


def test_models_requires_key(client):
    assert client.get("/v1/models").status_code == 401
    assert client.get("/v1/models", headers={"Authorization": "Bearer sk-abyss-bad"}).status_code == 401


def test_keys_lifecycle(client):
    key = _key(client)
    assert key.startswith("sk-abyss-")
    assert client.get("/v1/keys").json()["keys"][0]["revoked"] == 0
    key_id = client.get("/v1/keys").json()["keys"][0]["id"]
    assert client.delete(f"/v1/keys/{key_id}").json() == {"ok": True}
    assert client.get("/v1/models", headers={"Authorization": f"Bearer {key}"}).status_code == 401


def test_models_list(client):
    key = _key(client)
    payload = client.get("/v1/models", headers={"Authorization": f"Bearer {key}"}).json()
    assert payload["data"][0]["id"] == "abyss-1-black"


def test_chat_completion_non_stream(client, monkeypatch):
    key = _key(client)
    monkeypatch.setattr(llm, "call_provider", lambda messages, mode, max_tokens, on_delta, model="flash": (on_delta("Готово") or {"in": 3, "out": 2, "model": "fake", "demo": True}))
    response = client.post(
        "/v1/chat/completions",
        headers={"Authorization": f"Bearer {key}"},
        json={"messages": [{"role": "user", "content": "Привет"}]},
    )
    assert response.status_code == 200
    assert response.json()["choices"][0]["message"]["content"] == "Готово"


def test_chat_completion_stream(client, monkeypatch):
    key = _key(client)

    def fake(messages, mode, max_tokens, on_delta, model="flash"):
        on_delta("А")
        on_delta("Б")
        return {"in": 2, "out": 2, "model": "fake", "demo": True}

    monkeypatch.setattr(llm, "call_provider", fake)
    response = client.post(
        "/v1/chat/completions",
        headers={"Authorization": f"Bearer {key}"},
        json={"messages": [{"role": "user", "content": "Привет"}], "stream": True},
    )
    events = [line for line in response.text.splitlines() if line.startswith("data:")]
    chunks = [json.loads(line[5:]) for line in events if line[5:].strip() != "[DONE]"]
    assert "".join(c.get("choices", [{}])[0].get("delta", {}).get("content", "") for c in chunks) == "АБ"
    assert events[-1] == "data: [DONE]"


def test_empty_messages(client):
    key = _key(client)
    assert client.post("/v1/chat/completions", headers={"Authorization": f"Bearer {key}"}, json={"messages": []}).status_code == 400


def test_api_token_quota_blocks(client):
    from app.modern.db import now_iso

    key = _key(client)
    user = one("SELECT * FROM users WHERE email='user@test.abyss'")
    execute(
        "INSERT INTO usage_logs (id, user_id, model, prompt_tokens, completion_tokens, created_at) VALUES ('api_full', ?, 'flash', 5000000, 0, ?)",
        (user["id"], now_iso()),
    )
    response = client.post(
        "/v1/chat/completions",
        headers={"Authorization": f"Bearer {key}"},
        json={"messages": [{"role": "user", "content": "Привет"}]},
    )
    assert response.status_code == 402
    assert response.json()["code"] == "TOKEN_LIMIT"
