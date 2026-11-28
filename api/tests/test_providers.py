import asyncio
import json

import httpx
import pytest
from app.config import settings
from app.services import llm_service, wispr_service


def mock_http(monkeypatch, module, handler):
    client = httpx.AsyncClient
    monkeypatch.setattr(
        module.httpx,
        "AsyncClient",
        lambda **kwargs: client(transport=httpx.MockTransport(handler), **kwargs),
    )


@pytest.mark.parametrize("repair_succeeds", [True, False])
def test_one_schema_repair(monkeypatch, repair_succeeds):
    calls = []
    valid = {
        "symptoms": ["cough"],
        "onset_date": None,
        "duration_days": None,
        "severity": 2,
        "medications": [],
        "red_flags": [],
        "confidence": 0.5,
        "ui_summary": "खांसी दर्ज हुई।",
    }

    def provider(request):
        calls.append(request)
        content = (
            json.dumps(valid) if len(calls) == 2 and repair_succeeds else "{invalid"
        )
        return httpx.Response(
            200, json={"choices": [{"message": {"content": content}}]}
        )

    monkeypatch.setattr(settings, "wispr_api_key", "unit-test")
    monkeypatch.setattr(settings, "llm_api_key", "unit-test")
    monkeypatch.setattr(settings, "mock_external_apis", False)
    mock_http(monkeypatch, llm_service, provider)
    result = asyncio.run(llm_service.structure("cough and chest pain", "hi", []))
    assert len(calls) == 2
    if repair_succeeds:
        assert (
            result.red_flags == ["chest pain"]
            and result.ui_summary == valid["ui_summary"]
        )
    else:
        assert result is None


def test_live_token_scoping(monkeypatch):
    def provider(request):
        data = json.loads(request.content)
        assert data == {"client_id": "private-profile", "duration_secs": 120}
        return httpx.Response(
            200, json={"access_token": "client-only", "expires_in": 120}
        )

    mock_http(monkeypatch, wispr_service, provider)
    result = asyncio.run(
        wispr_service.mint_token(
            api_key="server-only",
            mock=False,
            user_id="private-profile",
            dictionary=["local word"],
        )
    )
    assert result["token"] == "client-only" and not result["mock"]
    assert "local word" in result["dictionary"] and "server-only" not in str(result)
