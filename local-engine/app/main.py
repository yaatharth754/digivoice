from __future__ import annotations

import importlib.util
import logging
from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from . import assistant, stt, tts
from .config import settings
from .ollama_client import ollama
from .schemas import (
    AssistantResponse,
    ResetRequest,
    ResultRequest,
    SpeakRequest,
    TurnRequest,
)
from .security import guard_request, require_pairing

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("digi.engine")

VERSION = "0.1.0"


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Load cached Whisper weights before the first tap so transcription is fast.
    await stt.warmup()
    yield


app = FastAPI(
    title="Digi Local Engine",
    version=VERSION,
    docs_url=None,
    redoc_url=None,
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-Digi-Pairing"],
    expose_headers=["X-Digi-Voice"],
    allow_credentials=False,
    max_age=600,
)


@app.middleware("http")
async def request_guard(request: Request, call_next):
    try:
        await guard_request(request)
    except HTTPException as exc:
        return JSONResponse(
            {"error": {"code": "origin_rejected", "message": exc.detail}},
            status_code=exc.status_code,
        )
    return await call_next(request)


@app.exception_handler(Exception)
async def unhandled_error(request: Request, exc: Exception):
    log.exception("Unhandled engine error on %s", request.url.path)
    return JSONResponse(
        {"error": {"code": "engine_error", "message": "The local engine hit an unexpected error."}},
        status_code=500,
    )


def _failure(code: str, message: str, status: int = 503) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


@app.get("/health")
async def health() -> dict[str, Any]:
    ollama_health = await ollama.health()
    return {
        "ok": True,
        "version": VERSION,
        "transport": "https" if settings.tls_enabled else "http",
        "model": settings.model,
        "fallback_model": settings.fallback_model,
        "ollama": ollama_health,
        "whisper": {
            "available": stt.available(),
            "model": settings.whisper_model,
        },
        "piper": {
            "available": tts.piper_available(),
            "engine": tts.piper_engine(),
            "voices": settings.available_voices(),
            "browser_fallback": True,
        },
        "pairing_configured": bool(settings.token),
    }


@app.post(
    "/transcribe",
    dependencies=[Depends(require_pairing)],
)
async def transcribe_audio(file: UploadFile = File(...)) -> dict[str, Any]:
    content_type = (file.content_type or "").lower()
    suffix = {
        "audio/webm": ".webm",
        "audio/ogg": ".ogg",
        "audio/wav": ".wav",
        "audio/x-wav": ".wav",
        "audio/mp4": ".mp4",
        "audio/mpeg": ".mp3",
    }.get(content_type, ".webm")
    data = await file.read(settings.max_upload_bytes + 1)
    if len(data) > settings.max_upload_bytes:
        return _failure(
            "recording_too_large",
            "The recording is too long. Keep it under 20 seconds.",
            413,
        )
    try:
        transcript = await stt.transcribe(data, suffix)
    except stt.TranscriptionError as exc:
        return _failure("transcription_failed", str(exc))
    return transcript


@app.post("/assistant/turn", response_model=AssistantResponse, dependencies=[Depends(require_pairing)])
async def assistant_turn(body: TurnRequest) -> AssistantResponse:
    return await assistant.turn(body.transcript, body.session_id, body.context)


@app.post("/assistant/result", response_model=AssistantResponse, dependencies=[Depends(require_pairing)])
async def assistant_result(body: ResultRequest) -> AssistantResponse:
    return await assistant.result(
        body.session_id,
        body.proposal_id,
        body.ok,
        body.result,
        body.error,
    )


@app.post("/assistant/reset", dependencies=[Depends(require_pairing)])
async def assistant_reset(body: ResetRequest) -> dict[str, bool]:
    await assistant.reset(body.session_id)
    return {"ok": True}


@app.post("/speak", dependencies=[Depends(require_pairing)])
async def speak(body: SpeakRequest):
    try:
        audio, voice = await tts.synthesize(body.text, body.voice)
    except tts.TTSUnavailable as exc:
        return _failure("tts_unavailable", str(exc))
    return Response(
        audio,
        media_type="audio/wav",
        headers={
            "X-Digi-Voice": voice,
            "Cache-Control": "no-store",
            "Content-Length": str(len(audio)),
        },
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=settings.host,
        port=settings.port,
        ssl_certfile=settings.tls_cert or None,
        ssl_keyfile=settings.tls_key or None,
        log_level="info",
    )
