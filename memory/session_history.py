"""Persists past chat sessions to disk -- but only sessions that actually
used chat; a Start/Stop cycle with no questions asked leaves no trace.
"""

from __future__ import annotations

import json
from pathlib import Path

DEFAULT_HISTORY_PATH = Path(__file__).resolve().parent.parent / "history.json"
MAX_SESSIONS = 50


def load_history(path: Path = DEFAULT_HISTORY_PATH) -> list[dict]:
    if not path.exists():
        return []
    return json.loads(path.read_text())


def save_history(sessions: list[dict], path: Path = DEFAULT_HISTORY_PATH) -> None:
    path.write_text(json.dumps(sessions))


def append_session(messages: list[dict], path: Path = DEFAULT_HISTORY_PATH) -> None:
    """Append one session's messages as a history entry, trimmed to MAX_SESSIONS."""
    if not messages:
        return
    sessions = load_history(path)
    sessions.append(
        {
            "started_at": messages[0]["timestamp"],
            "ended_at": messages[-1]["timestamp"],
            "messages": messages,
        }
    )
    save_history(sessions[-MAX_SESSIONS:], path)


def delete_session(started_at: float, path: Path = DEFAULT_HISTORY_PATH) -> bool:
    """Removes the session whose started_at matches. Returns whether one was removed."""
    sessions = load_history(path)
    remaining = [s for s in sessions if s.get("started_at") != started_at]
    if len(remaining) == len(sessions):
        return False
    save_history(remaining, path)
    return True
