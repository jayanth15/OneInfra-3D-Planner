from __future__ import annotations

import asyncio
from collections import defaultdict
from typing import Any


class PlanEventBus:
    """In-process async pub/sub bus notifying open Studio browser tabs of project mutations."""

    def __init__(self) -> None:
        self._subscribers: dict[str, set[asyncio.Queue[dict[str, Any]]]] = defaultdict(set)

    def subscribe(self, slug: str) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=32)
        self._subscribers[slug].add(q)
        return q

    def unsubscribe(self, slug: str, q: asyncio.Queue[dict[str, Any]]) -> None:
        subs = self._subscribers.get(slug)
        if not subs:
            return
        subs.discard(q)
        if not subs:
            self._subscribers.pop(slug, None)

    def publish(self, slug: str, payload: dict[str, Any]) -> None:
        subs = list(self._subscribers.get(slug, ()))
        for q in subs:
            try:
                q.put_nowait(payload)
            except asyncio.QueueFull:
                try:
                    q.get_nowait()
                    q.put_nowait(payload)
                except Exception:
                    pass


plan_events = PlanEventBus()
