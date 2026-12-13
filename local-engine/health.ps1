$ErrorActionPreference = "Stop"
$envPath = Join-Path $PSScriptRoot ".env"
if (-not (Test-Path $envPath)) {
  Write-Error "local-engine/.env is missing. Run start.ps1 first."
}
$token = (Get-Content $envPath | Where-Object { $_ -match '^DIGI_ENGINE_TOKEN=' } | Select-Object -First 1) -replace '^DIGI_ENGINE_TOKEN=', ''
$port = (Get-Content $envPath | Where-Object { $_ -match '^DIGI_ENGINE_PORT=' } | Select-Object -First 1) -replace '^DIGI_ENGINE_PORT=', ''
if (-not $port) { $port = "8765" }
$health = Invoke-RestMethod -Uri "http://127.0.0.1:$port/health" -TimeoutSec 8
$health | ConvertTo-Json -Depth 8
