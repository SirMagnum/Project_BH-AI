"""Thin orchestrator wiring capture -> diff -> OCR -> context buffer -> Gemini.

This is the only module that knows about every other module; each of those
stays ignorant of its neighbors.
"""

from __future__ import annotations

import logging
import queue
import threading
import time

import cv2
import mss
import numpy as np

from ai import gemini_client
from ai.gemini_client import GeminiClient
from capture import input_watcher, window_enum, window_guard
from capture.screen_capture import ScreenCapture
from common.types import ContextEntry, Frame, Region, WindowAnchor
from diff.change_detector import ChangeDetector
from memory import session_history
from memory.context_buffer import ContextBuffer
from ocr.ocr_engine import extract_text

logger = logging.getLogger(__name__)


class Controller:
    def __init__(
        self,
        region: Region,
        interval_s: float = 4.0,
        diff_threshold: float = 5.0,
        blocklist: list[str] | None = None,
        window_anchor: WindowAnchor | None = None,
    ) -> None:
        self.region = region
        self.window_anchor = window_anchor
        self._capture = ScreenCapture(region, interval_s=interval_s, window_anchor=window_anchor)
        self._detector = ChangeDetector(threshold=diff_threshold)
        self._buffer = ContextBuffer()
        self._gemini: GeminiClient | None = None
        self._processing_thread: threading.Thread | None = None
        self._stop_event = threading.Event()
        self._latest_frame: Frame | None = None
        self.is_running = False
        self.blocklist: list[str] = (
            list(blocklist) if blocklist is not None else window_guard.load_blocklist()
        )
        self.is_paused_for_privacy = False
        self.is_paused_manually = False
        self._session_messages: list[dict] = []
        self._input_window_ms = max(interval_s * 1000 * 1.5, 3000.0)
        self._has_seeded_context = False
        self._region_preview_frame: Frame | None = None

    def start(self) -> None:
        self._stop_event.clear()
        self._capture.start()
        self._processing_thread = threading.Thread(target=self._process_loop, daemon=True)
        self._processing_thread.start()
        self.is_running = True
        self.is_paused_manually = False
        self._session_messages = []
        self._has_seeded_context = False
        logger.info("Session started.")

    def stop(self) -> None:
        self._stop_event.set()
        self._capture.stop()
        if self._processing_thread is not None:
            self._processing_thread.join(timeout=5)
            self._processing_thread = None
        self.is_running = False
        self.is_paused_manually = False

        if self._session_messages:
            session_history.append_session(self._session_messages)
            logger.info("Archived %d chat messages to history.", len(self._session_messages))
        self._session_messages = []

        logger.info("Session stopped.")

    def pause(self) -> None:
        self.is_paused_manually = True
        logger.info("Session manually paused.")

    def resume(self) -> None:
        self.is_paused_manually = False
        logger.info("Session manually resumed.")

    def _process_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                frame = self._capture.out_queue.get(timeout=0.5)
            except queue.Empty:
                continue

            blocked_by_privacy = window_guard.is_blocked(self.blocklist)
            if blocked_by_privacy != self.is_paused_for_privacy:
                self.is_paused_for_privacy = blocked_by_privacy
                logger.info(
                    "Paused: foreground window matches the blocklist."
                    if blocked_by_privacy
                    else "Resumed: foreground window no longer blocked."
                )

            if self.is_paused_manually or blocked_by_privacy:
                continue

            self._latest_frame = frame
            significant, score = self._detector.check(frame)
            if not significant:
                continue

            # Only re-read on genuine user activity (typing/clicking/dragging),
            # not ambient screen motion (videos, clocks, notifications) -- except
            # the very first read of a session, which always seeds the context.
            if self._has_seeded_context and not input_watcher.had_recent_input(
                self._input_window_ms
            ):
                continue

            try:
                text = extract_text(frame)
            except Exception:
                logger.exception("OCR failed on this frame; skipping it.")
                continue
            self._buffer.add(text, timestamp=frame.timestamp)
            self._has_seeded_context = True

    def update_settings(
        self, interval_s: float | None = None, diff_threshold: float | None = None
    ) -> None:
        if interval_s is not None:
            self._capture.interval_s = interval_s
            self._input_window_ms = max(interval_s * 1000 * 1.5, 3000.0)
        if diff_threshold is not None:
            self._detector.threshold = diff_threshold

    def update_blocklist(self, blocklist: list[str]) -> None:
        self.blocklist = list(blocklist)
        window_guard.save_blocklist(self.blocklist)

    def get_latest_frame(self) -> Frame | None:
        return self._latest_frame

    def capture_region_preview(self) -> None:
        """One-off snapshot of the current region, taken right after it's
        selected -- shown as a static confirmation before any session has
        started. Never refreshed; a live session's frames take over once
        there are any. Uses the same window-anchored capture as a live
        session would, so the preview isn't misleading for a window target."""
        try:
            if self.window_anchor is not None:
                bgr = window_enum.capture_window_region_bgr(
                    self.window_anchor.hwnd,
                    self.window_anchor.offset_x,
                    self.window_anchor.offset_y,
                    self.region.w,
                    self.region.h,
                )
                if bgr is None:
                    self._region_preview_frame = None
                    return
                image = cv2.cvtColor(bgr, cv2.COLOR_BGR2BGRA)
            else:
                with mss.mss() as sct:
                    shot = sct.grab(
                        {
                            "left": self.region.x,
                            "top": self.region.y,
                            "width": self.region.w,
                            "height": self.region.h,
                        }
                    )
                image = np.array(shot)
            self._region_preview_frame = Frame(
                image=image, timestamp=time.time(), region=self.region
            )
        except Exception:
            logger.exception("Failed to capture region preview.")
            self._region_preview_frame = None

    def get_region_preview_frame(self) -> Frame | None:
        return self._region_preview_frame

    def get_context_entries(self) -> list[ContextEntry]:
        return self._buffer.entries()

    def clear_context(self) -> None:
        self._buffer.clear()

    def get_session_history(self) -> list[dict]:
        return session_history.load_history()

    def has_api_key(self) -> bool:
        return gemini_client.has_api_key()

    def set_api_key(self, key: str) -> None:
        gemini_client.save_api_key(key)
        self._gemini = None  # force the next ask() to rebuild with the new key

    def get_current_key(self) -> str:
        return gemini_client.get_current_key()

    def list_saved_keys(self) -> list[dict]:
        return gemini_client.list_saved_keys()

    def set_active_key(self, key: str) -> None:
        gemini_client.set_active_key(key)
        self._gemini = None

    def remove_saved_key(self, key: str) -> None:
        gemini_client.remove_saved_key(key)
        self._gemini = None

    def ask(self, query: str) -> str:
        """Send the current context buffer + `query` to Gemini."""
        self._session_messages.append({"role": "user", "text": query, "timestamp": time.time()})

        if self._gemini is None:
            try:
                self._gemini = GeminiClient()
            except RuntimeError as exc:
                answer = str(exc)
                self._session_messages.append(
                    {"role": "assistant", "text": answer, "timestamp": time.time()}
                )
                return answer

        answer = self._gemini.ask(self._buffer.get_context(), query)
        self._session_messages.append(
            {"role": "assistant", "text": answer, "timestamp": time.time()}
        )
        return answer
