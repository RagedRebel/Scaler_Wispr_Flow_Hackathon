"""Correct historical overrides caused solely by low-SNR speech."""

from alembic import op

revision = "0002"
down_revision = "0001"


def upgrade():
    # Low-SNR samples never enter a baseline. Their risk and later scores stay valid.
    op.execute("""
        WITH history AS (
            SELECT id, lag(risk_score) OVER w AS prev1,
                       lag(risk_score, 2) OVER w AS prev2
            FROM checkins
            WINDOW w AS (PARTITION BY user_id ORDER BY created_at, id)
        )
        UPDATE checkins AS c
        SET red_flag_triggered = false,
            tier = CASE WHEN c.risk_score > 0.65 THEN 'RED'
                        WHEN c.risk_score BETWEEN 0.35 AND 0.65
                         AND (h.prev1 BETWEEN 0.35 AND 0.65 OR h.prev2 BETWEEN 0.35 AND 0.65)
                        THEN 'AMBER' ELSE 'GREEN' END
        FROM history AS h
        WHERE h.id = c.id AND c.red_flag_triggered AND c.snr_db < 12
          AND c.structured_json->'red_flags' = '[]'::jsonb
    """)


def downgrade():
    # This is a data correction with no schema change.
    pass
