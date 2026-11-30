import numpy as np
import pytest
from app.services.acoustic_service import extract, read_wave, voiced_run


def test_synthetic_voice(wav):
    data = extract(wav(4), wav(5), None, -60)
    assert data["f0"] == pytest.approx(178, abs=1)
    assert len(data["mfcc"]) == 13 and np.isfinite(data["mfcc"]).all()
    assert data["snr"] == pytest.approx(42.1, abs=0.2)
    assert data["longest_voiced"] == pytest.approx(4)
    assert data["jitter"] >= 0 and data["shimmer"] >= 0 and np.isfinite(data["hnr"])


def test_silence_and_segment(wav):
    samples = read_wave(wav(4), 5)
    samples[16000:40000] = 0
    assert voiced_run(samples, -60) == pytest.approx(1.5)
    assert voiced_run(np.zeros(16000), -60) == 0


@pytest.mark.parametrize(("seconds", "amplitude"), [(2.9, 0.3), (5, 1)])
def test_rejects_bad_vowel(wav, seconds, amplitude):
    with pytest.raises(ValueError):
        extract(wav(4), wav(seconds, amplitude), None, -60)


def test_format(wav):
    with pytest.raises(ValueError):
        read_wave(wav(rate=8000), 7)


@pytest.mark.parametrize(("gap_frames", "expected"), [(8, 3), (9, 1.5)])
def test_vowel_dips(gap_frames, expected):
    voice = np.full(24000, 0.1)
    samples = np.concatenate((voice, np.zeros(gap_frames * 320), voice))
    assert voiced_run(samples, -60, max_gap_frames=8) == pytest.approx(expected)
