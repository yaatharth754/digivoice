from __future__ import annotations

import asyncio
import re
from typing import Any

import httpx

from .config import settings


class OllamaUnavailable(RuntimeError):
    pass


class OllamaClient:
    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._model_cache: tuple[str, float] | None = None

    async def _tags(self) -> list[str]:
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(f"{settings.ollama_url}/api/tags")
                response.raise_for_status()
                return [entry.get("name", "") for entry in response.json().get("models", [])]
        except (httpx.HTTPError, ValueError) as exc:
            raise OllamaUnavailable("Ollama is not reachable on 127.0.0.1:11434.") from exc

    async def health(self) -> dict[str, Any]:
        try:
            tags = await self._tags()
        except OllamaUnavailable:
            return {
                "reachable": False,
                "model_available": False,
                "fallback_available": False,
                "active_model": settings.model,
            }
        return {
            "reachable": True,
            "model_available": settings.model in tags,
            "fallback_available": settings.fallback_model in tags,
            "active_model": settings.model
            if settings.model in tags
            else settings.fallback_model
            if settings.fallback_model in tags
            else settings.model,
        }

    async def resolve_model(self) -> str:
        now = asyncio.get_running_loop().time()
        if self._model_cache and now - self._model_cache[1] < 30:
            return self._model_cache[0]
        tags = await self._tags()
        if settings.model in tags:
            model = settings.model
        elif settings.fallback_model in tags:
            model = settings.fallback_model
        else:
            raise OllamaUnavailable(
                f"Neither {settings.model} nor {settings.fallback_model} is installed. "
                "Run: ollama pull qwen3:4b"
            )
        self._model_cache = (model, now)
        return model

    def _payload(self, model: str, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "stream": False,
            "options": {
                "temperature": settings.temperature,
                "num_ctx": settings.num_ctx,
                "num_predict": settings.num_predict,
            },
        }
        if tools:
            payload["tools"] = tools
        if model.startswith("qwen3"):
            payload["think"] = False
        return payload

    async def chat(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
    ) -> tuple[dict[str, Any], str]:
        async with self._lock:
            model = await self.resolve_model()
            try:
                async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
                    response = await client.post(
                        f"{settings.ollama_url}/api/chat",
                        json=self._payload(model, messages, tools),
                    )
                    if response.status_code == 404:
                        raise OllamaUnavailable(
                            f"Model {model} is missing. Run: ollama pull {model}"
                        )
                    response.raise_for_status()
                    message = response.json().get("message") or {}
            except httpx.HTTPError as exc:
                raise OllamaUnavailable("The local model did not respond in time.") from exc
        message["content"] = _clean_content(message.get("content", ""))
        return message, model


def _clean_content(content: str) -> str:
    if "</think>" in content:
        content = content.rsplit("</think>", 1)[-1]
    content = re.sub(r"^```(?:json)?\s*|\s*```$", "", content.strip())
    return content.strip()


ollama = OllamaClient()
