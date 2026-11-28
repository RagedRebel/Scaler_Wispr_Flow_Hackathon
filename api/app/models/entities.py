from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    Uuid,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def now():
    return datetime.now(UTC)


class Base(DeclarativeBase):
    pass


document = JSON().with_variant(JSONB(), "postgresql")


class User(Base):
    __tablename__ = "users"
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(Text)
    ui_language: Mapped[str] = mapped_column(
        String(16), default="en", server_default="en"
    )
    tts_enabled: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=text("true")
    )
    custom_dictionary_json: Mapped[list] = mapped_column(
        document, default=list, server_default="[]"
    )
    is_demo: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("false")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now, server_default=text("CURRENT_TIMESTAMP")
    )


class Baseline(Base):
    __tablename__ = "user_baselines"
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    sample_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    f0_mean: Mapped[float | None]
    f0_std: Mapped[float | None]
    jitter_mean: Mapped[float | None]
    jitter_std: Mapped[float | None]
    shimmer_mean: Mapped[float | None]
    shimmer_std: Mapped[float | None]
    hnr_mean: Mapped[float | None]
    hnr_std: Mapped[float | None]
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=now,
        onupdate=now,
        server_default=text("CURRENT_TIMESTAMP"),
    )


class Checkin(Base):
    __tablename__ = "checkins"
    __table_args__ = (
        CheckConstraint("tier IN ('GREEN','AMBER','RED')", name="tier_check"),
        Index("idx_checkins_user_created", "user_id", text("created_at DESC")),
    )
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now, server_default=text("CURRENT_TIMESTAMP")
    )
    is_healthy_onboarding: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("false")
    )
    transcript_clean: Mapped[str] = mapped_column(Text, default="")
    ui_summary: Mapped[str] = mapped_column(Text)
    structured_json: Mapped[dict] = mapped_column(document)
    acoustic_features_json: Mapped[dict | None] = mapped_column(document)
    snr_db: Mapped[float | None]
    acoustic_quality: Mapped[str] = mapped_column(
        String(16), default="ok", server_default="ok"
    )
    symptom_score: Mapped[float]
    acoustic_score: Mapped[float | None]
    drift_score: Mapped[float] = mapped_column(default=0.0, server_default="0")
    risk_score: Mapped[float]
    tier: Mapped[str] = mapped_column(String(16))
    red_flag_triggered: Mapped[bool] = mapped_column(
        default=False, server_default=text("false")
    )
