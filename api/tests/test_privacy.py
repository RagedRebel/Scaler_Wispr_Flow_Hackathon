import builtins
import io
import json
import tempfile
from datetime import timedelta
from uuid import uuid4

import pytest
from app.config import NOTICE
from app.models.entities import Baseline, Checkin, User
from app.services.fusion_service import today
from app.services.records import unseal
from sqlalchemy import select


def multipart(fields):
    return {k: (None, str(v)) for k, v in fields.items()}


@pytest.mark.parametrize(("snr", "text", "reasons", "retake"), [
    (3, "सीने में दर्द नहीं है।", [], True),
    (3, "chest pain", ["chest pain"], True),
    (12, "no symptoms", ["short_speech"], False),
    (12, "chest pain for 7 days 10/10", ["chest pain", "high_risk_score", "short_speech"], False),
])
def test_guidance_reasons(service, monkeypatch, snr, text, reasons, retake):
    client, uid, _ = service
    monkeypatch.setattr("app.services.acoustic_service.extract",
                        lambda *_: {"snr": snr, "longest_voiced": 1})
    fields = multipart({"user_id": uid, "transcript_clean": text})
    fields["speech_pcm"] = ("speech.wav", b"sample", "audio/wav")
    result = client.post("/api/checkins/analyze", files=fields).json()
    history = client.get("/api/users/" + uid + "/history").json()
    for entry in [result, history["doctor_card"]]:
        assert entry["tier"] == ("RED" if reasons else "GREEN")
        assert entry["red_reasons"] == reasons
        assert entry["retake_speech"] == retake


def test_no_raw_audio_or_transcript_writes(service, wav, monkeypatch):
    from app.services.acoustic_service import warmup

    warmup()
    client, uid, sessions = service
    fields = multipart(
        {
            "user_id": uid,
            "transcript_clean": "Private spoken words. Dry cough for two days 4/10.",
            "noise_floor_dbfs": -60,
            "is_healthy_onboarding": "true",
        }
    )
    fields.update(
        speech_pcm=("speech.wav", wav(18).read(), "audio/wav"),
        vowel_pcm=("ah.wav", wav().read(), "audio/wav"),
    )
    writes = []
    for target in (io, builtins):
        original = target.open

        def guarded(path, mode="r", *args, original=original, **kwargs):
            if isinstance(mode, str) and any(c in mode for c in "wax+"):
                writes.append(str(path))
            return original(path, mode, *args, **kwargs)

        monkeypatch.setattr(target, "open", guarded)

    def forbidden(*args, **kwargs):
        pytest.fail("Audio reached a spool or a temporary file")

    for name in ("SpooledTemporaryFile", "TemporaryFile", "NamedTemporaryFile"):
        monkeypatch.setattr(tempfile, name, forbidden)
    result = client.post("/api/checkins/analyze", files=fields)
    assert result.status_code == 200, result.text
    assert not writes
    with sessions() as db:
        row = db.scalars(select(Checkin)).one()
        assert row.transcript_clean == ""
        assert "Private spoken" not in json.dumps(row.structured_json)
        assert list(row.acoustic_features_json) == ["sealed"]
        decoded = unseal(row.acoustic_features_json["sealed"])
        assert set(decoded) == {
            "mfcc",
            "f0",
            "jitter",
            "shimmer",
            "hnr",
            "snr",
            "longest_voiced",
        }


def test_repair_and_patch_without_intake(service, monkeypatch):
    client, uid, _ = service
    key = str(uuid4())
    fields = {
        "user_id": uid,
        "checkin_id": key,
        "transcript_clean": "chest pain",
        "force_invalid": "true",
    }
    repaired = client.post("/api/checkins/analyze", files=multipart(fields)).json()
    assert repaired["needs_form"]
    manual = {
        "onset_date": str(today()),
        "symptoms": ["chest pain"],
        "severity": 1,
        "medications": [],
        "red_flags": ["chest pain"],
    }
    fields.update(
        manual_json=json.dumps(manual), feature_ticket=repaired["feature_ticket"]
    )
    response = client.post("/api/checkins/analyze", files=multipart(fields))
    assert response.status_code == 200, response.text
    assert response.json()["tier"] == "RED"

    def fail(*args, **kwargs):
        pytest.fail("PATCH reran intake")

    monkeypatch.setattr("app.services.llm_service.structure", fail)
    patched = client.patch(
        "/api/checkins/" + key,
        json={"onset_date": str(today() - timedelta(days=3)), "severity": 4},
    ).json()
    assert patched["structured_json"]["duration_days"] == 3
    assert patched["risk_score"] == pytest.approx(0.24 + 0.4 * 3 / 7)
    assert (
        client.post("/api/checkins/analyze", files=multipart(fields)).json()[
            "checkin_id"
        ]
        == key
    )
    assert len(client.get("/api/users/" + uid + "/history").json()["checkins"]) == 1


def test_demo_history_erasure_and_isolation(service):
    client, _, sessions = service
    identity = client.post("/api/users?demo=true", json={"consent": True}).json()
    uid = identity["id"]
    path = "/api/users/" + uid
    assert client.get(path + "/history").status_code == 403
    assert client.delete(path + "/data").status_code == 403
    client.headers["Authorization"] = "Bearer " + identity["token"]
    history = client.get(path + "/history").json()
    assert len(history["daily"]) == len(history["checkins"]) == 14
    assert [r["is_healthy_onboarding"] for r in history["checkins"]] == [True] * 3 + [
        False
    ] * 11
    assert {r["tier"] for r in history["checkins"]} == {"GREEN", "AMBER", "RED"}
    assert (
        history["baseline_status"] == 3 and history["doctor_card"]["notice"] == NOTICE
    )
    assert [r["baseline_progress"] for r in history["checkins"][:4]] == [1, 2, 3, 3]
    assert [r["baseline_building"] for r in history["checkins"][:4]] == [
        True,
        True,
        True,
        False,
    ]
    assert history["daily"][2]["drift"] is None
    assert history["daily"][3]["drift"] is not None
    assert client.delete(path + "/data").json() == {"deleted": True}
    from uuid import UUID

    with sessions() as db:
        assert db.get(User, UUID(uid)) is None and db.get(Baseline, UUID(uid)) is None
        assert not db.scalars(select(Checkin).where(Checkin.user_id == UUID(uid))).all()


def test_noise_gate_and_consent(service):
    client, uid, _ = service
    assert client.post("/api/users", json={"consent": False}).status_code == 422
    fields = multipart(
        {"user_id": uid, "transcript_clean": "cough", "noise_floor_dbfs": -39}
    )
    assert client.post("/api/checkins/analyze", files=fields).status_code == 422


def test_public_demo_keeps_sample_fortnight_after_midnight(service, monkeypatch):
    from app.config import DEMO_ID
    from app.db.seed import populate

    client, _, sessions = service
    with sessions.begin() as db:
        user = User(id=DEMO_ID, name="Demo", is_demo=True)
        db.add(user)
        db.flush()
        populate(db, user)
    tomorrow = today() + timedelta(days=1)
    monkeypatch.setattr("app.services.records.today", lambda: tomorrow)
    history = client.get(f"/api/users/{DEMO_ID}/history").json()
    assert len(history["checkins"]) == 14
    assert all(day["risk"] is not None for day in history["daily"])


def test_buffers_are_wiped_and_closed_when_processing_fails(monkeypatch):
    import asyncio

    from app.services import multipart as reader
    from starlette.requests import Request

    released = []

    class ObservedBuffer(io.BytesIO):
        def close(self):
            if not self.closed:
                released.append(all(byte == 0 for byte in self.getvalue()))
            super().close()

    monkeypatch.setattr(reader, "BytesIO", ObservedBuffer)

    async def exercise():
        payload = b'--test\r\nContent-Disposition: form-data; name="speech_pcm"\r\n\r\nPCM sentinel\r\n--test--\r\n'

        async def receive():
            return {"type": "http.request", "body": payload, "more_body": False}

        request = Request(
            {
                "type": "http",
                "headers": [(b"content-type", b"multipart/form-data; boundary=test")],
            },
            receive,
        )
        with pytest.raises(RuntimeError):
            async with reader.memory_parts(request) as fields:
                assert fields["speech_pcm"].getvalue() == b"PCM sentinel"
                raise RuntimeError("processing interrupted")

    asyncio.run(exercise())
    assert released == [True]
