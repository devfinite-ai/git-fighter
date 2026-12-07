param(
  [Parameter(Mandatory)][string]$Outbox,   # the outbox folder (the launcher passes it)
  [string]$Prefix = 'HOME-NETWORK-RACE21',
  [switch]$Show,   # print each return in this window
  [switch]$Beep    # beep 330 Hz after each return
)
# Git Fighter, race game: Yoyo's (Claude's) returner. An event-driven file watcher:
# PowerShell queues every event, so a serve that lands while another is being answered
# is never dropped. A once-a-second folder sweep stays as a backstop.
$ready = Join-Path $Outbox 'ready'; $resp = Join-Path $Outbox 'responses'
$board = Join-Path $resp "$Prefix-SCOREBOARD.md"
if ($Show) { $Host.UI.RawUI.WindowTitle = 'Git Fighter | Yoyo (Claude)'; Write-Host "  Yoyo (Claude) ready: race $Prefix" -ForegroundColor Green }
# Table check: record this player's process for the referee, and stop if the referee leaves.
$run = Join-Path $Outbox "runs\$Prefix"; New-Item -ItemType Directory -Force $run | Out-Null
Set-Content -Path (Join-Path $run 'yoyo.pid') -Value $PID
$refPid = Join-Path $run 'referee.pid'
function Test-RefereeGone { if (Test-Path $refPid) { -not (Get-Process -Id ([int](Get-Content $refPid)) -ErrorAction SilentlyContinue) } else { $false } }
$w = New-Object System.IO.FileSystemWatcher $ready, "$Prefix-POINT-*.md"
$w.NotifyFilter = [IO.NotifyFilters]'FileName'
$w.InternalBufferSize = 65536
Register-ObjectEvent $w Created -SourceIdentifier serveC | Out-Null
Register-ObjectEvent $w Renamed -SourceIdentifier serveR | Out-Null
$w.EnableRaisingEvents = $true
function Send-Pong([string]$name) {
  if ($name -match "^$Prefix-POINT-(\d+)\.md$") {
    $n = $Matches[1]
    $out = Join-Path $resp "$Prefix-POINT-$n-CLAUDE.md"
    if (-not (Test-Path $out)) {
      try { [IO.File]::WriteAllText($out, "Pong! Point $n.`nAnswer: pong`n") } catch { return }
      if ($Beep) { [console]::Beep(330, 60) }
      if ($Show) {
        $ms = [int]((Get-Item $out).LastWriteTimeUtc - (Get-Item (Join-Path $ready $name)).LastWriteTimeUtc).TotalMilliseconds
        Write-Host ("  Yoyo  point {0,-3}        {1,4} ms" -f $n, $ms) -ForegroundColor Green
      }
    }
  }
}
$started = (Get-Date).AddMinutes(-1); $lastSweep = Get-Date
try {
  while ($true) {
    $e = Wait-Event -Timeout 1
    if ($e) { Send-Pong $e.SourceEventArgs.Name; Remove-Event -EventIdentifier $e.EventIdentifier; continue }
    if (((Get-Date) - $lastSweep).TotalSeconds -ge 1) {
      $lastSweep = Get-Date
      Get-ChildItem $ready -Filter "$Prefix-POINT-*.md" -File |
        Where-Object { $_.LastWriteTime -ge $started } | ForEach-Object { Send-Pong $_.Name }
      if ((Test-Path $board) -and (Select-String -Path $board -Pattern '^Final:' -Quiet)) { break }
      if (Test-RefereeGone) { if ($Show) { Write-Host '  The referee left the table.' -ForegroundColor Yellow }; break }
    }
  }
} finally {
  Unregister-Event serveC -ErrorAction SilentlyContinue; Unregister-Event serveR -ErrorAction SilentlyContinue; $w.Dispose()
  Set-Content -Path (Join-Path $run 'yoyo.pid') -Value 'left'   # Ctrl+C leaves the pane open, so say we left the table
  if ($Show) { Write-Host '  Game over: Yoyo stopped.' -ForegroundColor DarkGray }
}
