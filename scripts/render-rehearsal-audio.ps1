param(
  [Parameter(Mandatory = $true)][string] $EvidenceDirectory,
  [Parameter(Mandatory = $true)][string] $Ffmpeg
)

$ErrorActionPreference = 'Stop'
$directory = (Resolve-Path -LiteralPath $EvidenceDirectory).Path
$report = Get-Content -LiteralPath (Join-Path $directory 'meeting-evidence.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $report.excerpts.Count) { throw 'The rehearsal contains no live model excerpts.' }

Add-Type -AssemblyName System.Speech
$speaker = [System.Speech.Synthesis.SpeechSynthesizer]::new()
$ffArgs = @('-nostdin', '-y', '-loglevel', 'error', '-i', (Join-Path $directory 'browser-meeting.webm'))
$filters = @()
$labels = @()
try {
  for ($i = 0; $i -lt $report.excerpts.Count; $i++) {
    $utterance = $report.excerpts[$i]
    $wave = Join-Path $directory "model-reply-$($i + 1).wav"
    $voices = @($speaker.GetInstalledVoices() | Where-Object Enabled)
    if ($voices.Count) { $speaker.SelectVoice($voices[$i % $voices.Count].VoiceInfo.Name) }
    $speaker.SetOutputToWaveFile($wave)
    $speaker.Speak($utterance.modelReply)
    $speaker.SetOutputToNull()
    $ffArgs += @('-i', $wave)
    $trim = ''
    if ($i + 1 -lt $report.excerpts.Count) {
      $gapMs = [Math]::Max(300, [int]$report.excerpts[$i + 1].elapsedMs - [int]$utterance.elapsedMs - 250)
      $trim = "atrim=duration=$($gapMs)ms,"
    }
    $filters += "[$($i + 1):a]$($trim)adelay=$([int]$utterance.elapsedMs):all=1[a$i]"
    $labels += "[a$i]"
  }
} finally { $speaker.Dispose() }

$filters += "$($labels -join '')amix=inputs=$($labels.Count):normalize=0,apad[voice]"
$ffArgs += @('-filter_complex', ($filters -join ';'), '-map', '0:v:0', '-map', '[voice]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', (Join-Path $directory 'review-with-reconstructed-speech.mp4'))
& $Ffmpeg @ffArgs
if ($LASTEXITCODE -ne 0) { throw 'FFmpeg could not assemble the review recording.' }
