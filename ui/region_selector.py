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

    ACCENT = "#37E8E0"
    DIM_BG = "#0B0E16"

    root.attributes("-alpha", 0.4)
    root.attributes("-topmost", True)
    root.configure(bg=DIM_BG)
    root.config(cursor="cross")

    canvas = tk.Canvas(root, bg=DIM_BG, highlightthickness=0)
    canvas.pack(fill="both", expand=True)

    readout_font = ("Consolas", 10, "bold")

    start = {"x": 0, "y": 0}
    rect_id = {"id": None}
    label_bg_id = {"id": None}
    label_text_id = {"id": None}
    ants_job = {"id": None}
    dash_phase = {"v": 0}
    result: dict = {}

    def animate_ants() -> None:
        if rect_id["id"] is None:
            return
        dash_phase["v"] = (dash_phase["v"] + 1) % 10
        canvas.itemconfig(rect_id["id"], dashoffset=dash_phase["v"])
        ants_job["id"] = root.after(80, animate_ants)

    def update_readout(x0: int, y0: int, x1: int, y1: int) -> None:
        w, h = abs(x1 - x0), abs(y1 - y0)
        text = f"{w} × {h}"
        tx, ty = min(x0, x1), min(y0, y1) - 20
        if ty < 2:
            ty = min(y0, y1) + 6

        if label_text_id["id"] is None:
            label_bg_id["id"] = canvas.create_rectangle(0, 0, 0, 0, fill=ACCENT, outline="")
            label_text_id["id"] = canvas.create_text(
                tx + 4, ty + 2, text=text, fill=DIM_BG, font=readout_font, anchor="nw"
            )
        else:
            canvas.itemconfig(label_text_id["id"], text=text)
            canvas.coords(label_text_id["id"], tx + 4, ty + 2)

        bbox = canvas.bbox(label_text_id["id"])
        if bbox:
            canvas.coords(label_bg_id["id"], bbox[0] - 4, bbox[1] - 2, bbox[2] + 4, bbox[3] + 2)
        canvas.tag_raise(label_text_id["id"])

    def on_press(event: tk.Event) -> None:
        start["x"], start["y"] = event.x, event.y
        rect_id["id"] = canvas.create_rectangle(
            event.x, event.y, event.x, event.y, outline=ACCENT, width=2, dash=(6, 4)
        )
        update_readout(event.x, event.y, event.x, event.y)
        animate_ants()

    def on_drag(event: tk.Event) -> None:
        if rect_id["id"] is not None:
            canvas.coords(rect_id["id"], start["x"], start["y"], event.x, event.y)
            update_readout(start["x"], start["y"], event.x, event.y)

    def finish_selection(x1: int, y1: int) -> None:
        if ants_job["id"] is not None:
            root.after_cancel(ants_job["id"])
        x0, y0 = start["x"], start["y"]
        x, y = min(x0, x1), min(y0, y1)
        w, h = abs(x1 - x0), abs(y1 - y0)
        result["region"] = Region(x=offset_x + x, y=offset_y + y, w=w, h=h)
        root.destroy()

    def on_release(event: tk.Event) -> None:
        finish_selection(event.x, event.y)

    def on_enter(_event: tk.Event) -> None:
        if rect_id["id"] is not None:
            x0, y0, x1, y1 = canvas.coords(rect_id["id"])
            finish_selection(int(x1), int(y1))

    def on_escape(_event: tk.Event) -> None:
        if ants_job["id"] is not None:
            root.after_cancel(ants_job["id"])
        root.destroy()

    canvas.bind("<ButtonPress-1>", on_press)
    canvas.bind("<B1-Motion>", on_drag)
    canvas.bind("<ButtonRelease-1>", on_release)
    root.bind("<Return>", on_enter)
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
        outline="#37E8E0", width=3, dash=(6, 4),
    )

    root.after(duration_ms, root.destroy)
    root.mainloop()


def _parse_bounds(value: str) -> Region:
    x, y, w, h = (int(part) for part in value.split(","))
    return Region(x=x, y=y, w=w, h=h)


if __name__ == "__main__":
    import argparse
    import sys

    logging.basicConfig(level=logging.WARNING, format="%(asctime)s %(levelname)s %(message)s")

    parser = argparse.ArgumentParser(description="Interactive drag-select overlay.")
    parser.add_argument(
        "--bounds", type=_parse_bounds, default=None,
        help="x,y,w,h -- constrains the overlay to this rect instead of the full screen.",
    )
    args = parser.parse_args()

    # Subprocess protocol for server.py: on success, print exactly one line
    # of JSON to stdout and exit 0. On cancel (Escape) or a zero-size
    # selection, print to stderr only and exit 1 -- never raise past this
    # point, since the caller distinguishes success/cancel by exit code.
    try:
        selected = select_region(bounds=args.bounds)
    except RuntimeError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)

    print(json.dumps({"x": selected.x, "y": selected.y, "w": selected.w, "h": selected.h}))
