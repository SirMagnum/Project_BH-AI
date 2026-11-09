"""Local speech-to-text for captured voice questions, via faster-whisper.

Runs fully offline after the model's first download, and keeps raw audio
off the network -- only the transcribed text ever reaches Gemini.
"""

from __future__ import annotations

import logging

import numpy as np

logger = logging.getLogger(__name__)

_MODEL_SIZE = "base"
_model = None


def _get_model():
    global _model
    if _model is None:
        from faster_whisper import WhisperModel

        _model = WhisperModel(_MODEL_SIZE, device="cpu", compute_type="int8")
    return _model


def transcribe(audio: np.ndarray, sample_rate: int) -> str:
    """Transcribe mono float32 audio (samples in [-1, 1]) to text. Returns
    "" on failure."""
    try:
        model = _get_model()
        segments, _info = model.transcribe(audio, language="en")
        text = " ".join(segment.text.strip() for segment in segments)
        return text.strip()
    except Exception:
        logger.exception("Speech-to-text transcription failed.")
        return ""
