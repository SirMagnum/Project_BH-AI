"""System tray icon: show/hide the window, quick start/stop, and quit --
without needing the main window open. Closing the window (X) hides it to
the tray instead of quitting; only the tray's Quit truly exits."""

from __future__ import annotations

import logging
import threading

import pystray
from PIL import Image, ImageDraw

logger = logging.getLogger(__name__)

_BG = (11, 14, 22, 255)
_ACCENT = (255, 61, 173, 255)


def _build_icon_image(size: int = 64) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle([2, 2, size - 2, size - 2], radius=size // 6, fill=_BG)

    m = size // 5
    bracket = size // 3
    width = max(2, size // 14)
    corners = [
        [(m, m + bracket), (m, m), (m + bracket, m)],
        [(size - m - bracket, m), (size - m, m), (size - m, m + bracket)],
        [(size - m, size - m - bracket), (size - m, size - m), (size - m - bracket, size - m)],
        [(m + bracket, size - m), (m, size - m), (m, size - m - bracket)],
    ]
    for points in corners:
        draw.line(points, fill=_ACCENT, width=width, joint="curve")
    return img


class TrayIcon:
    def __init__(self, window, controller) -> None:
        self._window = window
        self._controller = controller
        self._stopped = False
        self._icon = pystray.Icon(
            "screen-assistant",
            icon=_build_icon_image(),
            title="BH-AI",
            menu=pystray.Menu(
                pystray.MenuItem("Show", self._show, default=True),
                pystray.MenuItem(self._session_label, self._toggle_session),
                pystray.Menu.SEPARATOR,
                pystray.MenuItem("Quit", self._quit),
            ),
        )

    def _session_label(self, _item) -> str:
        return "Stop Session" if self._controller.is_running else "Start Session"

    def _show(self, _icon=None, _item=None) -> None:
        self._window.show()

    def _toggle_session(self, _icon=None, _item=None) -> None:
        if self._controller.is_running:
            self._controller.stop()
        else:
            self._controller.start()
        self._icon.update_menu()

    def _quit(self, _icon=None, _item=None) -> None:
        self._controller.stop()
        self.stop()
        self._window.destroy()

    def run_detached(self) -> None:
        """Start the tray icon's own event loop on a background thread."""
        threading.Thread(target=self._icon.run, daemon=True).start()

    def stop(self) -> None:
        if not self._stopped:
            self._stopped = True
            self._icon.stop()
