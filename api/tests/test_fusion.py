import pytest
from app.services.fusion_service import (
    acoustic_score,
    baseline_drift,
    baseline_stats,
    score,
    symptom_score,
)

F = {
    "f0": 160,
    "jitter": 0.52,
    "shimmer": 1.905,
    "hnr": 10,
    "snr": 12,
    "longest_voiced": 2,
}
I = {"severity": 5, "duration_days": 7, "red_flags": []}


def test_components_and_std_floor():
    assert symptom_score(10, 70) == 1
    assert symptom_score(5, 7) == pytest.approx(0.7)
    assert acoustic_score(F) == pytest.approx(0.5)
    assert acoustic_score(
        {**F, "jitter": 50, "shimmer": -1, "hnr": 40}
    ) == pytest.approx(1 / 3)
    assert baseline_drift({**F, "f0": 164}, baseline_stats([F] * 3)) == pytest.approx(
        0.125
    )
    assert baseline_drift({**F, "f0": 1600}, baseline_stats([F] * 3)) == 1


def test_modes():
    assert score(I, F, [F] * 3, [])["risk_score"] == pytest.approx(
        0.5 * 0.7 + 0.3 * 0.5
    )
    for n in (0, 1, 2):
        s = score(I, F, [F] * n, [])
        assert s["risk_score"] == pytest.approx(0.7) and s["drift_score"] == 0
    for f in (None, {**F, "snr": 11.999}):
        s = score(I, f, [F] * 3, [])
        assert s["acoustic_score"] is None and s["risk_score"] == pytest.approx(0.7)
        assert s["acoustic_quality"] == "low"


@pytest.mark.parametrize(
    ("risk", "last", "tier"),
    [
        (0.3499, [0.5, 0.5], "GREEN"),
        (0.35, [], "GREEN"),
        (0.35, [0.35], "AMBER"),
        (0.65, [0.65, 0], "AMBER"),
        (0.6501, [], "RED"),
        (0.5, [0.4, 0.1, 0.1], "GREEN"),
        (0.5, [0.8, 0.1], "GREEN"),
    ],
)
def test_tier_boundaries(monkeypatch, risk, last, tier):
    monkeypatch.setattr("app.services.fusion_service.symptom_score", lambda *_: risk)
    assert score(I, None, [], last)["tier"] == tier


@pytest.mark.parametrize(
    ("flags", "duration", "snr", "tier"),
    [(["chest pain"], 4, 3, "RED"), (["blood in cough"], 3, 3, "RED"),
     ([], 1.999, 12, "RED"), ([], 1.999, 11.999, "GREEN"), ([], 2, 12, "GREEN")],
)
def test_override(flags, duration, snr, tier):
    s = score(
        {"severity": 0, "duration_days": 0, "red_flags": flags},
        {**F, "snr": snr, "longest_voiced": duration},
        [],
        [],
    )
    assert s["tier"] == tier and s["red_flag_triggered"] == (tier == "RED")
