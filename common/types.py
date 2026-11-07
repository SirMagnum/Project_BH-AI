"""Shared data classes passed between pipeline modules."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class Region:
    """A screen region selected by the user, in pixel coordinates."""

    x: int
    y: int
    w: int
    h: int


@dataclass(frozen=True)
class WindowAnchor:
    """Ties a captured region to a specific window instead of fixed screen
    coordinates: offset_x/offset_y locate the region within that window's
    current visible bounds, so capture follows the window (immune to other
    windows overlapping it, and to it being moved) instead of grabbing
    whatever happens to be at those screen coordinates."""

    hwnd: int
    offset_x: int
    offset_y: int


@dataclass
class Frame:
    """A single captured frame of the selected region."""

    image: np.ndarray
    timestamp: float
    region: Region


@dataclass
class ContextEntry:
    """One deduplicated OCR result stored in the rolling context buffer."""

    timestamp: float
    text: str
