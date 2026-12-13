from __future__ import annotations

import asyncio
import importlib.util
import logging
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Literal

from .config import settings

log = logging.getLogger("digi.tts")

HINGLISH_MARKERS = {
    "aaj",
    "kal",
    "kya",
    "hai",
    "hain",
    "hue",
    "hui",
    "hua",
    "kitna",
    "kitni",
    "kaise",
    "kaun",
    "kaunse",
    "karo",
    "kar",
    "do",
    "de",
    "dega",
    "mujhe",
    "mera",
    "mere",
    "bhai",
    "yaar",
    "nahi",
    "nahin",
    "haan",
    "achha",
    "theek",
    "batao",
    "bata",
    "dikhao",
    "chahiye",
    "paisa",
    "paisay",
    "paise",
    "rupaye",
    "baaki",
    "baki",
    "udhaar",
    "udhar",
    "kamai",
    "munafa",
    "sabse",
    "zyada",
    "wala",
    "wale",
    "khel",
}

Voice = Literal["hi", "en"]


def speech_text(text: str) -> str:
    """Turn a written reply into words Piper reads naturally."""
    spoken = re.sub(r"₹\s?", "rupees ", text)
    spoken = spoken.replace("%", " percent")
    spoken = re.sub(r"\bORD-", "order ", spoken)
    spoken = re.sub(r"\bINV-", "invoice ", spoken)
    spoken = re.sub(r"[–—]", ", ", spoken)
    spoken = re.sub(r"[*_`]", "", spoken)
    return " ".join(spoken.split())


class TTSUnavailable(RuntimeError):
    pass


def _python_piper() -> bool:
    return (
        importlib.util.find_spec("piper_tts") is not None
        or importlib.util.find_spec("piper") is not None
    )


def piper_available() -> bool:
    # Prefer the pip wheel: piper-tts 1.9+ handles multi-codepoint Hindi
    # phonemes, while the older standalone 2023 CLI crashes on them.
    if _python_piper():
        return True
    if Path(settings.piper_bin).exists():
        return True
    return shutil.which(settings.piper_bin) is not None


def piper_engine() -> str:
    return "python" if _python_piper() else "cli"


def _piper_command(model: Path, output: Path, input_file: Path) -> list[str]:
    speed = str(settings.tts_length_scale)
    if _python_piper():
        return [
            sys.executable,
            "-m",
            "piper_tts",
            "-m",
            str(model),
            "-f",
            str(output),
            "-i",
            str(input_file),
            "--length-scale",
            speed,
        ]
    return [
        settings.piper_bin,
        "--model",
        str(model),
        "--output_file",
        str(output),
        "--input_file",
        str(input_file),
        "--length_scale",
        speed,
    ]


def choose_voice(text: str, requested: str = "auto") -> Voice:
    if requested in ("hi", "en"):
        return requested  # type: ignore[return-value]
    letters = [char for char in text if char.isalpha()]
    if letters:
        devanagari = sum(1 for char in letters if "\u0900" <= char <= "\u097f")
        if devanagari / len(letters) >= 0.12:
            return "hi"
    words = re.findall(r"[a-zA-Z]+", text.lower())
    if sum(1 for word in words if word in HINGLISH_MARKERS) >= 2:
        return "hi"
    return "en"


def _synthesize_sync(text: str, voice: Voice) -> bytes:
    if not piper_available():
        raise TTSUnavailable(
            "Piper is not installed or DIGI_PIPER_BIN is wrong. Browser speech will be used."
        )
    paths = settings.voice_paths(voice)
    if not paths:
        raise TTSUnavailable(
            f"The {voice} voice is missing from local-engine/voices. "
            "Run the voice download script."
        )
    model, _config = paths
    spoken = speech_text(text)
    if not spoken:
        raise TTSUnavailable("There is nothing to speak.")
    output: Path | None = None
    input_file: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            delete=False, suffix=".wav", dir=settings.generated_dir
        ) as handle:
            output = Path(handle.name)
        # Piper's stdin uses the console code page on Windows. A UTF-8 input
        # file avoids mojibake for Devanagari and other non-ASCII replies.
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            delete=False,
            suffix=".txt",
            dir=settings.generated_dir,
        ) as handle:
            handle.write(spoken)
            input_file = Path(handle.name)
        result = subprocess.run(
            _piper_command(model, output, input_file),
            text=True,
            encoding="utf-8",
            errors="replace",
            capture_output=True,
            timeout=60,
            check=False,
        )
        if result.returncode != 0 or not output.exists():
            log.warning(
                "Piper failed (code %s): %s",
                result.returncode,
                (result.stderr or "").strip()[-400:],
            )
            raise TTSUnavailable("Piper could not synthesize this reply.")
        audio = output.read_bytes()
        if len(audio) < 44:
            raise TTSUnavailable("Piper returned an empty audio file.")
        return audio
    except subprocess.TimeoutExpired as exc:
        raise TTSUnavailable("Piper took too long to speak.") from exc
    finally:
        if output:
            output.unlink(missing_ok=True)
        if input_file:
            input_file.unlink(missing_ok=True)


async def synthesize(text: str, requested: str = "auto") -> tuple[bytes, Voice]:
    voice = choose_voice(text, requested)
    audio = await asyncio.to_thread(_synthesize_sync, text, voice)
    return audio, voice
