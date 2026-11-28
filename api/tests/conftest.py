import io
import wave

import numpy as np
import pytest
from app.config import cipher, settings
from app.db.session import database
from app.main import app
from app.models.entities import Base
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool


@pytest.fixture
def wav():
    def make(seconds=5, amplitude=0.18, rate=16000):
        values = (
            amplitude
            * 32767
            * np.sin(2 * np.pi * 178 * np.arange(int(seconds * rate)) / rate)
        ).astype("<i2")
        buf = io.BytesIO()
        with wave.open(buf, "wb") as out:
            out.setparams((1, 2, rate, 0, "NONE", "not compressed"))
            out.writeframes(values.tobytes())
        buf.seek(0)
        return buf

    return make


@pytest.fixture
def service(monkeypatch):
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    event.listen(
        engine, "connect", lambda conn, _: conn.execute("PRAGMA foreign_keys=ON")
    )
    Base.metadata.create_all(engine)
    sessions = sessionmaker(engine, expire_on_commit=False)

    def db():
        with sessions() as s:
            yield s

    app.dependency_overrides[database] = db
    monkeypatch.setattr(settings, "mock_external_apis", True)
    monkeypatch.setattr(settings, "feature_key", Fernet.generate_key().decode())
    cipher.cache_clear()
    client = TestClient(app)
    identity = client.post("/api/users", json={"consent": True}).json()
    client.headers["Authorization"] = "Bearer " + identity["token"]
    yield client, identity["id"], sessions
    client.close()
    app.dependency_overrides.clear()
    cipher.cache_clear()
    engine.dispose()
