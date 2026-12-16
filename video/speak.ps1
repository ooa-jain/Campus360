# Turns script.json into one .wav per line, using a voice built into Windows. Works offline.
param([string]$Out, [string]$Voice = 'Heera', [double]$Rate = 1.0)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Wait-Op($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(); $t.Result }

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$pick = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -like "*$Voice*" } | Select-Object -First 1
if ($pick) { $synth.Voice = $pick } else { Write-Host "Voice $Voice was not found, using the default." }
$synth.Options.SpeakingRate = $Rate

New-Item -ItemType Directory -Force $Out | Out-Null
$lines = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'script.json')) | ConvertFrom-Json
foreach ($l in $lines) {
    $text = if ($l.speak) { $l.speak } else { $l.text }
    $stream = Wait-Op ($synth.SynthesizeTextToStreamAsync($text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
    $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
    $null = Wait-Op ($reader.LoadAsync([uint32]$stream.Size)) ([uint32])
    $bytes = New-Object byte[] $stream.Size
    $reader.ReadBytes($bytes)
    [IO.File]::WriteAllBytes((Join-Path $Out "$($l.id).wav"), $bytes)
}
Write-Host "Voice: $($synth.Voice.DisplayName), $($lines.Count) lines"
