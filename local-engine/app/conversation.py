from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import Any

from .config import settings


@dataclass
class PendingProposal:
    id: str
    name: str
    arguments: dict[str, Any]
    assistant_message: dict[str, Any]


@dataclass
class Session:
    messages: list[dict[str, Any]] = field(default_factory=list)
    pending: dict[str, PendingProposal] = field(default_factory=dict)
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)


class ConversationStore:
    def __init__(self) -> None:
        self._sessions: dict[str, Session] = {}
        self._lock = asyncio.Lock()

    async def get(self, session_id: str) -> Session:
        async with self._lock:
            return self._sessions.setdefault(session_id, Session())

    async def reset(self, session_id: str) -> None:
        async with self._lock:
            self._sessions.pop(session_id, None)

    def trim(self, session: Session) -> list[dict[str, Any]]:
        limit = max(4, settings.history_turns * 2)
        messages = session.messages[-limit:]
        while messages and messages[0].get("role") == "tool":
            messages.pop(0)
        return messages


conversations = ConversationStore()
