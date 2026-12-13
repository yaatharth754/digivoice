from __future__ import annotations

import json
import logging
import uuid
from typing import Any

from .conversation import PendingProposal, Session, conversations
from .ollama_client import OllamaUnavailable, ollama
from .prompts import SYSTEM_PROMPT
from .schemas import AssistantResponse, ConversationContext, ToolProposal
from .tool_definitions import TOOLS, tool_names

log = logging.getLogger("digi.assistant")


def _messages(session: Session, context: ConversationContext) -> list[dict[str, Any]]:
    system = SYSTEM_PROMPT
    if context.shop_name:
        system += f"\nThe active shop is {context.shop_name}."
    return [{"role": "system", "content": system}, *conversations.trim(session)]


def _tool_call(message: dict[str, Any]) -> tuple[str, dict[str, Any]] | None:
    calls = message.get("tool_calls") or []
    if not calls:
        return None
    call = calls[0]
    function = call.get("function") or call
    name = str(function.get("name") or "")
    arguments = function.get("arguments") or {}
    if isinstance(arguments, str):
        try:
            arguments = json.loads(arguments)
        except json.JSONDecodeError:
            arguments = {}
    if not isinstance(arguments, dict):
        arguments = {}
    return name, arguments


async def _respond(session: Session, context: ConversationContext) -> AssistantResponse:
    try:
        message, model = await ollama.chat(_messages(session, context), TOOLS)
    except OllamaUnavailable as exc:
        return AssistantResponse(type="error", message=str(exc), detail="ollama_unavailable")

    call = _tool_call(message)
    if call:
        name, arguments = call
        if name not in tool_names():
            log.warning("Rejected unknown tool proposal: %s", name)
            return AssistantResponse(
                type="error",
                message="That action is not part of the approved shop tools.",
                detail="unknown_tool",
                model=model,
            )
        proposal_id = uuid.uuid4().hex
        session.messages.append(message)
        session.pending[proposal_id] = PendingProposal(
            id=proposal_id,
            name=name,
            arguments=arguments,
            assistant_message=message,
        )
        return AssistantResponse(
            type="tool_call",
            message=(message.get("content") or "").strip(),
            proposal=ToolProposal(id=proposal_id, name=name, arguments=arguments),
            model=model,
        )

    content = (message.get("content") or "").strip()
    if not content:
        content = "I could not form a reliable answer from the shop records."
    session.messages.append({"role": "assistant", "content": content})
    return AssistantResponse(type="message", message=content, model=model)


async def turn(transcript: str, session_id: str, context: ConversationContext) -> AssistantResponse:
    session = await conversations.get(session_id)
    async with session.lock:
        session.messages.append({"role": "user", "content": transcript.strip()})
        return await _respond(session, context)


async def result(
    session_id: str,
    proposal_id: str,
    ok: bool,
    payload: dict[str, Any],
    error: str | None,
) -> AssistantResponse:
    session = await conversations.get(session_id)
    async with session.lock:
        pending = session.pending.pop(proposal_id, None)
        if not pending:
            return AssistantResponse(
                type="error",
                message="That action has expired. Please ask again.",
                detail="proposal_expired",
            )
        body = {
            "ok": ok,
            "tool": pending.name,
            "result": payload if ok else None,
            "error": None if ok else (error or "The authenticated backend rejected the action."),
        }
        session.messages.append(
            {
                "role": "tool",
                "tool_name": pending.name,
                "content": json.dumps(body, ensure_ascii=False),
            }
        )
        return await _respond(session, ConversationContext())


async def reset(session_id: str) -> None:
    await conversations.reset(session_id)
