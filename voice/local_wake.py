"""Always-on "Hey BH-AI" wake-word detection via local-wake: DTW/embedding
template matching against your own recorded voice, not a trained
classifier -- no training, no cloud account, no GPU.

Record 3-4 reference samples before this will do anything:
    .venv\\Scripts\\lwake.exe record voice\\wake_samples\\sample-1.wav --duration 4
(repeat for sample-2/3/4, saying "Hey BH-AI" right after each starts)

`_THRESHOLD` (DTW cosine distance -- lower is stricter) may need tuning for
your mic/environment: too high and ordinary speech triggers it, too low and
it misses real attempts. Check the logs for the distance on each detection.
"""

from __future__ import annotations

import logging
import threading
from pathlib import Path

import numpy as np

from voice.speech_to_text import transcribe

logger = logging.getLogger(__name__)

_SAMPLES_DIR = Path(__file__).resolve().parent / "wake_samples"
_SAMPLE_RATE = 16000
_THRESHOLD = 0.3

_SILENCE_RMS_THRESHOLD = 0.02  # float32 samples in [-1, 1]
_SILENCE_DURATION_S = 0.8
_MAX_QUESTION_DURATION_S = 8.0
_MIN_QUESTION_DURATION_S = 0.4
_READ_CHUNK_S = 0.1


def is_configured() -> bool:
    return _SAMPLES_DIR.is_dir() and any(_SAMPLES_DIR.glob("*.wav"))


def _rms(chunk: np.ndarray) -> float:
    if chunk.size == 0:
        return 0.0
    return float(np.sqrt(np.mean(chunk.astype(np.float64) ** 2)))


class WakeWordListener:
    """Listens for "Hey BH-AI" and, on trigger, records the question that
    follows (reading directly from local-wake's own live mic stream --
    opening a second stream on the same device is unreliable) until the
    user stops talking, then hands the transcribed text to
    `on_question(text)`. Empty transcriptions are not reported.

    `on_state_change(state)` is called with one of "wake" (listening for
    the trigger), "listening" (recording a question), "transcribing",
    "unavailable".
    """

    def __init__(self, on_question, on_state_change=None) -> None:
        self._on_question = on_question
        self._on_state_change = on_state_change or (lambda state: None)
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        """Spawns the listener thread and returns immediately. Importing
        `lwake` (and its heavy transitive deps: torch, onnxruntime,
        librosa) happens inside that thread (`_run`), not here -- it must
        never block the caller, which is the main thread setting up the
        rest of the app (including the webview window) right after this
        call."""
        if self._thread is not None and self._thread.is_alive():
            return
        if not is_configured():
            logger.warning(
                "No wake-word samples in voice/wake_samples/ -- voice feature disabled."
            )
            self._on_state_change("unavailable")
            return

        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def stop(self) -> None:
        """Stops accepting new questions. The underlying local-wake listen
        loop has no cancellation hook, so the background thread (daemon)
        keeps running harmlessly until the process exits."""
        self._stop_event.set()

    def is_running(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def _run(self) -> None:
        try:
            import lwake
        except ImportError:
            logger.warning("local-wake not installed -- voice feature disabled.")
            self._on_state_change("unavailable")
            return

        self._on_state_change("wake")
        logger.info('Listening for "Hey BH-AI"...')
        try:
            lwake.listen(str(_SAMPLES_DIR), _THRESHOLD, callback=self._on_trigger)
        except Exception:
            logger.exception("Wake-word listener crashed; voice feature disabled.")
            self._on_state_change("unavailable")

    def _on_trigger(self, detection: dict, stream) -> None:
        if self._stop_event.is_set():
            return
        logger.info(
            'Wake word detected (distance %.4f, matched "%s") -- listening for a question.',
            detection["distance"],
            detection["wakeword"],
        )
        self._on_state_change("listening")

        chunk_samples = int(_READ_CHUNK_S * _SAMPLE_RATE)
        frames: list[np.ndarray] = []
        silence_s = 0.0
        total_s = 0.0

        while not self._stop_event.is_set() and total_s < _MAX_QUESTION_DURATION_S:
            try:
                data, _overflowed = stream.read(chunk_samples)
            except Exception:
                logger.exception("Microphone read failed during question capture.")
                break

            chunk = data[:, 0]
            frames.append(chunk.copy())
            total_s += _READ_CHUNK_S

            if _rms(chunk) < _SILENCE_RMS_THRESHOLD:
                silence_s += _READ_CHUNK_S
            else:
                silence_s = 0.0

            if total_s >= _MIN_QUESTION_DURATION_S and silence_s >= _SILENCE_DURATION_S:
                break

        if frames and not self._stop_event.is_set():
            self._on_state_change("transcribing")
            audio = np.concatenate(frames)
            text = transcribe(audio, _SAMPLE_RATE)
            if text:
                try:
                    self._on_question(text)
                except Exception:
                    logger.exception("Error handling captured question.")

        if not self._stop_event.is_set():
            self._on_state_change("wake")
