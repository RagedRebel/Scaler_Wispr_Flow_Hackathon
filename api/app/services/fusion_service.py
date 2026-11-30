from datetime import datetime, timedelta, timezone
from statistics import mean, pstdev

INDIA = timezone(timedelta(hours=5, minutes=30))
FEATURES = ("f0", "jitter", "shimmer", "hnr")
MIN_SPEECH_SNR = 12
RED_RISK_THRESHOLD = 0.65


def short_speech(features):
    duration = features.get("longest_voiced") if features else None
    return duration is not None and duration < 2


def today():
    return datetime.now(INDIA).date()


def clip(value):
    return min(1.0, max(0.0, value))


def symptom_score(severity, duration_days):
    return min(1, 0.6 * severity / 10 + 0.4 * min(duration_days or 0, 7) / 7)


def acoustic_score(features):
    return mean(
        (
            clip(features["jitter"] / 1.04),
            clip(features["shimmer"] / 3.81),
            clip((20 - features["hnr"]) / 20),
        )
    )


def baseline_stats(samples):
    return {
        key: (mean(s[key] for s in samples), pstdev(s[key] for s in samples))
        for key in FEATURES
    }


def baseline_drift(features, stats):
    distances = []
    for key, (center, std) in stats.items():
        delta = abs(features[key] - center)
        scale = max(std, 0.05 * center)
        if scale == 0 and delta:
            return 1.0
        distances.append(delta / scale if scale else 0.0)
    return clip(mean(distances))


def score(intake, features, samples, previous):
    symptom = symptom_score(intake["severity"], intake["duration_days"])
    good = (
        features is not None
        and features["snr"] >= MIN_SPEECH_SNR
        and all(features.get(k) is not None for k in FEATURES)
    )
    acoustic = acoustic_score(features) if good else None
    drift = 0.0
    risk = symptom
    if good and len(samples) >= 3:
        drift = baseline_drift(features, baseline_stats(samples))
        risk = 0.5 * symptom + 0.3 * acoustic + 0.2 * drift
    flag = bool(set(intake["red_flags"]) & {"blood in cough", "chest pain"})
    if short_speech(features) and features["snr"] >= MIN_SPEECH_SNR:
        flag = True
    tier = "GREEN"
    if flag or risk > RED_RISK_THRESHOLD:
        tier = "RED"
    elif 0.35 <= risk <= 0.65 and any(0.35 <= p <= 0.65 for p in previous[-2:]):
        tier = "AMBER"
    return {
        "symptom_score": symptom,
        "acoustic_score": acoustic,
        "drift_score": drift,
        "risk_score": risk,
        "tier": tier,
        "red_flag_triggered": flag,
        "acoustic_quality": "ok" if good else "low",
    }
