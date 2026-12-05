"""Flask sidecar for the Electron frontend.

Replaces ui/overlay.py's pywebview `Api` class: the same ~22 operations,
now as HTTP routes (POST /api/<name>, JSON body in -> JSON body out, same
shapes as before) instead of pywebview's js_api binding. electron/main.js
spawns this process and proxies renderer calls to it over IPC; nothing
here is reachable except from localhost.

Unlike the old pywebview app, this process and the Electron window both
stay alive continuously -- there is no more "destroy the window, run
Tkinter, make a new window" restart dance. Changing the watched region
(Share Screen) just swaps the live Controller instance in place.
"""

from __future__ import annotations

import argparse
import base64
import json
import logging
import os
import subprocess
import sys
import threading
from pathlib import Path

import cv2
import psutil
from flask import Flask, jsonify, request

from capture import window_enum
from common.types import Frame, Region, WindowAnchor
from controller import Controller
from ui.region_selector import load_region, save_region

logger = logging.getLogger(__name__)

REPO_ROOT = Path(__file__).resolve().parent

_process = psutil.Process(os.getpid())
_process.cpu_percent()  # first call always returns 0.0; primes the baseline

app = Flask(__name__)


# ---------- shared helpers (ported from ui/overlay.py, unchanged logic) ----------

def _jpeg_bytes_to_data_url(data: bytes) -> str:
    return f"data:image/jpeg;base64,{base64.b64encode(data).decode('ascii')}"


def _frame_to_data_url(frame: Frame, max_width: int = 960) -> str:
    # 420px/quality-70 was sized for the old preview box (capped at 260px
    # tall). Live View's Preview pane now fills most of the page -- up to
    # the panel's own 760px cap, often more once DPI scaling is factored
    # in -- so that source was being upscaled well past its real
    # resolution, which is what read as "bad quality" (soft/blocky, not a
    # transport bug). 960px/85 covers that size with headroom to spare,
    # while frame_id/since still means this only runs once per actual
    # screen change, not on every poll.
    bgr = cv2.cvtColor(frame.image, cv2.COLOR_BGRA2BGR)
    h, w = bgr.shape[:2]
    if w > max_width:
        scale = max_width / w
        bgr = cv2.resize(
            bgr, (max_width, max(1, round(h * scale))), interpolation=cv2.INTER_AREA
        )
    ok, buf = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, 85])
    if not ok:
        raise RuntimeError("Failed to encode preview frame.")
    return _jpeg_bytes_to_data_url(buf.tobytes())


def _region_to_dict(region: Region) -> dict:
    return {"x": region.x, "y": region.y, "w": region.w, "h": region.h}


# ---------- app state: the one live Controller, swappable ----------

class AppState:
    def __init__(self, controller: Controller) -> None:
        self.controller = controller
        self.lock = threading.Lock()


def _initial_controller() -> Controller:
    region = load_region()
    if region is None:
        # No saved region yet (first-ever launch). The frontend's own
        # "no region selected" empty state covers this until the user runs
        # Share Screen -- apply_share_choice() is what actually saves one.
        region = Region(x=0, y=0, w=800, h=600)
    controller = Controller(region)
    controller.capture_region_preview()
    return controller


state = AppState(_initial_controller())


def _body() -> dict:
    return request.get_json(silent=True) or {}


# ---------- routes ----------

@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok"})


@app.route("/api/get_status", methods=["POST"])
def get_status():
    controller = state.controller
    region = controller.region
    entries = controller.get_context_entries()
    return jsonify({
        "is_running": controller.is_running,
        "is_paused_privacy": controller.is_paused_for_privacy,
        "is_paused_manual": controller.is_paused_manually,
        "region": _region_to_dict(region),
        "last_reading_ts": entries[-1].timestamp if entries else None,
    })


@app.route("/api/get_blocklist", methods=["POST"])
def get_blocklist():
    return jsonify({"terms": state.controller.blocklist})


@app.route("/api/update_blocklist", methods=["POST"])
def update_blocklist():
    terms = _body().get("terms", [])
    state.controller.update_blocklist(terms)
    return jsonify({"status": "ok"})


@app.route("/api/get_resource_usage", methods=["POST"])
def get_resource_usage():
    return jsonify({
        "cpu_percent": _process.cpu_percent(),
        "memory_mb": round(_process.memory_info().rss / (1024 * 1024), 1),
    })


@app.route("/api/start_session", methods=["POST"])
def start_session():
    state.controller.start()
    return jsonify({"status": "started"})


@app.route("/api/stop_session", methods=["POST"])
def stop_session():
    state.controller.stop()
    return jsonify({"status": "stopped"})


@app.route("/api/pause_session", methods=["POST"])
def pause_session():
    state.controller.pause()
    return jsonify({"status": "paused"})


@app.route("/api/resume_session", methods=["POST"])
def resume_session():
    state.controller.resume()
    return jsonify({"status": "resumed"})


@app.route("/api/get_session_history", methods=["POST"])
def get_session_history():
    return jsonify({"sessions": state.controller.get_session_history()})


@app.route("/api/delete_session_history", methods=["POST"])
def delete_session_history():
    started_at = _body().get("started_at")
    removed = state.controller.delete_session_history(started_at)
    return jsonify({"status": "ok" if removed else "not_found"})


@app.route("/api/get_api_key_status", methods=["POST"])
def get_api_key_status():
    return jsonify({"has_key": state.controller.has_api_key()})


@app.route("/api/set_api_key", methods=["POST"])
def set_api_key():
    key = _body().get("key", "")
    state.controller.set_api_key(key)
    return jsonify({"status": "ok"})


@app.route("/api/get_current_key", methods=["POST"])
def get_current_key():
    return jsonify({"key": state.controller.get_current_key()})


@app.route("/api/list_saved_keys", methods=["POST"])
def list_saved_keys():
    return jsonify({"keys": state.controller.list_saved_keys()})


@app.route("/api/set_active_key", methods=["POST"])
def set_active_key():
    key = _body().get("key", "")
    state.controller.set_active_key(key)
    return jsonify({"status": "ok"})


@app.route("/api/remove_saved_key", methods=["POST"])
def remove_saved_key():
    key = _body().get("key", "")
    state.controller.remove_saved_key(key)
    return jsonify({"status": "ok"})


@app.route("/api/ask", methods=["POST"])
def ask():
    query = _body().get("query", "")
    answer = state.controller.ask(query)
    return jsonify({"answer": answer})


@app.route("/api/clear_context", methods=["POST"])
def clear_context():
    state.controller.clear_context()
    return jsonify({"status": "cleared"})


@app.route("/api/get_preview", methods=["POST"])
def get_preview():
    controller = state.controller
    since = _body().get("since")

    frame = controller.get_latest_frame()
    is_static = False
    if frame is None:
        frame = controller.get_region_preview_frame()
        is_static = True
    if frame is None:
        return jsonify({"has_frame": False, "image": None, "is_static": False})

    if since is not None and frame.timestamp == since:
        return jsonify({"has_frame": True, "unchanged": True, "frame_id": frame.timestamp})

    return jsonify({
        "has_frame": True,
        "unchanged": False,
        "frame_id": frame.timestamp,
        "image": _frame_to_data_url(frame),
        "is_static": is_static,
    })


@app.route("/api/get_context_entries", methods=["POST"])
def get_context_entries():
    entries = state.controller.get_context_entries()
    return jsonify({
        "entries": [
            {"timestamp": entry.timestamp, "text": entry.text}
            for entry in reversed(entries)
        ]
    })


@app.route("/api/update_settings", methods=["POST"])
def update_settings():
    body = _body()
    state.controller.update_settings(
        interval_s=body.get("interval_s"), diff_threshold=body.get("diff_threshold")
    )
    return jsonify({"status": "ok"})


@app.route("/api/list_share_targets", methods=["POST"])
def list_share_targets():
    screens = []
    screen_rects = window_enum.list_screens()
    for i, rect in enumerate(screen_rects):
        thumb = window_enum.capture_screen_thumbnail(rect)
        screens.append({
            "label": f"Screen {i + 1}" if len(screen_rects) > 1 else "Full Screen",
            "rect": _region_to_dict(rect),
            "thumbnail": _jpeg_bytes_to_data_url(thumb) if thumb else None,
        })

    windows = []
    for w in window_enum.list_windows():
        thumb = window_enum.capture_window_thumbnail(w.hwnd, w.rect, minimized=w.is_minimized)
        windows.append({
            "label": w.title,
            "rect": _region_to_dict(w.rect),
            "hwnd": w.hwnd,
            "thumbnail": _jpeg_bytes_to_data_url(thumb) if thumb else None,
            "minimized": w.is_minimized,
        })

    return jsonify({"screens": screens, "windows": windows})


def _run_region_selector_subprocess(bounds: Region) -> Region | None:
    """Runs the Tkinter drag-select overlay as a one-off subprocess, bounded
    to `bounds`. Returns the selected Region, or None if cancelled. Blocks
    this request's worker thread only (Flask runs threaded=True so other
    routes -- status/preview polling -- stay responsive meanwhile)."""
    args = [
        sys.executable, "-u", "-m", "ui.region_selector",
        f"--bounds={bounds.x},{bounds.y},{bounds.w},{bounds.h}",
    ]
    result = subprocess.run(args, cwd=str(REPO_ROOT), capture_output=True, text=True)
    if result.returncode != 0:
        logger.info("Region selection cancelled: %s", result.stderr.strip())
        return None
    data = json.loads(result.stdout.strip().splitlines()[-1])
    return Region(x=data["x"], y=data["y"], w=data["w"], h=data["h"])


@app.route("/api/apply_share_choice", methods=["POST"])
def apply_share_choice():
    body = _body()
    rect = body["rect"]
    with_subregion = bool(body.get("with_subregion"))
    hwnd = body.get("hwnd")

    chosen = Region(x=rect["x"], y=rect["y"], w=rect["w"], h=rect["h"])

    with state.lock:
        state.controller.stop()

        if with_subregion:
            new_region = _run_region_selector_subprocess(chosen)
            if new_region is None:
                return jsonify({"status": "cancelled"})
            window_anchor = (
                WindowAnchor(
                    hwnd=hwnd,
                    offset_x=new_region.x - chosen.x,
                    offset_y=new_region.y - chosen.y,
                )
                if hwnd is not None
                else None
            )
        else:
            new_region = chosen
            window_anchor = WindowAnchor(hwnd=hwnd, offset_x=0, offset_y=0) if hwnd is not None else None

        save_region(new_region)
        new_controller = Controller(new_region, window_anchor=window_anchor)
        new_controller.capture_region_preview()
        state.controller = new_controller

    return jsonify({"status": "ok", "region": _region_to_dict(new_region)})


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=57621)
    args = parser.parse_args()
    app.run(host="127.0.0.1", port=args.port, threaded=True, use_reloader=False)


if __name__ == "__main__":
    main()
