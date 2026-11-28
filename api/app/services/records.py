import json
from datetime import UTC, datetime, time, timedelta

from app.config import NOTICE, cipher
from app.models.entities import Baseline, Checkin
from app.services.fusion_service import FEATURES, INDIA, baseline_stats, score, today
from sqlalchemy import func, select


def seal(value):
    return cipher().encrypt(json.dumps(value, allow_nan=False).encode()).decode()


def unseal(value, ttl=None):
    return json.loads(cipher().decrypt(value.encode(), ttl=ttl))


def ordered(db, uid):
    return list(
        db.scalars(
            select(Checkin)
            .where(Checkin.user_id == uid)
            .order_by(Checkin.created_at, Checkin.id)
        )
    )


def recalculate(db, user):
    """Replay in timestamp order so historical corrections also update later persistence decisions."""
    samples, risks = [], []
    baseline = db.get(Baseline, user.id)
    if baseline is None:
        baseline = Baseline(user_id=user.id)
        db.add(baseline)
    for row in ordered(db, user.id):
        features = (
            unseal(row.acoustic_features_json["sealed"])
            if row.acoustic_features_json
            else None
        )
        values = score(row.structured_json, features, samples, risks)
        for key, value in values.items():
            setattr(row, key, value)
        if (
            len(samples) < 3
            and row.is_healthy_onboarding
            and row.acoustic_quality == "ok"
            and not row.red_flag_triggered
        ):
            samples.append(features)
        risks.append(row.risk_score)
    baseline.sample_count = len(samples)
    stats = baseline_stats(samples) if samples else {}
    for key in FEATURES:
        center, std = stats.get(key, (None, None))
        setattr(baseline, key + "_mean", center)
        setattr(baseline, key + "_std", std)
    return baseline.sample_count


def create_record(db, user, intake, features, healthy, **kwargs):
    data = intake.model_dump(mode="json")
    row = Checkin(
        user_id=user.id,
        transcript_clean="",
        structured_json=data,
        ui_summary=data["ui_summary"],
        acoustic_features_json={"sealed": seal(features)} if features else None,
        snr_db=features["snr"] if features else None,
        is_healthy_onboarding=healthy,
        risk_score=0,
        symptom_score=0,
        tier="GREEN",
        **kwargs,
    )
    db.add(row)
    db.flush()
    return row


def public(row, progress):
    return {
        "checkin_id": str(row.id),
        "created_at": row.created_at,
        "structured_json": row.structured_json,
        "ui_summary": row.ui_summary,
        "red_flag_triggered": row.red_flag_triggered,
        "is_healthy_onboarding": row.is_healthy_onboarding,
        "acoustic_quality": row.acoustic_quality,
        "snr_db": row.snr_db,
        "risk_score": row.risk_score,
        "tier": row.tier,
        "scores": {
            key: getattr(row, key)
            for key in ("symptom_score", "acoustic_score", "drift_score", "risk_score")
        },
        "baseline_progress": progress,
    }


def history(db, user, days):
    end_day = today()
    if user.is_demo:
        latest = db.scalar(select(func.max(Checkin.created_at)).where(Checkin.user_id == user.id))
        if latest:
            stamp = latest if latest.tzinfo else latest.replace(tzinfo=UTC)
            end_day = stamp.astimezone(INDIA).date()
    since = datetime.combine(end_day - timedelta(days=days - 1), time.min, INDIA)
    rows = list(
        db.scalars(
            select(Checkin)
            .where(Checkin.user_id == user.id, Checkin.created_at >= since)
            .order_by(Checkin.created_at, Checkin.id)
        )
    )
    baseline = db.get(Baseline, user.id)
    count = baseline.sample_count if baseline else 0
    earlier = db.scalar(
        select(func.count())
        .select_from(Checkin)
        .where(
            Checkin.user_id == user.id,
            Checkin.created_at < since,
            Checkin.is_healthy_onboarding.is_(True),
            Checkin.acoustic_quality == "ok",
            Checkin.red_flag_triggered.is_(False),
        )
    )
    progress = min(3, earlier or 0)
    entries = []
    daily = {}
    for row in rows:
        building = progress < 3
        if (
            building
            and row.is_healthy_onboarding
            and row.acoustic_quality == "ok"
            and not row.red_flag_triggered
        ):
            progress += 1
        entries.append({**public(row, progress), "baseline_building": building})
        stamp = row.created_at
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=UTC)
        daily[stamp.astimezone(INDIA).date().isoformat()] = {
            "risk": row.risk_score,
            "drift": row.drift_score
            if not building and row.acoustic_quality == "ok"
            else None,
        }
    series = [
        {
            "date": (since.date() + timedelta(days=i)).isoformat(),
            **daily.get(
                (since.date() + timedelta(days=i)).isoformat(),
                {"risk": None, "drift": None},
            ),
        }
        for i in range(days)
    ]
    return {
        "baseline_status": count,
        "checkins": entries,
        "daily": series,
        "doctor_card": {**entries[-1], "daily": series, "notice": NOTICE}
        if entries
        else None,
    }
