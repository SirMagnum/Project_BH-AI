"""Rolling, deduplicated buffer of OCR text, bounded by count and age."""

from __future__ import annotations

import difflib
import logging
import time
from collections import deque

from common.types import ContextEntry

logger = logging.getLogger(__name__)


class ContextBuffer:
    def __init__(
        self,
        max_entries: int = 200,
        max_age_s: float = 900.0,
        similarity_threshold: float = 0.92,
    ) -> None:
        self.max_entries = max_entries
        self.max_age_s = max_age_s
        self.similarity_threshold = similarity_threshold
        self._entries: "deque[ContextEntry]" = deque()

    def add(self, text: str, timestamp: float | None = None) -> bool:
        """Append `text` unless it's empty or near-identical to the last entry.

        Returns whether it was actually added.
        """
        text = text.strip()
        if not text:
            return False
        timestamp = timestamp if timestamp is not None else time.time()

        if self._entries:
            last = self._entries[-1]
            similarity = difflib.SequenceMatcher(None, last.text, text).ratio()
            if similarity >= self.similarity_threshold:
                logger.debug("Skipping near-duplicate entry (similarity=%.3f)", similarity)
                return False

        self._entries.append(ContextEntry(timestamp=timestamp, text=text))
        self._trim(timestamp)
        return True

    def _trim(self, now: float) -> None:
        while self._entries and (now - self._entries[0].timestamp) > self.max_age_s:
            self._entries.popleft()
        while len(self._entries) > self.max_entries:
            self._entries.popleft()

    def get_context(self) -> str:
        return "\n\n".join(entry.text for entry in self._entries)

    def entries(self) -> list[ContextEntry]:
        return list(self._entries)

    def clear(self) -> None:
        self._entries.clear()

    def __len__(self) -> int:
        return len(self._entries)
