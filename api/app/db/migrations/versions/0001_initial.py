"""Initial PostgreSQL schema, shared with the MVP model snapshot."""

from alembic import op

revision = "0001"
down_revision = None


def upgrade():
    op.execute("""CREATE TABLE users (
        id UUID PRIMARY KEY, name TEXT NOT NULL, ui_language VARCHAR(16) NOT NULL DEFAULT 'en',
        tts_enabled BOOLEAN NOT NULL DEFAULT TRUE, custom_dictionary_json JSONB NOT NULL DEFAULT '[]',
        is_demo BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())""")
    op.execute("""CREATE TABLE user_baselines (
        user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        sample_count INT NOT NULL DEFAULT 0, f0_mean DOUBLE PRECISION, f0_std DOUBLE PRECISION,
        jitter_mean DOUBLE PRECISION, jitter_std DOUBLE PRECISION, shimmer_mean DOUBLE PRECISION,
        shimmer_std DOUBLE PRECISION, hnr_mean DOUBLE PRECISION, hnr_std DOUBLE PRECISION,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())""")
    op.execute("""CREATE TABLE checkins (
        id UUID PRIMARY KEY, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), is_healthy_onboarding BOOLEAN NOT NULL DEFAULT FALSE,
        transcript_clean TEXT NOT NULL, ui_summary TEXT NOT NULL, structured_json JSONB NOT NULL,
        acoustic_features_json JSONB, snr_db DOUBLE PRECISION, acoustic_quality VARCHAR(16) NOT NULL DEFAULT 'ok',
        symptom_score DOUBLE PRECISION NOT NULL, acoustic_score DOUBLE PRECISION,
        drift_score DOUBLE PRECISION NOT NULL DEFAULT 0, risk_score DOUBLE PRECISION NOT NULL,
        tier VARCHAR(16) NOT NULL CHECK (tier IN ('GREEN','AMBER','RED')),
        red_flag_triggered BOOLEAN NOT NULL DEFAULT FALSE)""")
    op.execute(
        "CREATE INDEX idx_checkins_user_created ON checkins (user_id, created_at DESC)"
    )


def downgrade():
    for table in ("checkins", "user_baselines", "users"):
        op.drop_table(table)
