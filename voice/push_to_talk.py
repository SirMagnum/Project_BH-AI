"""Push-to-talk voice question capture: records from the microphone until
the user stops talking (or a max duration), then transcribes locally via
faster-whisper. No wake word, no account, no background listening -- the
mic only opens while a question is actively being recorded.
"""

from __future__ import annotations

import logging

import numpy as np

from voice.speech_to_text import transcribe

logger = logging.getLogger(__name__)

_SAMPLE_RATE = 16000
_FRAME_LENGTH = 512

_SILENCE_RMS_THRESHOLD = 150  # int16 PCM RMS below this counts as silence
_SILENCE_DURATION_S = 0.8
_MAX_QUESTION_DURATION_S = 8.0
_MIN_QUESTION_DURATION_S = 0.4


def is_available() -> bool:
    try:
        import pvrecorder  # noqa: F401

        return True
    except ImportError:
        return False


def _rms(pcm: list[int]) -> float:
    if not pcm:
        return 0.0
    return (sum(sample * sample for sample in pcm) / len(pcm)) ** 0.5


def record_question() -> str:
    """Records one spoken question and returns its transcribed text, or ""
    if nothing usable was captured (no mic, silence throughout, etc.)."""
    try:
        from pvrecorder import PvRecorder
    except ImportError:
        logger.warning("pvrecorder not installed -- voice input unavailable.")
        return ""

    try:
        recorder = PvRecorder(frame_length=_FRAME_LENGTH)
        recorder.start()
    except Exception:
        logger.exception("Failed to open microphone for voice input.")
        return ""

    frames: list[int] = []
    silence_s = 0.0
    total_s = 0.0
    frame_duration_s = _FRAME_LENGTH / _SAMPLE_RATE

    try:
        while total_s < _MAX_QUESTION_DURATION_S:
            pcm = recorder.read()
            frames.extend(pcm)
            total_s += frame_duration_s

            if _rms(pcm) < _SILENCE_RMS_THRESHOLD:
                silence_s += frame_duration_s
            else:
                silence_s = 0.0

            if total_s >= _MIN_QUESTION_DURATION_S and silence_s >= _SILENCE_DURATION_S:
                break
    except Exception:
        logger.exception("Microphone read failed during voice input.")
    finally:
        try:
            recorder.stop()
            recorder.delete()
        except Exception:
            logger.exception("Error shutting down microphone recorder.")

    if not frames:
        return ""

    audio = np.array(frames, dtype=np.float32) / 32768.0
    return transcribe(audio, _SAMPLE_RATE)
