"""Wires the "Hey BH-AI" wake-word trigger (voice/local_wake.py) to the
existing chat UI: on detection, pop the window forward, switch to the chat
panel, and feed the transcribed question through the same pipeline a
typed question goes through.
"""

from __future__ import annotations

import json
import logging

from voice import local_wake

logger = logging.getLogger(__name__)


class WakeAssistant:
    def __init__(self, window) -> None:
        self._window = window
        self._listener = local_wake.WakeWordListener(
            on_question=self._on_question, on_state_change=self._on_state_change
        )

    def is_configured(self) -> bool:
        return local_wake.is_configured()

    def start(self) -> None:
        self._listener.start()

    def stop(self) -> None:
        self._listener.stop()

    def _on_state_change(self, state: str) -> None:
        self._run_js(f"onWakeState({json.dumps(state)})")

    def _on_question(self, text: str) -> None:
        logger.info("Voice question: %s", text)
        try:
            self._window.show()
        except Exception:
            logger.exception("Failed to bring window forward for voice question.")
        self._run_js("switchPanel('chat')")
        self._run_js(f"onWakeQuestion({json.dumps(text)})")

    def _run_js(self, code: str) -> None:
        try:
            self._window.evaluate_js(code)
        except Exception:
            logger.exception("evaluate_js failed (window may not be ready yet): %s", code)
