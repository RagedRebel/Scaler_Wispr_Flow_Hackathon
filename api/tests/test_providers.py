import asyncio
import json

import httpx
import pytest
from app.config import settings
from app.routers import speech
from app.services import llm_service


@pytest.mark.parametrize(("text", "expected"), [
    ("I don't have any chest pain.", []),
    ("No chest pain or blood in my cough.", []),
    ("सीने में दर्द नहीं है और खाँसी में खून नहीं है।", []),
    ("I had no chest pain yesterday, but today I have chest pain.", ["chest pain"]),
    ("No chest pain but I coughed up blood.", ["blood in cough"]),
])
def test_flag_negation(text, expected):
    assert llm_service.flags(text) == expected
    assert llm_service.flags(text, ["chest pain"]) == expected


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


def test_sarvam_without_llm(service, monkeypatch, wav):
    client, _, _ = service
    monkeypatch.setattr(settings, "mock_external_apis", False)
    monkeypatch.setattr(settings, "sarvam_api_key", "server-only")
    monkeypatch.setattr(settings, "llm_api_key", "")
    grant = client.post("/api/speech/session").json()
    assert not grant["mock"] and settings.llm_mock
    assert "server-only" not in str(grant)
    audio = wav(seconds=1).read()
    assert client.post("/api/speech/transcribe", content=audio).status_code == 401

    def provider(request):
        assert request.url == "https://api.sarvam.ai/speech-to-text"
        assert request.headers["api-subscription-key"] == "server-only"
        for part in (audio, b"keyterms", b"Dolo-650", b"saaras:v4"):
            assert part in request.content
        return httpx.Response(200, json={"transcript": "A short test."})

    mock_http(monkeypatch, speech, provider)
    reply = client.post(
        "/api/speech/transcribe",
        content=audio,
        headers={"Authorization": "Bearer " + grant["token"]},
    )
    assert reply.json() == {"text": "A short test."}


def test_rejected_llm_key_preserves_review(service, monkeypatch):
    client, uid, _ = service
    monkeypatch.setattr(settings, "mock_external_apis", False)
    monkeypatch.setattr(settings, "llm_api_key", "invalid")
    mock_http(monkeypatch, llm_service, lambda req: httpx.Response(401))
    result = client.post(
        "/api/checkins/analyze",
        files={
            "user_id": (None, uid),
            "transcript_clean": (None, "Synthetic check-in."),
        },
    )
    assert result.status_code == 200
    assert result.json()["needs_form"] and result.json()["feature_ticket"]


def test_stream_relays_partial_and_final(service, monkeypatch):
    client, _, _ = service
    monkeypatch.setattr(settings, "mock_external_apis", False)
    monkeypatch.setattr(settings, "sarvam_api_key", "server-only")
    grant = client.post("/api/speech/session").json()
    sent = []

    class Provider:
        async def __aenter__(self):
            self.events = asyncio.Queue()
            return self

        async def __aexit__(self, *args):
            pass

        async def send(self, raw):
            event = json.loads(raw)
            sent.append(event)
            if event["event"] == "audio_input":
                await self.events.put(
                    {"event": "transcript.partial", "text": "A short"}
                )
            if event["event"] == "speech_end":
                await self.events.put(
                    {"event": "transcript.final", "text": "A short test."}
                )

        async def __aiter__(self):
            while True:
                yield json.dumps(await self.events.get())

    def connect(url, **options):
        assert url.startswith("wss://api.sarvam.ai/speech-to-text-realtime/ws?")
        assert options["additional_headers"]["api-subscription-key"] == "server-only"
        return Provider()

    monkeypatch.setattr(speech, "connect", connect)
    with client.websocket_connect("/api/speech/stream") as ws:
        ws.send_text(grant["token"])
        assert ws.receive_json() == {"ready": True}
        ws.send_bytes(bytes(3200))
        assert ws.receive_json() == {"text": "A short", "final": False}
        ws.send_text("finish")
        assert ws.receive_json() == {"text": "A short test.", "final": True}
    assert [event["event"] for event in sent] == [
        "speech_start",
        "audio_input",
        "speech_end",
    ]
