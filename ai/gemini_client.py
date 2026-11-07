"""Wraps the Gemini API behind a single ask(context, query) -> str function."""

from __future__ import annotations

import json
import logging
import os
import time
from pathlib import Path

from google import genai
from google.genai import errors, types
from dotenv import load_dotenv

logger = logging.getLogger(__name__)

_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
_KEYS_PATH = Path(__file__).resolve().parent.parent / "api_keys.json"

load_dotenv(_ENV_PATH)


def has_api_key() -> bool:
    return bool(os.environ.get("GEMINI_API_KEY", "").strip())


def get_current_key() -> str:
    return os.environ.get("GEMINI_API_KEY", "")


def mask_key(key: str) -> str:
    if len(key) <= 4:
        return "*" * len(key)
    return "*" * (len(key) - 4) + key[-4:]


def _load_saved_keys() -> list[str]:
    if not _KEYS_PATH.exists():
        return []
    return json.loads(_KEYS_PATH.read_text())


def _write_saved_keys(keys: list[str]) -> None:
    _KEYS_PATH.write_text(json.dumps(keys))


def list_saved_keys() -> list[dict]:
    """Returns every key the user can switch between.

    Keys set up before the multi-key list existed (just a bare
    GEMINI_API_KEY in .env, no entry in api_keys.json) are migrated in here
    so the active key always shows up with its own checkbox/delete control,
    instead of the list looking empty despite a key already being active.
    """
    current = get_current_key()
    keys = _load_saved_keys()
    if current and current not in keys:
        keys.append(current)
        _write_saved_keys(keys)

    return [
        {"key": k, "masked": mask_key(k), "active": k == current}
        for k in keys
    ]


def save_api_key(key: str, path: Path = _ENV_PATH) -> None:
    """Write/update GEMINI_API_KEY in .env, make it active immediately, and
    remember it in the saved-keys list for later switching."""
    key = key.strip()
    lines = []
    found = False
    if path.exists():
        for line in path.read_text().splitlines():
            if line.startswith("GEMINI_API_KEY="):
                lines.append(f"GEMINI_API_KEY={key}")
                found = True
            else:
                lines.append(line)
    if not found:
        lines.append(f"GEMINI_API_KEY={key}")
    path.write_text("\n".join(lines) + "\n")
    os.environ["GEMINI_API_KEY"] = key

    if key:
        keys = _load_saved_keys()
        if key not in keys:
            keys.append(key)
            _write_saved_keys(keys)


def set_active_key(key: str) -> None:
    """Switch the active key to one already in the saved list."""
    save_api_key(key)


def remove_saved_key(key: str) -> None:
    keys = _load_saved_keys()
    if key not in keys:
        return
    keys.remove(key)
    _write_saved_keys(keys)
    if get_current_key() == key:
        save_api_key(keys[0] if keys else "")

_SYSTEM_INSTRUCTIONS = (
    "You are a screen-watching assistant. You are given recent OCR-extracted "
    "text from the user's screen as context, followed by a question. Answer "
    "using that context; if it doesn't contain enough information, say so "
    "plainly rather than guessing."
)

_DEFAULT_MODEL = "gemini-3.5-flash"
_FALLBACK_MESSAGE = "Sorry, I couldn't reach Gemini right now. Please try again."
_RETRY_BACKOFF_S = (1.0, 3.0)  # one entry per retry attempt


class GeminiClient:
    def __init__(self, model_name: str = _DEFAULT_MODEL, api_key: str | None = None) -> None:
        api_key = api_key or os.environ.get("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError(
                "GEMINI_API_KEY not set. Put it in a .env file or environment variable."
            )
        self._client = genai.Client(api_key=api_key)
        self._model_name = model_name

    def ask(self, context: str, query: str, timeout_s: float = 30.0) -> str:
        """Send `context` + `query` to Gemini; never raises on network/API failure.

        Retries on ServerError (503/504 "temporarily overloaded, try again")
        since those are explicitly transient; anything else (bad key, bad
        request) fails immediately since retrying won't help.
        """
        prompt = f"--- Screen context ---\n{context}\n--- End context ---\n\nQuestion: {query}"
        config = types.GenerateContentConfig(
            system_instruction=_SYSTEM_INSTRUCTIONS,
            http_options=types.HttpOptions(timeout=int(timeout_s * 1000)),
        )

        attempts = len(_RETRY_BACKOFF_S) + 1
        for attempt in range(attempts):
            try:
                response = self._client.models.generate_content(
                    model=self._model_name, contents=prompt, config=config
                )
                return response.text.strip()
            except errors.ServerError as exc:
                if attempt < attempts - 1:
                    wait = _RETRY_BACKOFF_S[attempt]
                    logger.warning(
                        "Gemini transient error (attempt %d/%d), retrying in %.0fs: %s",
                        attempt + 1, attempts, wait, exc,
                    )
                    time.sleep(wait)
                    continue
                logger.exception("Gemini request failed after retries")
            except Exception:
                logger.exception("Gemini request failed")
                break

        return _FALLBACK_MESSAGE
