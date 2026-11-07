"""Transparent overlay for selecting a screen region by click-drag.

By default the overlay spans the whole screen; pass `bounds` to constrain
it to a specific screen/window's rectangle instead (used by the "select a
region within this screen/window" step of the Share Screen picker).
"""

from __future__ import annotations

import json
import logging
import tkinter as tk
from pathlib import Path

from common.types import Region

logger = logging.getLogger(__name__)

DEFAULT_CONFIG_PATH = Path(__file__).resolve().parent.parent / "config.json"


def select_region(bounds: Region | None = None) -> Region:
    """Show a dimmed overlay and let the user drag out a rectangle.

    Blocks until the user releases the mouse button, then returns the
    selected region in absolute screen pixel coordinates. If `bounds` is
    given, the overlay (and the selectable area) is constrained to that
    rectangle instead of the whole screen.
    """
    root = tk.Tk()
    if bounds is None:
        root.attributes("-fullscreen", True)
        offset_x, offset_y = 0, 0
    else:
        root.overrideredirect(True)
        root.geometry(f"{bounds.w}x{bounds.h}+{bounds.x}+{bounds.y}")
        offset_x, offset_y = bounds.x, bounds.y

    root.attributes("-alpha", 0.3)
    root.attributes("-topmost", True)
    root.configure(bg="gray")
    root.config(cursor="cross")

    canvas = tk.Canvas(root, bg="gray", highlightthickness=0)
    canvas.pack(fill="both", expand=True)

    start = {"x": 0, "y": 0}
    rect_id = {"id": None}
    result: dict = {}

    def on_press(event: tk.Event) -> None:
        start["x"], start["y"] = event.x, event.y
        rect_id["id"] = canvas.create_rectangle(
            event.x, event.y, event.x, event.y, outline="red", width=2
        )

    def on_drag(event: tk.Event) -> None:
        if rect_id["id"] is not None:
            canvas.coords(rect_id["id"], start["x"], start["y"], event.x, event.y)

    def on_release(event: tk.Event) -> None:
        x0, y0 = start["x"], start["y"]
        x1, y1 = event.x, event.y
        x, y = min(x0, x1), min(y0, y1)
        w, h = abs(x1 - x0), abs(y1 - y0)
        result["region"] = Region(x=offset_x + x, y=offset_y + y, w=w, h=h)
        root.destroy()

    def on_escape(_event: tk.Event) -> None:
        root.destroy()

    canvas.bind("<ButtonPress-1>", on_press)
    canvas.bind("<B1-Motion>", on_drag)
    canvas.bind("<ButtonRelease-1>", on_release)
    root.bind("<Escape>", on_escape)

    root.focus_force()
    root.mainloop()

    if "region" not in result:
        raise RuntimeError("Region selection was cancelled.")
    if result["region"].w == 0 or result["region"].h == 0:
        raise RuntimeError("Selected region has zero width or height.")

    return result["region"]


def save_region(region: Region, path: Path = DEFAULT_CONFIG_PATH) -> None:
    path.write_text(json.dumps({"x": region.x, "y": region.y, "w": region.w, "h": region.h}))


def clear_saved_region(path: Path = DEFAULT_CONFIG_PATH) -> None:
    path.unlink(missing_ok=True)


def load_region(path: Path = DEFAULT_CONFIG_PATH) -> Region | None:
    if not path.exists():
        return None
    data = json.loads(path.read_text())
    return Region(x=data["x"], y=data["y"], w=data["w"], h=data["h"])


def show_confirmation(region: Region, duration_ms: int = 2000) -> None:
    """Flash a red outline around `region` for `duration_ms` as a sanity check."""
    root = tk.Tk()
    root.attributes("-fullscreen", True)
    root.attributes("-alpha", 0.9)
    root.attributes("-topmost", True)
    root.overrideredirect(True)
    root.configure(bg="black")

    canvas = tk.Canvas(root, bg="black", highlightthickness=0)
    canvas.pack(fill="both", expand=True)
    canvas.create_rectangle(
        region.x, region.y, region.x + region.w, region.y + region.h,
        outline="red", width=3,
    )

    root.after(duration_ms, root.destroy)
    root.mainloop()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    selected = select_region()
    logger.info("Selected region: %s", selected)

    save_region(selected)
    logger.info("Saved region to %s", DEFAULT_CONFIG_PATH)

    show_confirmation(selected)
