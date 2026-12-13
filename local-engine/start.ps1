$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Write-Host "Created local-engine/.env from the example."
  Write-Host "Set DIGI_ENGINE_TOKEN to a long random value before pairing the app." -ForegroundColor Yellow
}

if (-not (Test-Path ".venv")) {
  python -m venv .venv
}

$python = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
& $python -m pip install --upgrade pip
& $python -m pip install -r requirements.txt

$piperModule = $false
try {
  & $python -c "import piper" 2>$null
  $piperModule = $LASTEXITCODE -eq 0
} catch {
  $piperModule = $false
}

$piperMarker = Join-Path $PSScriptRoot "tools\piper-path.txt"
if (Test-Path $piperMarker) {
  $piper = (Get-Content $piperMarker -Raw).Trim()
  if ($piper -and (Test-Path $piper)) {
    $env:DIGI_PIPER_BIN = $piper
  }
}
if (-not $piperModule -and -not (Test-Path $piperMarker) -and -not (Get-Command piper -ErrorAction SilentlyContinue)) {
  Write-Host "Piper is missing. Reinstall requirements, or run .\install-piper.ps1 as a fallback." -ForegroundColor Yellow
}

Write-Host "Checking Ollama..."
try {
  $tags = Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 4
  $names = $tags.models | ForEach-Object { $_.name }
  if ($names -notcontains "qwen3:4b" -and $names -notcontains "qwen2.5:3b") {
    Write-Host "No configured Qwen model found. Run: ollama pull qwen3:4b" -ForegroundColor Yellow
  }
} catch {
  Write-Host "Ollama is not running. Start it and run: ollama pull qwen3:4b" -ForegroundColor Yellow
}

if (-not (Test-Path "voices\hi_IN-rohan-medium.onnx")) {
  Write-Host "Piper voices are missing. Run: .\download-voices.ps1" -ForegroundColor Yellow
}

Write-Host "Starting Digi local engine on http://127.0.0.1:8765"
& $python -m app.main
