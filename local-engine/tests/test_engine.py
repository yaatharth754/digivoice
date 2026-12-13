from __future__ import annotations

import os

os.environ.setdefault("DIGI_ENGINE_TOKEN", "test-token")
os.environ.setdefault("DIGI_ALLOWED_ORIGINS", "http://localhost:3000")

import pytest
from fastapi.testclient import TestClient

from app import assistant
from app.main import app
from app.tool_definitions import READ_TOOLS, WRITE_TOOLS, tool_names
from app.tts import choose_voice, speech_text

client = TestClient(app)
HEADERS = {"X-Digi-Pairing": "test-token", "Origin": "http://localhost:3000"}


def test_health_is_no_store_and_does_not_expose_prompts() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["transport"] in ("http", "https")
    assert "system" not in str(body).lower()
    assert body["pairing_configured"] is True


def test_pairing_token_and_origin_are_enforced() -> None:
    assert client.post("/assistant/turn", json={"transcript": "hello", "session_id": "s"}).status_code == 401
    denied = client.post(
        "/assistant/turn",
        headers={**HEADERS, "Origin": "https://evil.example"},
        json={"transcript": "hello", "session_id": "s"},
    )
    assert denied.status_code == 403


def test_tool_catalogue_is_allowlisted_and_complete() -> None:
    assert {
        "get_today_sales",
        "get_daily_profit",
        "get_customer_outstanding",
        "record_customer_payment",
    } <= tool_names()
    assert "delete_record" not in tool_names()
    assert "generate_bill" in WRITE_TOOLS
    assert "get_today_sales" in READ_TOOLS


def test_hinglish_voice_selection() -> None:
    assert choose_voice("आज की बिक्री बताओ", "auto") == "hi"
    assert choose_voice("What is today's sale?", "auto") == "en"
    assert choose_voice("Aaj ki sale kitni hai batao", "auto") == "hi"
    assert choose_voice("Anything", "hi") == "hi"


def test_speech_text_expands_money_and_percent() -> None:
    assert speech_text("Total ₹1,319.85 across 2 bills.") == (
        "Total rupees 1,319.85 across 2 bills."
    )
    assert speech_text("Margin 22% on ORD-1042.") == (
        "Margin 22 percent on order 1042."
    )
    assert speech_text("  **Done**  ") == "Done"


def test_turn_proposes_an_allowlisted_tool_and_result_returns_a_reply(monkeypatch) -> None:
    calls = []

    async def first_chat(messages, tools=None):
        calls.append("turn")
        return (
            {
                "role": "assistant",
                "content": "",
                "tool_calls": [
                    {
                        "function": {
                            "name": "get_today_sales",
                            "arguments": {"period": "today"},
                        }
                    }
                ],
            },
            "qwen3:4b",
        )

    async def second_chat(messages, tools=None):
        calls.append("result")
        assert messages[-1]["role"] == "tool"
        return ({"role": "assistant", "content": "Aaj ki sale ₹1,250 hai."}, "qwen3:4b")

    monkeypatch.setattr(assistant.ollama, "chat", first_chat)
    response = client.post(
        "/assistant/turn",
        headers=HEADERS,
        json={"transcript": "aaj ki sale batao", "session_id": "test-session"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["type"] == "tool_call"
    assert body["proposal"]["name"] == "get_today_sales"

    monkeypatch.setattr(assistant.ollama, "chat", second_chat)
    final = client.post(
        "/assistant/result",
        headers=HEADERS,
        json={
            "session_id": "test-session",
            "proposal_id": body["proposal"]["id"],
            "ok": True,
            "result": {"revenuePaise": 125000, "orderCount": 1},
        },
    )
    assert final.status_code == 200
    assert final.json()["type"] == "message"
    assert "1,250" in final.json()["message"]
    assert calls == ["turn", "result"]


def test_unknown_tool_is_rejected(monkeypatch) -> None:
    async def chat(messages, tools=None):
        return (
            {
                "role": "assistant",
                "content": "",
                "tool_calls": [{"function": {"name": "run_sql", "arguments": {}}}],
            },
            "qwen3:4b",
        )

    monkeypatch.setattr(assistant.ollama, "chat", chat)
    response = client.post(
        "/assistant/turn",
        headers=HEADERS,
        json={"transcript": "drop tables", "session_id": "bad-tool"},
    )
    assert response.status_code == 200
    assert response.json()["type"] == "error"
    assert response.json()["detail"] == "unknown_tool"


def test_expired_proposal_cannot_be_executed(monkeypatch) -> None:
    async def chat(messages, tools=None):
        return ({"role": "assistant", "content": "Fine."}, "qwen3:4b")

    monkeypatch.setattr(assistant.ollama, "chat", chat)
    response = client.post(
        "/assistant/result",
        headers=HEADERS,
        json={
            "session_id": "expired",
            "proposal_id": "missing",
            "ok": True,
            "result": {},
        },
    )
    assert response.json()["type"] == "error"
    assert response.json()["detail"] == "proposal_expired"
