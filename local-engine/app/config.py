from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")


def _csv(name: str, default: str) -> list[str]:
    value = os.getenv(name, default)
    return [entry.strip().rstrip("/") for entry in value.split(",") if entry.strip()]


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


def _float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, str(default)))
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    host: str = os.getenv("DIGI_ENGINE_HOST", "127.0.0.1")
    port: int = _int("DIGI_ENGINE_PORT", 8765)
    token: str = os.getenv("DIGI_ENGINE_TOKEN", "")
    allowed_origins: list[str] = field(
        default_factory=lambda: _csv(
            "DIGI_ALLOWED_ORIGINS",
            "http://localhost:3000,http://127.0.0.1:3000",
        )
    )
    max_upload_bytes: int = _int("DIGI_MAX_UPLOAD_BYTES", 16 * 1024 * 1024)
    request_timeout_seconds: float = _float("DIGI_REQUEST_TIMEOUT", 180.0)

    ollama_url: str = os.getenv("DIGI_OLLAMA_URL", "http://127.0.0.1:11434")
    model: str = os.getenv("DIGI_AI_MODEL", "qwen3:4b")
    fallback_model: str = os.getenv("DIGI_AI_FALLBACK_MODEL", "qwen2.5:3b")
    temperature: float = _float("DIGI_AI_TEMPERATURE", 0.2)
    num_ctx: int = _int("DIGI_AI_NUM_CTX", 4096)
    num_predict: int = _int("DIGI_AI_NUM_PREDICT", 220)
    history_turns: int = _int("DIGI_AI_HISTORY_TURNS", 8)

    whisper_model: str = os.getenv("DIGI_WHISPER_MODEL", "small")
    whisper_compute: str = os.getenv("DIGI_WHISPER_COMPUTE", "int8")
    whisper_language: str = os.getenv("DIGI_WHISPER_LANGUAGE", "")

    piper_bin: str = os.getenv("DIGI_PIPER_BIN", "piper")
    voices_dir: Path = Path(os.getenv("DIGI_VOICES_DIR", str(ROOT / "voices")))
    generated_dir: Path = Path(os.getenv("DIGI_GENERATED_DIR", str(ROOT / "generated")))
    # Default to calm male voices: a British butler-style English voice and a
    # male Hindi voice. Override with any Piper voice name you prefer.
    hindi_voice: str = os.getenv("DIGI_HINDI_VOICE", "hi_IN-rohan-medium")
    english_voice: str = os.getenv("DIGI_ENGLISH_VOICE", "en_GB-alan-medium")
    # Slightly slower than default gives a measured, butler-like cadence.
    tts_length_scale: float = _float("DIGI_TTS_LENGTH_SCALE", 1.05)

    tls_cert: str = os.getenv("DIGI_TLS_CERT", "")
    tls_key: str = os.getenv("DIGI_TLS_KEY", "")

    @property
    def tls_enabled(self) -> bool:
        return bool(self.tls_cert and self.tls_key)

    def voice_paths(self, language: str) -> tuple[Path, Path] | None:
        name = self.hindi_voice if language == "hi" else self.english_voice
        model = self.voices_dir / f"{name}.onnx"
        config = self.voices_dir / f"{name}.onnx.json"
        return (model, config) if model.exists() and config.exists() else None

    def available_voices(self) -> dict[str, bool]:
        return {
            "hi": self.voice_paths("hi") is not None,
            "en": self.voice_paths("en") is not None,
        }


settings = Settings()
settings.generated_dir.mkdir(parents=True, exist_ok=True)
