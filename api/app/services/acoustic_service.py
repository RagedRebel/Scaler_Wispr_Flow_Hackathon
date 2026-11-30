"""All input streams are owned and cleared by the request-scoped multipart reader."""

import io
import math
import wave

import librosa
import numpy as np
import parselmouth as praat
from parselmouth.praat import call

RATE = 16000


def read_wave(buffer: io.BytesIO, max_seconds: int):
    buffer.seek(0)
    try:
        with wave.open(buffer) as wav:
            frames = wav.getnframes()
            if (wav.getframerate(), wav.getsampwidth(), wav.getnchannels()) != (
                RATE,
                2,
                1,
            ):
                raise ValueError("Use 16 kHz mono 16-bit PCM WAV.")
            if not 0 < frames <= RATE * max_seconds:
                raise ValueError("Recording length is outside the allowed range.")
            raw = wav.readframes(frames)
            if len(raw) != 2 * frames:
                raise ValueError("Incomplete recording.")
            return np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768
    except (wave.Error, EOFError) as exc:
        raise ValueError("Invalid WAV recording.") from exc


def rms_db(samples):
    return 10 * math.log10(max(float(np.mean(np.square(samples))), 1e-12))


def voiced_run(samples, noise_floor, *, max_gap_frames=0):
    frame = 320
    frames = samples[: len(samples) // frame * frame].reshape(-1, frame)
    if not len(frames):
        return 0.0
    powers = np.mean(frames * frames, axis=1)
    active = powers > 10 ** (max(-65, noise_floor + 6) / 10)
    best = run = gap = 0
    for voiced in active:
        if voiced:
            run += 1
            gap = 0
        else:
            gap += 1
            if gap > max_gap_frames:
                run = 0
        best = max(best, run)
    return best * frame / RATE


def extract(speech_buffer, vowel_buffer, cough_buffer, noise_floor):
    speech = read_wave(speech_buffer, 22)
    try:
        output = {
            "snr": rms_db(speech) - noise_floor,
            "longest_voiced": voiced_run(speech, noise_floor),
        }
    finally:
        speech.fill(0)
    if cough_buffer:
        cough = read_wave(cough_buffer, 6)
        cough.fill(0)
    if not vowel_buffer:
        return output
    vowel = read_wave(vowel_buffer, 7)
    try:
        if voiced_run(vowel, noise_floor, max_gap_frames=8) < 3 or np.max(np.abs(vowel)) >= 0.99:
            raise ValueError(
                "Retake the five-second vowel or continue with symptoms only."
            )
        sound = praat.Sound(vowel, sampling_frequency=RATE)
        points = call(sound, "To PointProcess (periodic, cc)", 65, 500)
        periods = (0, 0, 0.002, 1 / 65, 1.3)
        jitter = 100 * call(points, "Get jitter (local)", *periods)
        shimmer = 100 * call([sound, points], "Get shimmer (local)", *periods, 1.6)
        pitches = sound.to_pitch(pitch_floor=65, pitch_ceiling=500).selected_array[
            "frequency"
        ]
        voiced = pitches[pitches > 0]
        hnr = call(sound.to_harmonicity_cc(minimum_pitch=65), "Get mean", 0, 0)
        if len(voiced) and np.isfinite([jitter, shimmer, hnr]).all():
            output.update(
                f0=float(np.median(voiced)),
                jitter=jitter,
                shimmer=shimmer,
                hnr=hnr,
                mfcc=librosa.feature.mfcc(
                    y=vowel, sr=RATE, n_mfcc=14, n_fft=512, hop_length=160, n_mels=40
                )[1:14]
                .mean(axis=1)
                .tolist(),
            )
        return output
    finally:
        vowel.fill(0)


def warmup():
    # Compile lazy numerical kernels before serving the first recorded check-in.
    samples = np.sin(np.arange(RATE) * 2 * np.pi * 180 / RATE)
    librosa.feature.mfcc(
        y=samples, sr=RATE, n_mfcc=14, n_fft=512, hop_length=160, n_mels=40
    )
