"""Entry point: wires region selection, the controller, and the overlay UI together."""

import logging

from common.types import WindowAnchor
from controller import Controller
from ui.overlay import run_overlay
from ui.region_selector import load_region, save_region, select_region


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    window_anchor: WindowAnchor | None = None

    while True:
        region = load_region()
        if region is None:
            region = select_region()
            save_region(region)
            window_anchor = None

        controller = Controller(region, window_anchor=window_anchor)
        controller.capture_region_preview()
        restart_requested, pending_share = run_overlay(controller)
        if not restart_requested:
            break

        window_anchor = None
        if pending_share is not None:
            if pending_share.needs_subregion:
                new_region = select_region(bounds=pending_share.region)
                save_region(new_region)
                if pending_share.hwnd is not None:
                    window_anchor = WindowAnchor(
                        hwnd=pending_share.hwnd,
                        offset_x=new_region.x - pending_share.region.x,
                        offset_y=new_region.y - pending_share.region.y,
                    )
            elif pending_share.hwnd is not None:
                # whole window shared directly; region already saved by apply_share_choice
                window_anchor = WindowAnchor(hwnd=pending_share.hwnd, offset_x=0, offset_y=0)


if __name__ == "__main__":
    main()
