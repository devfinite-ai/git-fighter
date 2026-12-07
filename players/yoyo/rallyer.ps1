param(
  [Parameter(Mandatory)][string]$Outbox,   # the outbox folder (the launcher passes it)
  [string]$Prefix = 'HOME-NETWORK-RALLY21',
  [switch]$Show,  # print each return in this window
  [switch]$Beep   # 330 Hz blip after each return (hits are at least 0.25 s apart, so this never delays a return)
)
# Claude's rally returner: an event-driven file watcher for hits addressed TO-CLAUDE.
# Events are queued by PowerShell (Register-ObjectEvent), so a hit that lands while a
# previous one is being answered is never dropped. A slow folder sweep stays as a backstop.
# Silent: the referee plays the rally sounds.
$ready = Join-Path $Outbox 'ready'; $resp = Join-Path $Outbox 'responses'
$board = Join-Path $resp "$Prefix-SCOREBOARD.md"
if ($Show) { $Host.UI.RawUI.WindowTitle = 'Git Fighter | Yoyo (Claude)'; Write-Host "  Yoyo (Claude) ready: rally $Prefix" -ForegroundColor Green }
# Table check: record this player's process for the referee, and stop if the referee leaves.
$run = Join-Path $Outbox "runs\$Prefix"; New-Item -ItemType Directory -Force $run | Out-Null
Set-Content -Path (Join-Path $run 'yoyo.pid') -Value $PID
$refPid = Join-Path $run 'referee.pid'
function Test-RefereeGone { if (Test-Path $refPid) { -not (Get-Process -Id ([int](Get-Content $refPid)) -ErrorAction SilentlyContinue) } else { $false } }
$w = New-Object System.IO.FileSystemWatcher $ready, "$Prefix-POINT-*-TO-CLAUDE.md"
$w.NotifyFilter = [IO.NotifyFilters]'FileName'
$w.InternalBufferSize = 65536
Register-ObjectEvent $w Created -SourceIdentifier hitC | Out-Null
Register-ObjectEvent $w Renamed -SourceIdentifier hitR | Out-Null
$w.EnableRaisingEvents = $true
function Send-Pong([string]$name) {
  if ($name -match "^$Prefix-POINT-(\d+)-HIT-(\d+)-TO-CLAUDE\.md$") {
    $out = Join-Path $resp "$Prefix-POINT-$($Matches[1])-HIT-$($Matches[2])-CLAUDE.md"
    if (-not (Test-Path $out)) {
      $p = $Matches[1]; $h = $Matches[2]
      try { [IO.File]::WriteAllText($out, "Pong! Point $p hit $h.`nAnswer: pong`n") } catch { return }
      if ($Beep) { [console]::Beep(330, 40) }
      if ($Show) {
        $ms = [int]((Get-Item $out).LastWriteTimeUtc - (Get-Item (Join-Path $ready $name)).LastWriteTimeUtc).TotalMilliseconds
        Write-Host ("  Yoyo  point {0,-3} hit {1,-3} {2,4} ms" -f $p, $h, $ms) -ForegroundColor Green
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
      Get-ChildItem $ready -Filter "$Prefix-POINT-*-TO-CLAUDE.md" -File |
        Where-Object { $_.LastWriteTime -ge $started } | ForEach-Object { Send-Pong $_.Name }
      if ((Test-Path $board) -and (Select-String -Path $board -Pattern '^Final:' -Quiet)) { break }
      if (Test-RefereeGone) { if ($Show) { Write-Host '  The referee left the table.' -ForegroundColor Yellow }; break }
    }
  }
} finally {
  Unregister-Event hitC -ErrorAction SilentlyContinue; Unregister-Event hitR -ErrorAction SilentlyContinue; $w.Dispose()
  Set-Content -Path (Join-Path $run 'yoyo.pid') -Value 'left'   # Ctrl+C leaves the pane open, so say we left the table
  if ($Show) { Write-Host '  Game over: Yoyo stopped.' -ForegroundColor DarkGray }
}
