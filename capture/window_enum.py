"""Lists shareable targets (screens and windows) with thumbnails, for the
"Share Screen" picker -- the same idea as a video-call screen-share dialog.
"""

from __future__ import annotations

import ctypes
from ctypes import wintypes
from dataclasses import dataclass

import cv2
import mss
import numpy as np

from common.types import Region

_user32 = ctypes.windll.user32
_gdi32 = ctypes.windll.gdi32

# All HWND/handle-bearing return values must be explicitly typed as void*
# (c_void_p) -- ctypes otherwise assumes a 32-bit int and silently truncates
# 64-bit handles on x64 Windows.
_user32.EnumWindows.argtypes = [
    ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p),
    ctypes.c_void_p,
]
_user32.IsWindowVisible.argtypes = [ctypes.c_void_p]
_user32.IsWindowVisible.restype = wintypes.BOOL
_user32.IsIconic.argtypes = [ctypes.c_void_p]
_user32.IsIconic.restype = wintypes.BOOL
_user32.GetWindowTextLengthW.argtypes = [ctypes.c_void_p]
_user32.GetWindowTextLengthW.restype = ctypes.c_int
_user32.GetWindowTextW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_int]
_user32.GetWindowTextW.restype = ctypes.c_int
_user32.GetWindowRect.argtypes = [ctypes.c_void_p, ctypes.POINTER(wintypes.RECT)]
_user32.GetWindowRect.restype = wintypes.BOOL
_user32.GetWindowDC.argtypes = [ctypes.c_void_p]
_user32.GetWindowDC.restype = ctypes.c_void_p
_user32.ReleaseDC.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
_user32.PrintWindow.argtypes = [ctypes.c_void_p, ctypes.c_void_p, wintypes.UINT]
_user32.PrintWindow.restype = wintypes.BOOL

_gdi32.CreateCompatibleDC.argtypes = [ctypes.c_void_p]
_gdi32.CreateCompatibleDC.restype = ctypes.c_void_p
_gdi32.CreateCompatibleBitmap.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int]
_gdi32.CreateCompatibleBitmap.restype = ctypes.c_void_p
_gdi32.SelectObject.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
_gdi32.SelectObject.restype = ctypes.c_void_p
_gdi32.DeleteObject.argtypes = [ctypes.c_void_p]
_gdi32.DeleteObject.restype = wintypes.BOOL
_gdi32.DeleteDC.argtypes = [ctypes.c_void_p]
_gdi32.DeleteDC.restype = wintypes.BOOL
_gdi32.GetDIBits.argtypes = [
    ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint, ctypes.c_uint,
    ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint,
]
_gdi32.GetDIBits.restype = ctypes.c_int

_dwmapi = ctypes.windll.dwmapi
_user32.GetWindow.argtypes = [ctypes.c_void_p, ctypes.c_uint]
_user32.GetWindow.restype = ctypes.c_void_p
_user32.GetWindowLongPtrW.argtypes = [ctypes.c_void_p, ctypes.c_int]
_user32.GetWindowLongPtrW.restype = ctypes.c_longlong
_dwmapi.DwmGetWindowAttribute.argtypes = [
    ctypes.c_void_p, ctypes.c_uint, ctypes.c_void_p, ctypes.c_uint
]
_dwmapi.DwmGetWindowAttribute.restype = ctypes.c_long


class _POINT(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


class _WINDOWPLACEMENT(ctypes.Structure):
    _fields_ = [
        ("length", wintypes.UINT),
        ("flags", wintypes.UINT),
        ("showCmd", wintypes.UINT),
        ("ptMinPosition", _POINT),
        ("ptMaxPosition", _POINT),
        ("rcNormalPosition", wintypes.RECT),
    ]


_user32.GetWindowPlacement.argtypes = [ctypes.c_void_p, ctypes.POINTER(_WINDOWPLACEMENT)]
_user32.GetWindowPlacement.restype = wintypes.BOOL

_PW_RENDERFULLCONTENT = 0x00000002
_GW_OWNER = 4
_GWL_EXSTYLE = -20
_WS_EX_TOOLWINDOW = 0x00000080
_WS_EX_APPWINDOW = 0x00040000
_DWMWA_CLOAKED = 14
_DWMWA_EXTENDED_FRAME_BOUNDS = 9

# Our own app's window -- deliberately excluded, not a "hidden process" filter.
_TITLE_BLOCKLIST = {"bh-ai"}


def _is_cloaked(hwnd) -> bool:
    """True for windows Windows 10/11 keeps alive but hides (suspended UWP
    apps, windows on another virtual desktop, etc.) -- these pass
    IsWindowVisible() but are not real pickable targets."""
    cloaked = wintypes.DWORD(0)
    hr = _dwmapi.DwmGetWindowAttribute(
        hwnd, _DWMWA_CLOAKED, ctypes.byref(cloaked), ctypes.sizeof(cloaked)
    )
    return hr == 0 and cloaked.value != 0


def _get_visible_rect(hwnd) -> wintypes.RECT | None:
    """The window's true on-screen bounds. GetWindowRect includes Windows'
    invisible resize-border padding (inconsistently, per window type -- can
    be ~0px or ~16px), which makes captured/selected regions misaligned
    with what's actually visible. DWMWA_EXTENDED_FRAME_BOUNDS is the
    accurate one."""
    rect = wintypes.RECT()
    hr = _dwmapi.DwmGetWindowAttribute(
        hwnd, _DWMWA_EXTENDED_FRAME_BOUNDS, ctypes.byref(rect), ctypes.sizeof(rect)
    )
    if hr == 0:
        return rect
    return None


def _get_restored_rect(hwnd) -> wintypes.RECT | None:
    """While a window is minimized, GetWindowRect/DWMWA_EXTENDED_FRAME_BOUNDS
    both report the degenerate taskbar-thumbnail geometry (tiny, off-screen),
    not its real size -- unusable as a capture target. GetWindowPlacement's
    rcNormalPosition is the one place Windows keeps the window's restored
    (non-minimized) bounds while it's minimized. Documented as work-area-
    relative, but that only matters for a window whose normal position is on
    a non-primary monitor; close enough for picking a sensible capture size
    on the common single/primary-monitor case."""
    placement = _WINDOWPLACEMENT()
    placement.length = ctypes.sizeof(_WINDOWPLACEMENT)
    if not _user32.GetWindowPlacement(hwnd, ctypes.byref(placement)):
        return None
    rect = placement.rcNormalPosition
    if rect.right - rect.left <= 0 or rect.bottom - rect.top <= 0:
        return None
    return rect


@dataclass
class WindowTarget:
    hwnd: int
    title: str
    rect: Region
    is_minimized: bool = False


def list_windows() -> list[WindowTarget]:
    results: list[WindowTarget] = []

    def callback(hwnd, _lparam):
        # Minimized is deliberately NOT excluded here -- a minimized window
        # is still a real, open window the user would expect to find in a
        # share-window picker (just without a live preview). IsWindowVisible
        # stays true for a minimized window; what we actually need to keep
        # out is windows Windows itself hides (cloaked, below) and windows
        # that were never real top-level app windows to begin with.
        if not _user32.IsWindowVisible(hwnd):
            return True
        is_minimized = bool(_user32.IsIconic(hwnd))

        # Real top-level app windows have no owner. Tool windows (palettes,
        # tooltips, many background helper windows) are excluded unless the
        # app explicitly forced itself into the taskbar via WS_EX_APPWINDOW.
        if _user32.GetWindow(hwnd, _GW_OWNER):
            return True
        ex_style = _user32.GetWindowLongPtrW(hwnd, _GWL_EXSTYLE)
        if (ex_style & _WS_EX_TOOLWINDOW) and not (ex_style & _WS_EX_APPWINDOW):
            return True
        if _is_cloaked(hwnd):
            return True

        length = _user32.GetWindowTextLengthW(hwnd)
        if length == 0:
            return True
        buf = ctypes.create_unicode_buffer(length + 1)
        _user32.GetWindowTextW(hwnd, buf, length + 1)
        title = buf.value
        if not title.strip() or title.strip().lower() in _TITLE_BLOCKLIST:
            return True

        if is_minimized:
            # GetWindowRect/DWMWA_EXTENDED_FRAME_BOUNDS both report the
            # degenerate taskbar-thumbnail geometry while minimized -- use
            # the restored bounds instead, and skip the tiny-window size
            # filter below (it's sized for that degenerate geometry, not
            # a real window).
            rect = _get_restored_rect(hwnd)
            if rect is None:
                return True
            w, h = rect.right - rect.left, rect.bottom - rect.top
        else:
            rect = _get_visible_rect(hwnd)
            if rect is None:
                rect = wintypes.RECT()
                if not _user32.GetWindowRect(hwnd, ctypes.byref(rect)):
                    return True
            w, h = rect.right - rect.left, rect.bottom - rect.top
            if w < 60 or h < 60:
                return True

        results.append(
            WindowTarget(
                hwnd=int(hwnd),
                title=title,
                rect=Region(x=rect.left, y=rect.top, w=w, h=h),
                is_minimized=is_minimized,
            )
        )
        return True

    enum_proc = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)(callback)
    _user32.EnumWindows(enum_proc, 0)
    return results


def list_screens() -> list[Region]:
    with mss.mss() as sct:
        return [
            Region(x=m["left"], y=m["top"], w=m["width"], h=m["height"])
            for m in sct.monitors[1:]
        ]


def _encode_jpeg(bgr: np.ndarray, max_width: int) -> bytes | None:
    h, w = bgr.shape[:2]
    if w > max_width:
        scale = max_width / w
        bgr = cv2.resize(bgr, (max_width, max(1, round(h * scale))), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, 70])
    return buf.tobytes() if ok else None


def capture_screen_thumbnail(region: Region, max_width: int = 360) -> bytes | None:
    with mss.mss() as sct:
        shot = sct.grab({"left": region.x, "top": region.y, "width": region.w, "height": region.h})
    bgra = np.array(shot)
    bgr = cv2.cvtColor(bgra, cv2.COLOR_BGRA2BGR)
    return _encode_jpeg(bgr, max_width)


def capture_window_thumbnail(
    hwnd: int, rect: Region, max_width: int = 360, minimized: bool = False
) -> bytes | None:
    """Thumbnail via PrintWindow (works even if occluded); falls back to a
    plain screen-region grab (subject to occlusion) if that comes back blank.
    Skipped entirely for a minimized window: PrintWindow has nothing to
    render, and `rect` is its restored (not current) bounds, so a screen-crop
    fallback there would just show whatever unrelated content is currently
    at that screen position -- worse than no thumbnail at all.
    """
    if minimized:
        return None
    bgr = _print_window_bgr(hwnd, 0, 0, rect.w, rect.h)
    if bgr is None or _looks_blank(bgr):
        bgr = _screen_crop_bgr(rect)
    if bgr is None:
        return None
    return _encode_jpeg(bgr, max_width)


def capture_window_region_bgr(hwnd: int, offset_x: int, offset_y: int, w: int, h: int) -> np.ndarray | None:
    """Live per-window capture: a (w x h) sub-rect at (offset_x, offset_y)
    within the window's current visible content. Immune to other windows
    overlapping it (unlike a plain screen-coordinate grab), and tracks the
    window if it has since moved or resized."""
    return _print_window_bgr(hwnd, offset_x, offset_y, w, h)


def _looks_blank(bgr: np.ndarray) -> bool:
    return bool(np.mean(bgr) < 2.0)


def _screen_crop_bgr(rect: Region) -> np.ndarray | None:
    try:
        with mss.mss() as sct:
            shot = sct.grab({"left": rect.x, "top": rect.y, "width": rect.w, "height": rect.h})
        return cv2.cvtColor(np.array(shot), cv2.COLOR_BGRA2BGR)
    except Exception:
        return None


def _print_window_bgr(hwnd: int, offset_x: int, offset_y: int, w: int, h: int) -> np.ndarray | None:
    """Captures via PrintWindow (sized to the window's full GetWindowRect,
    which is what PrintWindow actually renders into), then crops a (w x h)
    region at (offset_x, offset_y) relative to the window's accurate
    visible bounds -- stripping the invisible resize-border padding and
    letting callers target any sub-rect within the window."""
    hwnd_p = ctypes.c_void_p(hwnd)

    full_rect = wintypes.RECT()
    if not _user32.GetWindowRect(hwnd_p, ctypes.byref(full_rect)):
        return None
    full_w = full_rect.right - full_rect.left
    full_h = full_rect.bottom - full_rect.top
    if full_w <= 0 or full_h <= 0:
        return None

    visible_rect = _get_visible_rect(hwnd_p) or full_rect

    hdc_window = _user32.GetWindowDC(hwnd_p)
    if not hdc_window:
        return None
    try:
        hdc_mem = _gdi32.CreateCompatibleDC(hdc_window)
        bitmap = _gdi32.CreateCompatibleBitmap(hdc_window, full_w, full_h)
        old_obj = _gdi32.SelectObject(hdc_mem, bitmap)
        try:
            ok = _user32.PrintWindow(hwnd_p, hdc_mem, _PW_RENDERFULLCONTENT)
            if not ok:
                return None

            class BITMAPINFOHEADER(ctypes.Structure):
                _fields_ = [
                    ("biSize", wintypes.DWORD), ("biWidth", ctypes.c_long),
                    ("biHeight", ctypes.c_long), ("biPlanes", wintypes.WORD),
                    ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD),
                    ("biSizeImage", wintypes.DWORD), ("biXPelsPerMeter", ctypes.c_long),
                    ("biYPelsPerMeter", ctypes.c_long), ("biClrUsed", wintypes.DWORD),
                    ("biClrImportant", wintypes.DWORD),
                ]

            header = BITMAPINFOHEADER()
            header.biSize = ctypes.sizeof(BITMAPINFOHEADER)
            header.biWidth = full_w
            header.biHeight = -full_h  # negative = top-down DIB
            header.biPlanes = 1
            header.biBitCount = 32
            header.biCompression = 0  # BI_RGB

            buf_size = full_w * full_h * 4
            pixel_buf = (ctypes.c_ubyte * buf_size)()
            got = _gdi32.GetDIBits(
                hdc_mem, bitmap, 0, full_h, pixel_buf, ctypes.byref(header), 0
            )
            if got == 0:
                return None
            arr = np.frombuffer(pixel_buf, dtype=np.uint8).reshape((full_h, full_w, 4))

            base_x = visible_rect.left - full_rect.left
            base_y = visible_rect.top - full_rect.top
            crop_x = max(0, min(base_x + offset_x, full_w - 1))
            crop_y = max(0, min(base_y + offset_y, full_h - 1))
            end_x = min(full_w, crop_x + w)
            end_y = min(full_h, crop_y + h)
            cropped = arr[crop_y:end_y, crop_x:end_x, :3]
            if cropped.shape[0] != h or cropped.shape[1] != w or cropped.size == 0:
                return None
            return cropped.copy()  # BGRA -> BGR
        finally:
            _gdi32.SelectObject(hdc_mem, old_obj)
            _gdi32.DeleteObject(bitmap)
            _gdi32.DeleteDC(hdc_mem)
    finally:
        _user32.ReleaseDC(hwnd_p, hdc_window)
