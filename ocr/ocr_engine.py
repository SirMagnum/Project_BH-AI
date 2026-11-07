"""OCR wrapper: extract text from captured frames via Tesseract."""

from __future__ import annotations

import logging
import shutil
from pathlib import Path

import cv2
import numpy as np
import pytesseract

from common.types import Frame

logger = logging.getLogger(__name__)

_WINDOWS_DEFAULT_TESSERACT = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")

if shutil.which("tesseract") is None and _WINDOWS_DEFAULT_TESSERACT.exists():
    pytesseract.pytesseract.tesseract_cmd = str(_WINDOWS_DEFAULT_TESSERACT)


def _preprocess(image: np.ndarray, upscale_factor: float = 2.0) -> np.ndarray:
    gray = cv2.cvtColor(image, cv2.COLOR_BGRA2GRAY)
    gray = cv2.resize(
        gray, None, fx=upscale_factor, fy=upscale_factor, interpolation=cv2.INTER_CUBIC
    )
    gray = cv2.convertScaleAbs(gray, alpha=1.5, beta=0)
    return gray


def extract_text(frame: Frame) -> str:
    """Run OCR on a captured frame and return the extracted text."""
    processed = _preprocess(frame.image)
    text = pytesseract.image_to_string(processed)
    return text.strip()
