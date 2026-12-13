$ErrorActionPreference = "Stop"
$voices = Join-Path $PSScriptRoot "voices"
New-Item -ItemType Directory -Force $voices | Out-Null

# Male voices: a calm British butler-style English voice and a male Hindi voice.
# Review each model card and license before redistributing the voice files.
$files = @(
  @{ Name = "hi_IN-rohan-medium.onnx"; Url = "https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/rohan/medium/hi_IN-rohan-medium.onnx" },
  @{ Name = "hi_IN-rohan-medium.onnx.json"; Url = "https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/rohan/medium/hi_IN-rohan-medium.onnx.json" },
  @{ Name = "en_GB-alan-medium.onnx"; Url = "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alan/medium/en_GB-alan-medium.onnx" },
  @{ Name = "en_GB-alan-medium.onnx.json"; Url = "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alan/medium/en_GB-alan-medium.onnx.json" }
)

foreach ($file in $files) {
  $target = Join-Path $voices $file.Name
  if (Test-Path $target) {
    Write-Host "Already present: $($file.Name)"
    continue
  }
  Write-Host "Downloading $($file.Name)"
  Invoke-WebRequest -Uri $file.Url -OutFile $target
}

Write-Host "Voices downloaded to $voices"
Write-Host "Review the model cards and license before distributing the voices." -ForegroundColor Yellow
