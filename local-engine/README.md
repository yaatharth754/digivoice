# Digi AI local engine

Loopback-only FastAPI companion for Digi AI. It proposes allowlisted business
tools, transcribes speech locally with faster-whisper, and speaks with Piper.
It never receives Supabase credentials and never executes database writes.

## What it does

| Route | Purpose |
|---|---|
| `GET /health` | Model, Whisper, Piper and transport status |
| `POST /transcribe` | Audio → text (faster-whisper, CPU int8) |
| `POST /assistant/turn` | Transcript → reply or one tool proposal |
| `POST /assistant/result` | Backend tool result → final butler reply |
| `POST /speak` | Text → WAV (Piper) |
| `POST /assistant/reset` | Clear one conversation session |

All routes except `/health` require `X-Digi-Pairing`. The engine binds
`127.0.0.1` only.

## Windows setup

```powershell
# 1. Install Ollama and a model
winget install Ollama.Ollama
ollama pull qwen3:4b
# Optional fallback
ollama pull qwen2.5:3b

# 2. Python dependencies (includes the Piper wheel)
cd local-engine
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt

# 3. Voices (review their model cards before redistribution)
.\download-voices.ps1

# 4. Configuration
Copy-Item .env.example .env
# Set DIGI_ENGINE_TOKEN to a long random string.
# Add your deployed origin to DIGI_ALLOWED_ORIGINS.

# 5. Start
.\start.ps1
```

`piper-tts` 1.9+ ships a native Windows wheel and its phonemizer handles the
multi-codepoint IPA phonemes in the Hindi voice. The engine prefers that wheel
and falls back to a standalone CLI only when the wheel is absent.

The default voices are male: `en_GB-alan-medium` gives calm British English
(butler-style), and `hi_IN-rohan-medium` covers Hindi. `DIGI_TTS_LENGTH_SCALE`
defaults to `1.05` for a measured pace; set `1.0` for normal speed. Override the
voices with `DIGI_ENGLISH_VOICE` and `DIGI_HINDI_VOICE` (any name from the Piper
voice list). Review the Alan model card: it is All Rights Reserved and not
licensed for commercial use, so pick another voice before redistributing it.

Optional fallback: `.\install-piper.ps1` downloads the older 2023 standalone
Piper build. Keep it only if the Python wheel cannot be installed; that build
crashes on some Hindi phonemes such as `aɪ`, so it is not the default.

In another PowerShell window:

```powershell
.\health.ps1
```

The first `/transcribe` downloads `DIGI_WHISPER_MODEL` from Hugging Face.
For an offline shop PC, fetch it once while online:

```powershell
.\.venv\Scripts\python.exe -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8')"
```

Once cached, set `HF_HUB_OFFLINE=1` to skip the metadata check at startup.

Point the Next.js app at the engine with:

```
NEXT_PUBLIC_DIGI_ENGINE_URL=http://127.0.0.1:8765
NEXT_PUBLIC_DIGI_ENGINE_TOKEN=<same token as DIGI_ENGINE_TOKEN>
```

The public token is a local pairing value, not a database secret. It is still
rate-limited by loopback binding and strict origin checks.

## Browser transport (Path A1)

The deployed HTTPS app calls `http://127.0.0.1:8765` with
`fetch(..., { targetAddressSpace: "loopback" })`. Chromium browsers ask for
Local Network Access permission before allowing the request; the engine does
not add PNA preflight headers. Optional HTTPS mode is available by generating a
local certificate with `mkcert` and setting `DIGI_TLS_CERT` / `DIGI_TLS_KEY`.

Do not expose port 8765 or Ollama's 11434 to the LAN or internet.

## Tests

```powershell
$env:DIGI_ENGINE_TOKEN="test-token"
$env:DIGI_ALLOWED_ORIGINS="http://localhost:3000"
python -m pytest -q
```

The tests use a fake Ollama client. They do not download models, load
faster-whisper, or synthesize audio. Real latency and voice quality must be
measured on the target machine.

## Limitations

- CPU-only Qwen3 4B is slow; first token may take tens of seconds. Use
  `qwen2.5:3b` if it is too slow.
- Piper's Hindi voice will not pronounce every English word naturally. Hinglish
  sentences need listening tests; the browser voice is the fallback.
- faster-whisper `small` is a compromise. Switch to `base` for speed or `medium`
  for accuracy, then measure.
- The engine keeps conversations in memory only. Restarting clears them.
