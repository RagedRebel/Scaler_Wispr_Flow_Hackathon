from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Language = Literal["en", "hi", "kn", "ta", "te", "mr", "bn"]
Term = Annotated[str, Field(min_length=1, max_length=100)]
Terms = Annotated[list[Term], Field(max_length=60)]
Flag = Literal["blood in cough", "chest pain"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Preferences(Strict):
    ui_language: Language = "en"
    tts_enabled: bool = True
    custom_dictionary_json: Terms = []


class Registration(Preferences):
    consent: Literal[True]


class Intake(Strict):
    symptoms: Terms
    onset_date: date | None
    duration_days: int | None = Field(ge=0, le=36500)
    severity: int = Field(ge=0, le=10)
    medications: Terms
    red_flags: list[Flag] = Field(max_length=2)
    confidence: float = Field(ge=0, le=1)
    ui_summary: str = Field(min_length=1, max_length=600)


class Edits(Strict):
    onset_date: date | None = None
    severity: int | None = Field(default=None, ge=0, le=10)
    symptoms: Terms | None = None
    medications: Terms | None = None
    red_flags: list[Flag] | None = None

    @field_validator("onset_date")
    @classmethod
    def past_date(cls, value):
        from app.services.fusion_service import today

        if value and value > today():
            raise ValueError("Choose today or an earlier date.")
        return value
