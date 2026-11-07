"""Background polling capture of a selected screen region, via mss -- or,
when anchored to a window, via PrintWindow so it tracks that window and
ignores whatever else is drawn on top of it on screen.
"""

from __future__ import annotations

import logging
import queue
import threading
import time

import cv2
import mss
import numpy as np

from capture import window_enum
from common.types import Frame, Region, WindowAnchor

logger = logging.getLogger(__name__)


class ScreenCapture:
    """Polls `region` at a fixed interval and pushes Frame objects onto a queue.

    Frames exist only in memory; nothing captured here is ever written to disk.
    """

    def __init__(
        self,
        region: Region,
        interval_s: float = 4.0,
        out_queue: "queue.Queue[Frame] | None" = None,
        window_anchor: WindowAnchor | None = None,
    ) -> None:
        self.region = region
        self.interval_s = interval_s
        self.out_queue: "queue.Queue[Frame]" = out_queue if out_queue is not None else queue.Queue()
        self.window_anchor = window_anchor
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread is not None:
            self._thread.join(timeout=self.interval_s + 1)
            self._thread = None

    def _run(self) -> None:
        if self.window_anchor is not None:
            self._run_window_anchored()
        else:
            self._run_screen_coords()

    def _run_screen_coords(self) -> None:
        monitor = {
            "left": self.region.x,
            "top": self.region.y,
            "width": self.region.w,
            "height": self.region.h,
        }
        with mss.mss() as sct:
            while not self._stop_event.is_set():
                loop_start = time.monotonic()

                shot = sct.grab(monitor)
                image = np.array(shot)  # BGRA, shape (h, w, 4)
                frame = Frame(image=image, timestamp=time.time(), region=self.region)
                logger.info("Frame captured at %.3f (shape=%s)", frame.timestamp, image.shape)
                self.out_queue.put(frame)

                elapsed = time.monotonic() - loop_start
                self._stop_event.wait(max(0.0, self.interval_s - elapsed))

    def _run_window_anchored(self) -> None:
        anchor = self.window_anchor
        while not self._stop_event.is_set():
            loop_start = time.monotonic()

            bgr = window_enum.capture_window_region_bgr(
                anchor.hwnd, anchor.offset_x, anchor.offset_y, self.region.w, self.region.h
            )
            if bgr is not None:
                image = cv2.cvtColor(bgr, cv2.COLOR_BGR2BGRA)
                frame = Frame(image=image, timestamp=time.time(), region=self.region)
                logger.info(
                    "Window frame captured at %.3f (shape=%s)", frame.timestamp, image.shape
                )
                self.out_queue.put(frame)
            else:
                logger.warning(
                    "Window capture failed (closed or minimized?); skipping this poll."
                )

            elapsed = time.monotonic() - loop_start
            self._stop_event.wait(max(0.0, self.interval_s - elapsed))
