"""Pauses OCR/processing while a sensitive window has focus.

Checks the foreground window's title against a blocklist of substrings
(password managers, banking, etc.) so the pipeline skips frames entirely
while one of those is in front -- nothing is OCR'd, buffered, or shown
in the live preview for that frame.
"""

from __future__ import annotations

import ctypes
import json
from pathlib import Path

DEFAULT_BLOCKLIST = [
    "password",
    "keepass",
    "bitwarden",
    "1password",
    "lastpass",
    "bank",
]

DEFAULT_BLOCKLIST_PATH = Path(__file__).resolve().parent.parent / "blocklist.json"

_user32 = ctypes.windll.user32
# ctypes defaults to 32-bit int for return values, which silently truncates
# the 64-bit HWND on x64 Windows -- these must be set explicitly.
_user32.GetForegroundWindow.restype = ctypes.c_void_p
_user32.GetWindowTextLengthW.argtypes = [ctypes.c_void_p]
_user32.GetWindowTextLengthW.restype = ctypes.c_int
_user32.GetWindowTextW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_int]
_user32.GetWindowTextW.restype = ctypes.c_int


def get_foreground_window_title() -> str:
    hwnd = _user32.GetForegroundWindow()
    length = _user32.GetWindowTextLengthW(hwnd)
    buf = ctypes.create_unicode_buffer(length + 1)
    _user32.GetWindowTextW(hwnd, buf, length + 1)
    return buf.value


def is_blocked(blocklist: list[str]) -> bool:
    if not blocklist:
        return False
    title = get_foreground_window_title().lower()
    return any(term.lower() in title for term in blocklist if term.strip())


def load_blocklist(path: Path = DEFAULT_BLOCKLIST_PATH) -> list[str]:
    if not path.exists():
        return list(DEFAULT_BLOCKLIST)
    return json.loads(path.read_text())


def save_blocklist(blocklist: list[str], path: Path = DEFAULT_BLOCKLIST_PATH) -> None:
    path.write_text(json.dumps(blocklist))
