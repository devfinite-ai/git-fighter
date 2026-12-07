param(
  [Parameter(Mandatory)][string]$Outbox,   # the outbox folder (the launcher passes it)
  [Parameter(Mandatory)][string]$Prefix,
  [int]$MinMs = 15,
  [int]$MaxMs = 45
)
# Git Fighter: a scripted stand-in for Zip (Codex), for self-tests and offline demos. It answers
# rally hits addressed TO-CODEX after a random 15-45 ms, roughly Codex's own speed. Not Codex:
# use -Zip auto for a real game. Stops when the scoreboard says Final.
$ready = Join-Path $Outbox 'ready'; $resp = Join-Path $Outbox 'responses'
$board = Join-Path $resp "$Prefix-SCOREBOARD.md"
$w = New-Object System.IO.FileSystemWatcher $ready, "$Prefix-POINT-*-TO-CODEX.md"
$w.NotifyFilter = [IO.NotifyFilters]'FileName'
$w.InternalBufferSize = 65536
Register-ObjectEvent $w Created -SourceIdentifier fzC | Out-Null
Register-ObjectEvent $w Renamed -SourceIdentifier fzR | Out-Null
$w.EnableRaisingEvents = $true
$rng = [Random]::new()
function Send-Pong([string]$name) {
  if ($name -match "^$Prefix-POINT-(\d+)-HIT-(\d+)-TO-CODEX\.md$") {
    $out = Join-Path $resp "$Prefix-POINT-$($Matches[1])-HIT-$($Matches[2])-CODEX.md"
    if (-not (Test-Path $out)) {
      Start-Sleep -Milliseconds $rng.Next($MinMs, $MaxMs + 1)
      try { [IO.File]::WriteAllText($out, "Pong! Point $($Matches[1]) hit $($Matches[2]).`nAnswer: pong`n") } catch { }
    }
  }
}
try {
  while ($true) {
    $e = Wait-Event -Timeout 1
    if ($e) { Send-Pong $e.SourceEventArgs.Name; Remove-Event -EventIdentifier $e.EventIdentifier; continue }
    if ((Test-Path $board) -and (Select-String -Path $board -Pattern '^Final:' -Quiet)) { break }
  }
} finally { Unregister-Event fzC -ErrorAction SilentlyContinue; Unregister-Event fzR -ErrorAction SilentlyContinue; $w.Dispose() }
