"""Lightweight frame-to-frame change detection to gate OCR calls."""

from __future__ import annotations

import logging

import cv2
import numpy as np

from common.types import Frame

logger = logging.getLogger(__name__)


class ChangeDetector:
    """Flags whether a new frame differs enough from the last *significant* frame.

    The baseline only advances when a change is flagged (not on every poll),
    so slow/gradual drift (e.g. a page scrolling a little each poll) still
    accumulates against a fixed reference instead of resetting every tick.
    """

    def __init__(self, threshold: float = 5.0, downscale_width: int = 160) -> None:
        self.threshold = threshold
        self.downscale_width = downscale_width
        self._baseline: np.ndarray | None = None

    def _preprocess(self, image: np.ndarray) -> np.ndarray:
        gray = cv2.cvtColor(image, cv2.COLOR_BGRA2GRAY)
        h, w = gray.shape
        scale = self.downscale_width / w
        resized = cv2.resize(
            gray, (self.downscale_width, max(1, round(h * scale))), interpolation=cv2.INTER_AREA
        )
        return resized

    def check(self, frame: Frame) -> tuple[bool, float]:
        """Return (is_significant_change, diff_score) for `frame`."""
        processed = self._preprocess(frame.image)

        if self._baseline is None:
            self._baseline = processed
            logger.info("First frame, no baseline yet -- treating as significant.")
            return True, 0.0

        score = float(np.mean(cv2.absdiff(processed, self._baseline)))
        significant = score > self.threshold

        if significant:
            self._baseline = processed

        return significant, score
