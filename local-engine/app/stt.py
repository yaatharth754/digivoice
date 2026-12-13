from __future__ import annotations

import asyncio
import importlib.util
import logging
import tempfile
from pathlib import Path
from typing import Any

from .config import settings

log = logging.getLogger("digi.stt")

_model: Any | None = None
_model_lock = asyncio.Lock()


class TranscriptionError(RuntimeError):
    pass


def available() -> bool:
    return importlib.util.find_spec("faster_whisper") is not None


async def warmup() -> None:
    """Load the cached Whisper model at startup so the first tap is fast."""
    if not available():
        return
    try:
        await _load_model()
        log.info("faster-whisper %s is ready", settings.whisper_model)
    except Exception:
        log.exception("faster-whisper warmup failed")


async def _load_model() -> Any:
    global _model
    if _model is not None:
        return _model
    async with _model_lock:
        if _model is not None:
            return _model
        if not available():
            raise TranscriptionError(
                "faster-whisper is not installed. Run pip install -r requirements.txt."
            )
        from faster_whisper import WhisperModel

        _model = await asyncio.to_thread(
            WhisperModel,
            settings.whisper_model,
            device="cpu",
            compute_type=settings.whisper_compute,
        )
        return _model


def _transcribe_sync(path: Path) -> dict[str, Any]:
    segments, info = _model.transcribe(
        str(path),
        language=settings.whisper_language or None,
        beam_size=1,
        vad_filter=True,
        condition_on_previous_text=False,
    )
    text = " ".join(segment.text.strip() for segment in segments).strip()
    return {
        "text": text,
        "language": info.language,
        "language_probability": round(float(info.language_probability), 3),
        "duration": round(float(info.duration), 2),
    }


async def transcribe(data: bytes, suffix: str) -> dict[str, Any]:
    if len(data) == 0:
        raise TranscriptionError("The recording was empty.")
    if len(data) > settings.max_upload_bytes:
        raise TranscriptionError("The recording is too long. Keep it under 20 seconds.")
    model = await _load_model()
    if model is None:
        raise TranscriptionError("Speech recognition is unavailable.")
    path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as handle:
            handle.write(data)
            path = Path(handle.name)
        try:
            result = await asyncio.to_thread(_transcribe_sync, path)
        except TranscriptionError:
            raise
        except Exception as exc:
            raise TranscriptionError(
                "That recording could not be read. Please try again."
            ) from exc
        if not result["text"]:
            raise TranscriptionError("I could not hear a clear command. Please try again.")
        return result
    finally:
        if path:
            path.unlink(missing_ok=True)
