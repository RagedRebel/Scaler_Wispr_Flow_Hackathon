import os
from functools import lru_cache
from pathlib import Path
from uuid import UUID

from cryptography.fernet import Fernet
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str = "postgresql+psycopg://svara@localhost:5432/svara"
    sarvam_api_key: str = ""
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"
    llm_base_url: str = "https://api.openai.com/v1"
    mock_external_apis: bool = False
    feature_key: str = ""
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    @field_validator("database_url")
    @classmethod
    def _use_psycopg3(cls, value: str) -> str:
        # Hosts like Render provide postgres:// or postgresql:// URLs, which
        # SQLAlchemy maps to psycopg2. Only psycopg (v3) is installed.
        value = value.strip()
        for prefix in ("postgres://", "postgresql://", "postgresql+psycopg2://"):
            if value.startswith(prefix):
                return "postgresql+psycopg://" + value[len(prefix):]
        return value

    @property
    def speech_mock(self):
        return self.mock_external_apis or not self.sarvam_api_key

    @property
    def llm_mock(self):
        return self.mock_external_apis or not self.llm_api_key


settings = Settings()
DEMO_ID = UUID("00000000-0000-4000-8000-000000000014")
NOTICE = "Early-warning tracker only—not a medical diagnosis."


@lru_cache
def cipher() -> Fernet:
    if settings.feature_key:
        return Fernet(settings.feature_key.encode())
    path = Path(".state/feature.key")
    path.parent.mkdir(exist_ok=True)
    if not path.exists():
        try:
            with open(path, "xb", opener=lambda p, f: os.open(p, f, 0o600)) as key:
                key.write(Fernet.generate_key())
        except FileExistsError:
            pass
    return Fernet(path.read_bytes())
