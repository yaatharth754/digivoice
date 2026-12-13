from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    role: Literal["system", "user", "assistant", "tool"]
    content: str = ""


class ConversationContext(BaseModel):
    """Only non-secret context the browser already owns."""

    language: Literal["auto", "en", "hi", "hinglish"] = "auto"
    shop_name: str | None = None


class TurnRequest(BaseModel):
    transcript: str = Field(min_length=1, max_length=2000)
    session_id: str = Field(min_length=1, max_length=120)
    context: ConversationContext = ConversationContext()


class ToolProposal(BaseModel):
    id: str
    name: str
    arguments: dict[str, Any] = Field(default_factory=dict)


class AssistantResponse(BaseModel):
    type: Literal["message", "tool_call", "error"]
    message: str = ""
    proposal: ToolProposal | None = None
    model: str = ""
    detail: str | None = None


class ResultRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=120)
    proposal_id: str = Field(min_length=1, max_length=120)
    ok: bool
    result: dict[str, Any] = Field(default_factory=dict)
    error: str | None = Field(default=None, max_length=1000)


class SpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    voice: Literal["auto", "hi", "en"] = "auto"


class ResetRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=120)
