"""pywebview-based control panel: sidebar nav, live screen preview, OCR feed,
chat-style Q&A with Gemini, and the Share Screen target picker.
"""

from __future__ import annotations

import base64
import logging
import os
import time
from dataclasses import dataclass
from pathlib import Path

import cv2
import psutil
import webview

from capture import window_enum
from common.types import Frame, Region
from ui import native_glass
from ui.region_selector import save_region
from ui.tray import TrayIcon

_process = psutil.Process(os.getpid())
_process.cpu_percent()  # first call always returns 0.0; primes the baseline

logger = logging.getLogger(__name__)

_WEB_DIR = Path(__file__).resolve().parent / "web"


def _jpeg_bytes_to_data_url(data: bytes) -> str:
    return f"data:image/jpeg;base64,{base64.b64encode(data).decode('ascii')}"


def _frame_to_data_url(frame: Frame, max_width: int = 420) -> str:
    bgr = cv2.cvtColor(frame.image, cv2.COLOR_BGRA2BGR)
    h, w = bgr.shape[:2]
    if w > max_width:
        scale = max_width / w
        bgr = cv2.resize(
            bgr, (max_width, max(1, round(h * scale))), interpolation=cv2.INTER_AREA
        )
    ok, buf = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, 72])
    if not ok:
        raise RuntimeError("Failed to encode preview frame.")
    return _jpeg_bytes_to_data_url(buf.tobytes())


def _region_to_dict(region: Region) -> dict:
    return {"x": region.x, "y": region.y, "w": region.w, "h": region.h}


@dataclass
class PendingShare:
    """What main.py needs to finish applying a Share Screen choice after
    this window closes. `region` is either the final region (whole target)
    or the bounds to constrain the drag-select overlay to (sub-region)."""

    region: Region
    needs_subregion: bool
    hwnd: int | None


class Api:
    def __init__(self, controller) -> None:
        self.controller = controller
        self._window: "webview.Window | None" = None
        self.restart_requested = False
        self.pending_share: PendingShare | None = None

    def get_status(self) -> dict:
        region = self.controller.region
        return {
            "is_running": self.controller.is_running,
            "is_paused_privacy": self.controller.is_paused_for_privacy,
            "is_paused_manual": self.controller.is_paused_manually,
            "region": _region_to_dict(region),
        }

    def get_blocklist(self) -> dict:
        return {"terms": self.controller.blocklist}

    def update_blocklist(self, terms: list[str]) -> dict:
        self.controller.update_blocklist(terms)
        return {"status": "ok"}

    def get_resource_usage(self) -> dict:
        return {
            "cpu_percent": _process.cpu_percent(),
            "memory_mb": round(_process.memory_info().rss / (1024 * 1024), 1),
        }

    def start_session(self) -> dict:
        self.controller.start()
        return {"status": "started"}

    def stop_session(self) -> dict:
        self.controller.stop()
        return {"status": "stopped"}

    def pause_session(self) -> dict:
        self.controller.pause()
        return {"status": "paused"}

    def resume_session(self) -> dict:
        self.controller.resume()
        return {"status": "resumed"}

    def get_session_history(self) -> dict:
        return {"sessions": self.controller.get_session_history()}

    def get_api_key_status(self) -> dict:
        return {"has_key": self.controller.has_api_key()}

    def set_api_key(self, key: str) -> dict:
        self.controller.set_api_key(key)
        return {"status": "ok"}

    def get_current_key(self) -> dict:
        return {"key": self.controller.get_current_key()}

    def list_saved_keys(self) -> dict:
        return {"keys": self.controller.list_saved_keys()}

    def set_active_key(self, key: str) -> dict:
        self.controller.set_active_key(key)
        return {"status": "ok"}

    def remove_saved_key(self, key: str) -> dict:
        self.controller.remove_saved_key(key)
        return {"status": "ok"}

    def ask(self, query: str) -> dict:
        answer = self.controller.ask(query)
        return {"answer": answer}

    def clear_context(self) -> dict:
        self.controller.clear_context()
        return {"status": "cleared"}

    def get_preview(self) -> dict:
        frame = self.controller.get_latest_frame()
        if frame is not None:
            return {"has_frame": True, "image": _frame_to_data_url(frame), "is_static": False}

        # No session frame yet -- fall back to the static "just selected"
        # snapshot, which never changes on its own (only a running session's
        # frames update continuously).
        frame = self.controller.get_region_preview_frame()
        if frame is None:
            return {"has_frame": False, "image": None, "is_static": False}
        return {"has_frame": True, "image": _frame_to_data_url(frame), "is_static": True}

    def get_context_entries(self) -> dict:
        entries = self.controller.get_context_entries()
        return {
            "entries": [
                {"timestamp": entry.timestamp, "text": entry.text}
                for entry in reversed(entries)
            ]
        }

    def update_settings(self, interval_s: float | None = None, diff_threshold: float | None = None) -> dict:
        self.controller.update_settings(interval_s=interval_s, diff_threshold=diff_threshold)
        return {"status": "ok"}

    def list_share_targets(self) -> dict:
        """Everything the Share Screen picker can show: screens and windows,
        each with a live thumbnail."""
        screens = []
        screen_rects = window_enum.list_screens()
        for i, rect in enumerate(screen_rects):
            thumb = window_enum.capture_screen_thumbnail(rect)
            screens.append(
                {
                    "label": f"Screen {i + 1}" if len(screen_rects) > 1 else "Full Screen",
                    "rect": _region_to_dict(rect),
                    "thumbnail": _jpeg_bytes_to_data_url(thumb) if thumb else None,
                }
            )

        windows = []
        for w in window_enum.list_windows():
            thumb = window_enum.capture_window_thumbnail(w.hwnd, w.rect)
            windows.append(
                {
                    "label": w.title,
                    "rect": _region_to_dict(w.rect),
                    "hwnd": w.hwnd,
                    "thumbnail": _jpeg_bytes_to_data_url(thumb) if thumb else None,
                }
            )

        return {"screens": screens, "windows": windows}

    def apply_share_choice(self, rect: dict, with_subregion: bool, hwnd: int | None = None) -> dict:
        """Apply a Share Screen choice: either the whole target, or (if
        `with_subregion`) defer to a bounded drag-select within it, performed
        by main.py after this window closes (tkinter needs this window's
        event loop to have fully exited first). `hwnd` is set when the
        target is a specific window (not a screen), so the resulting
        capture can track that window instead of fixed screen coordinates."""
        region = Region(x=rect["x"], y=rect["y"], w=rect["w"], h=rect["h"])
        self.controller.stop()

        if with_subregion:
            self.pending_share = PendingShare(region=region, needs_subregion=True, hwnd=hwnd)
        else:
            save_region(region)
            self.pending_share = PendingShare(region=region, needs_subregion=False, hwnd=hwnd)

        self.restart_requested = True
        if self._window is not None:
            self._window.destroy()
        return {"status": "ok"}

    def minimize_window(self) -> dict:
        if self._window is not None:
            self._window.minimize()
        return {"status": "ok"}

    def close_window(self) -> dict:
        """Hide to the tray instead of quitting -- a running session keeps
        watching in the background. Only the tray icon's Quit truly exits."""
        if self._window is not None:
            self._window.hide()
        return {"status": "ok"}


def run_overlay(controller) -> tuple[bool, "PendingShare | None"]:
    """Open the control panel; blocks until the window closes.

    Returns (restart_requested, pending_share). See PendingShare for what
    main.py needs to do with it.
    """
    api = Api(controller)
    window = webview.create_window(
        "BH-AI",
        url=str(_WEB_DIR / "index.html"),
        js_api=api,
        width=980,
        height=660,
        min_size=(760, 520),
        resizable=True,
        frameless=True,
        easy_drag=False,
        background_color="#0B0E16",
        transparent=True,
    )
    api._window = window

    tray = TrayIcon(window, controller)
    tray.run_detached()

    def _apply_native_glass() -> None:
        # Real Windows Mica/Acrylic (DWM blurs the actual desktop behind the
        # window) -- not CSS backdrop-filter, which only ever sees other
        # content inside the same page. Best-effort: an older/unsupported
        # Windows just leaves the window opaque, never crashes the app.
        ok = False
        try:
            # window.native is set by the GUI backend shortly after this
            # callback fires, not before -- wait for it instead of racing it.
            for _ in range(20):
                if window.native is not None:
                    break
                time.sleep(0.05)
            else:
                raise RuntimeError("window.native never became available")

            hwnd = int(window.native.Handle.ToInt64())
            ok = native_glass.apply_glass_backdrop(hwnd)
        except Exception:
            logger.exception("Could not apply native glass backdrop; window stays opaque")
        # Lets the page know whether it should lean on the real OS blur (and
        # go lighter/more transparent) or keep the opaque CSS-only fallback
        # look -- there's no way to detect this from CSS alone.
        window.evaluate_js(
            f"document.documentElement.setAttribute('data-native-glass', '{'true' if ok else 'false'}')"
        )

    # private_mode defaults to True (an incognito-style profile that's wiped
    # every launch) -- that silently broke persisted localStorage prefs
    # (dark mode, sidebar collapse) across restarts.
    webview.start(func=_apply_native_glass, private_mode=False)
    tray.stop()
    controller.stop()
    return api.restart_requested, api.pending_share
