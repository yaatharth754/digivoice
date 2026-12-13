$ErrorActionPreference = "Stop"
$tools = Join-Path $PSScriptRoot "tools"
$piperDir = Join-Path $tools "piper"
$marker = Join-Path $tools "piper-path.txt"

$existing = if (Test-Path $marker) { (Get-Content $marker -Raw).Trim() } else { "" }
if ($existing -and (Test-Path $existing)) {
  Write-Host "Piper already installed: $existing"
  exit 0
}

New-Item -ItemType Directory -Force $tools | Out-Null
New-Item -ItemType Directory -Force $piperDir | Out-Null
$zip = Join-Path $tools "piper_windows_amd64.zip"
$url = "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip"

Write-Host "Downloading Piper for Windows..."
try {
  Invoke-WebRequest -Uri $url -OutFile $zip
  Expand-Archive -Path $zip -DestinationPath $piperDir -Force
} finally {
  Remove-Item $zip -ErrorAction SilentlyContinue
}

$exe = Get-ChildItem $piperDir -Recurse -Filter "piper.exe" | Select-Object -First 1
if (-not $exe) {
  Write-Error "Piper downloaded, but piper.exe was not found inside the archive."
}
$exe.FullName | Set-Content $marker -NoNewline
Write-Host "Piper installed: $($exe.FullName)"
Write-Host "Now run: .\download-voices.ps1"
