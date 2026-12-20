import sys, pathlib, hashlib
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent))
import pytest
from gateway_injection import GatewayNotConfigured, execute_injection
from main import run_pipeline

def test_unconfigured_gateway_sends_nothing(monkeypatch):
    monkeypatch.delenv("REDA_GATEWAY_URL", raising=False)
    monkeypatch.delenv("REDA_GATEWAY_TOKEN", raising=False)
    with pytest.raises(GatewayNotConfigured):
        execute_injection({"signature_hash": "abc"})

def test_real_post_returns_actual_status_and_hash():
    class Resp:
        status_code = 201
        content = b'{"ok":true}'
    seen = {}
    def fake_post(url, json, timeout, headers):
        seen.update(url=url, payload=json, auth=headers["Authorization"])
        return Resp()
    out = execute_injection({"signature_hash": "abc"}, token="t",
                            url="https://example.invalid/hook", _post=fake_post)
    assert out["http_status"] == 201
    assert out["response_sha256"] == hashlib.sha256(b'{"ok":true}').hexdigest()
    assert seen["auth"] == "Bearer t"
    dry = run_pipeline(100.0, 2.8, "TEST_PROTOCOL")
    assert dry["status"] == "DRY_RUN" and dry["submitted"] is False
    assert len(dry["signature_hash"]) == 64
