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

    ACCENT = "#EF233C"
    DIM_BG = "#0A0A0B"
    CROSSHAIR = "#3F3F46"
    TAG_BG = "#121214"
    TAG_INK = "#D4D4D8"
    HINT_INK = "#A1A1AA"
    HANDLE = "#FFFFFF"
    # A key color that becomes fully see-through on this window (Windows-
    # only -transparentcolor) -- the selection rectangle is filled with it
    # while dragging, so the real desktop shows through at full brightness
    # inside the hole instead of through the window's -alpha dim.
    HOLE_KEY = "#123456"
    MIN_W, MIN_H = 80, 40

    root.attributes("-alpha", 0.55)
    root.attributes("-topmost", True)
    root.attributes("-transparentcolor", HOLE_KEY)
    root.configure(bg=DIM_BG)
    root.config(cursor="cross")

    canvas = tk.Canvas(root, bg=DIM_BG, highlightthickness=0)
    canvas.pack(fill="both", expand=True)

    tag_font = ("Cascadia Mono", 9)
    hint_font = ("Cascadia Mono", 10)

    overlay_width = bounds.w if bounds is not None else root.winfo_screenwidth()
    overlay_height = bounds.h if bounds is not None else root.winfo_screenheight()

    # ---------- crosshair (follows the mouse, never redrawn) ----------
    hline_id = canvas.create_line(0, 0, overlay_width, 0, fill=CROSSHAIR, width=1)
    vline_id = canvas.create_line(0, 0, 0, overlay_height, fill=CROSSHAIR, width=1)

    def on_motion(event: tk.Event) -> None:
        canvas.coords(hline_id, 0, event.y, overlay_width, event.y)
        canvas.coords(vline_id, event.x, 0, event.x, overlay_height)

    # ---------- instruction pill (top center, static) ----------
    hint_bg_id = canvas.create_rectangle(0, 0, 0, 0, fill=TAG_BG, outline=CROSSHAIR)
    hint_text_id = canvas.create_text(
        overlay_width / 2, 20, text="DRAG TO SELECT · ENTER CONFIRM · ESC CANCEL",
        fill=HINT_INK, font=hint_font,
    )
    canvas.update_idletasks()
    hint_bbox = canvas.bbox(hint_text_id)
    if hint_bbox:
        canvas.coords(hint_bg_id, hint_bbox[0] - 10, hint_bbox[1] - 4, hint_bbox[2] + 10, hint_bbox[3] + 4)
    canvas.tag_raise(hint_text_id)

    start = {"x": 0, "y": 0}
    hole_id = {"id": None}
    border_id = {"id": None}
    handle_ids: list[int] = []
    tag_bg_id = {"id": None}
    tag_text_id = {"id": None}
    ants_job = {"id": None}
    dash_phase = {"v": 0}
    result: dict = {}

    def animate_ants() -> None:
        if border_id["id"] is None:
            return
        dash_phase["v"] = (dash_phase["v"] + 2) % 8
        canvas.itemconfig(border_id["id"], dashoffset=dash_phase["v"])
        ants_job["id"] = root.after(100, animate_ants)

    def update_handles(x0: float, y0: float, x1: float, y1: float) -> None:
        corners = [(x0, y0), (x1, y0), (x0, y1), (x1, y1)]
        if not handle_ids:
            for cx, cy in corners:
                handle_ids.append(
                    canvas.create_rectangle(cx - 3, cy - 3, cx + 3, cy + 3, fill=HANDLE, outline="")
                )
        else:
            for handle, (cx, cy) in zip(handle_ids, corners):
                canvas.coords(handle, cx - 3, cy - 3, cx + 3, cy + 3)

    def update_size_tag(x0: int, y0: int, x1: int, y1: int) -> None:
        w, h = abs(x1 - x0), abs(y1 - y0)
        abs_x, abs_y = offset_x + min(x0, x1), offset_y + min(y0, y1)
        too_small = w < MIN_W or h < MIN_H
        text = "TOO SMALL" if too_small else f"{w} × {h}  @ {abs_x},{abs_y}"
        ink = ACCENT if too_small else TAG_INK
        tx, ty = x1 + 10, y1 + 10

        if tag_text_id["id"] is None:
            tag_bg_id["id"] = canvas.create_rectangle(0, 0, 0, 0, fill=TAG_BG, outline=CROSSHAIR)
            tag_text_id["id"] = canvas.create_text(tx, ty, text=text, fill=ink, font=tag_font, anchor="nw")
        else:
            canvas.itemconfig(tag_text_id["id"], text=text, fill=ink)
            canvas.coords(tag_text_id["id"], tx, ty)

        bbox = canvas.bbox(tag_text_id["id"])
        if bbox:
            canvas.coords(tag_bg_id["id"], bbox[0] - 6, bbox[1] - 3, bbox[2] + 6, bbox[3] + 3)
        canvas.tag_raise(tag_text_id["id"])

    def update_selection(x0: int, y0: int, x1: int, y1: int) -> None:
        if hole_id["id"] is None:
            hole_id["id"] = canvas.create_rectangle(x0, y0, x1, y1, fill=HOLE_KEY, outline="")
            border_id["id"] = canvas.create_rectangle(
                x0, y0, x1, y1, outline=ACCENT, width=1, dash=(4, 4)
            )
        else:
            canvas.coords(hole_id["id"], x0, y0, x1, y1)
            canvas.coords(border_id["id"], x0, y0, x1, y1)
        update_handles(x0, y0, x1, y1)
        update_size_tag(x0, y0, x1, y1)
        canvas.tag_raise(border_id["id"])
        for handle in handle_ids:
            canvas.tag_raise(handle)

    def on_press(event: tk.Event) -> None:
        start["x"], start["y"] = event.x, event.y
        update_selection(event.x, event.y, event.x, event.y)
        animate_ants()

    def on_drag(event: tk.Event) -> None:
        if hole_id["id"] is not None:
            update_selection(start["x"], start["y"], event.x, event.y)

    def finish_selection(x1: int, y1: int) -> None:
        if ants_job["id"] is not None:
            root.after_cancel(ants_job["id"])
        x0, y0 = start["x"], start["y"]
        x, y = min(x0, x1), min(y0, y1)
        w, h = abs(x1 - x0), abs(y1 - y0)
        region = Region(x=offset_x + x, y=offset_y + y, w=w, h=h)
        if w < MIN_W or h < MIN_H:
            root.destroy()
            return
        result["region"] = region
        # Confirm flash: border goes solid for 150ms, then close. No fade
        # -- Tk can't animate alpha cheaply per element.
        if border_id["id"] is not None:
            canvas.itemconfig(border_id["id"], dash=())
        root.after(150, root.destroy)

    def on_release(event: tk.Event) -> None:
        finish_selection(event.x, event.y)

    def on_enter(_event: tk.Event) -> None:
        if border_id["id"] is not None:
            x0, y0, x1, y1 = canvas.coords(border_id["id"])
            finish_selection(int(x1), int(y1))

    def on_escape(_event: tk.Event) -> None:
        if ants_job["id"] is not None:
            root.after_cancel(ants_job["id"])
        root.destroy()

    canvas.bind("<Motion>", on_motion)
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
        outline="#EF233C", width=3, dash=(6, 4),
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
