from __future__ import annotations

from app.modern import llm
from app.modern.db import one
from app.modern.settings import get_setting, set_setting


def test_provider_defaults_are_empty(client):
    assert get_setting("provider_base_url") == ""
    assert get_setting("proxy_url") == ""
    assert get_setting("provider_use_proxy") == "0"  # disabled by the test fixture
    cfg = llm.provider_cfg()
    assert cfg["base_url"] == ""
    assert cfg["model"] == ""


def test_provider_uses_admin_settings(client):
    set_setting("provider_base_url", "https://example.test/v1")
    set_setting("provider_api_key", "secret-key")
    cfg = llm.provider_cfg()
    assert cfg["base_url"] == "https://example.test/v1"
    assert cfg["api_key"] == "secret-key"


def test_proxy_toggle_controls_opener(client, monkeypatch):
    calls = []

    class Opener:
        def open(self, req, timeout):
            calls.append(timeout)
            return object()

    def build(handler=None):
        calls.append(handler)
        return Opener()

    monkeypatch.setattr(llm.urllib.request, "build_opener", build)
    set_setting("provider_use_proxy", "0")
    llm._open(object(), 5)
    assert calls[0] is None

    calls.clear()
    set_setting("proxy_url", "http://127.0.0.1:3128")
    set_setting("provider_use_proxy", "1")
    llm._open(object(), 5)
    assert isinstance(calls[0], llm.urllib.request.ProxyHandler)


def test_model_names_are_configurable(client):
    set_setting("model_flash", "my-flash")
    assert one("SELECT value FROM settings WHERE key='model_flash'")["value"] == "my-flash"
