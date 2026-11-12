"""Applies Windows' own translucent "glass" window material (Mica/Acrylic,
via DWM) to the app's native window -- the actual OS-level effect behind
macOS vibrancy and Windows 11's own Mica apps, where the window genuinely
blurs whatever is behind it on the real desktop. This is a different
mechanism from CSS -- backdrop-filter in the page can only blur other
content within the same page, never the real desktop.
"""

from __future__ import annotations

import ctypes
import logging
from ctypes import wintypes

logger = logging.getLogger(__name__)

_dwmapi = ctypes.windll.dwmapi
_user32 = ctypes.windll.user32

_dwmapi.DwmSetWindowAttribute.argtypes = [
    ctypes.c_void_p, ctypes.c_uint, ctypes.c_void_p, ctypes.c_uint
]
_dwmapi.DwmSetWindowAttribute.restype = ctypes.c_long
# All HWND-bearing calls need an explicit c_void_p argtype -- ctypes otherwise
# assumes a 32-bit int and silently truncates 64-bit handles on x64 Windows.
_dwmapi.DwmExtendFrameIntoClientArea.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
_dwmapi.DwmExtendFrameIntoClientArea.restype = ctypes.c_long

_DWMWA_USE_IMMERSIVE_DARK_MODE = 20
_DWMWA_SYSTEMBACKDROP_TYPE = 38

# DWM_SYSTEMBACKDROP_TYPE values (Windows 11 22H2+, build 22621+)
DWMSBT_AUTO = 0
DWMSBT_NONE = 1
DWMSBT_MAINWINDOW = 2       # Mica
DWMSBT_TRANSIENTWINDOW = 3  # Acrylic
DWMSBT_TABBEDWINDOW = 4     # Mica Alt


class _MARGINS(ctypes.Structure):
    _fields_ = [
        ("cxLeftWidth", ctypes.c_int),
        ("cxRightWidth", ctypes.c_int),
        ("cyTopHeight", ctypes.c_int),
        ("cyBottomHeight", ctypes.c_int),
    ]


# Older, undocumented fallback for pre-22H2 Windows 10/11 (SetWindowCompositionAttribute).
_ACCENT_ENABLE_ACRYLICBLURBEHIND = 4
_WCA_ACCENT_POLICY = 19


class _ACCENT_POLICY(ctypes.Structure):
    _fields_ = [
        ("AccentState", ctypes.c_int),
        ("AccentFlags", ctypes.c_int),
        ("GradientColor", ctypes.c_uint),
        ("AnimationId", ctypes.c_int),
    ]


class _WINCOMPATTRDATA(ctypes.Structure):
    _fields_ = [
        ("Attribute", ctypes.c_int),
        ("Data", ctypes.c_void_p),
        ("SizeOfData", ctypes.c_size_t),
    ]


def apply_glass_backdrop(hwnd: int, backdrop_type: int = DWMSBT_TRANSIENTWINDOW, dark: bool = True) -> bool:
    """Extends the DWM "sheet of glass" over the whole client area and asks
    for an Acrylic/Mica backdrop. Returns True if the modern (Windows 11
    22H2+) path succeeded; falls back to the older Acrylic blur-behind API
    for earlier Windows if it didn't, so this never raises either way.
    """
    hwnd_p = ctypes.c_void_p(hwnd)

    dark_flag = ctypes.c_int(1 if dark else 0)
    _dwmapi.DwmSetWindowAttribute(
        hwnd_p, _DWMWA_USE_IMMERSIVE_DARK_MODE, ctypes.byref(dark_flag), ctypes.sizeof(dark_flag)
    )

    margins = _MARGINS(-1, -1, -1, -1)
    _dwmapi.DwmExtendFrameIntoClientArea(hwnd_p, ctypes.byref(margins))

    backdrop = ctypes.c_int(backdrop_type)
    hr = _dwmapi.DwmSetWindowAttribute(
        hwnd_p, _DWMWA_SYSTEMBACKDROP_TYPE, ctypes.byref(backdrop), ctypes.sizeof(backdrop)
    )
    if hr == 0:
        logger.info("Applied DWM system backdrop (type=%d)", backdrop_type)
        return True

    logger.info("DWM system backdrop unavailable (hr=%s), falling back to legacy Acrylic blur-behind", hr)
    try:
        policy = _ACCENT_POLICY(
            AccentState=_ACCENT_ENABLE_ACRYLICBLURBEHIND,
            AccentFlags=2,
            GradientColor=0x99000000,  # ARGB: ~60% opaque near-black tint
            AnimationId=0,
        )
        data = _WINCOMPATTRDATA(
            Attribute=_WCA_ACCENT_POLICY,
            Data=ctypes.cast(ctypes.byref(policy), ctypes.c_void_p),
            SizeOfData=ctypes.sizeof(policy),
        )
        set_attr = _user32.SetWindowCompositionAttribute
        set_attr.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
        set_attr.restype = ctypes.c_int
        ok = set_attr(hwnd_p, ctypes.byref(data))
        if ok:
            logger.info("Applied legacy Acrylic blur-behind")
        return bool(ok)
    except Exception:
        logger.exception("Legacy Acrylic blur-behind also failed; window stays opaque")
        return False
