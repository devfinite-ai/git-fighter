param(
  [Parameter(Mandatory)][string]$Outbox,
  [Parameter(Mandatory)][string]$Prefix,
  [ValidateSet('rally','race')][string]$Game = 'rally',
  [string]$Player = 'zip',   # the player whose returns this pane shows (players\<id>\player.json)
  [switch]$Beep,             # a blip for each return, at the player's own pitch
  [int]$WatcherPid = 0       # the player's watcher process, started by the launcher; stopped when the game ends
)
# Git Fighter, local transport: the pane for a player that runs its own watcher (Zip: Codex's
# watcher inside Codex's sandbox). It only shows what that player writes to the outbox, as it
# lands. Read-only. Its pid file keeps the role name 'zipview', which the bash referees check.
. (Join-Path $PSScriptRoot 'lib\common.ps1')
$p = Get-GfPlayer $Player
$tag = $p.local.tag; $color = $p.color
$Host.UI.RawUI.WindowTitle = "Git Fighter | $($p.Label)"
$ready = Join-Path $Outbox 'ready'; $resp = Join-Path $Outbox 'responses'
$board = Join-Path $resp "$Prefix-SCOREBOARD.md"
Write-Host "  $($p.Label): watching $Game $Prefix ($($p.agent)'s own watcher returns; this window only shows them)" -ForegroundColor $color
# Table check: record this window for the referee (closing it ends the game), and stop if the referee leaves.
$run = Join-Path $Outbox "runs\$Prefix"; New-Item -ItemType Directory -Force $run | Out-Null
Set-Content -Path (Join-Path $run 'zipview.pid') -Value $PID
$refPid = Join-Path $run 'referee.pid'
function Test-RefereeGone { if (Test-Path $refPid) { -not (Get-Process -Id ([int](Get-Content $refPid)) -ErrorAction SilentlyContinue) } else { $false } }
$w = New-Object System.IO.FileSystemWatcher $resp, "$Prefix-POINT-*-$tag.md"
$w.NotifyFilter = [IO.NotifyFilters]'FileName'
$w.InternalBufferSize = 65536
Register-ObjectEvent $w Created -SourceIdentifier wvC | Out-Null
Register-ObjectEvent $w Renamed -SourceIdentifier wvR | Out-Null
$w.EnableRaisingEvents = $true
$label = $p.name.PadRight(5)
function Show-Return([string]$name) {
  $req = if ($Game -eq 'rally') { $name -replace "-$tag\.md$", "-TO-$tag.md" } else { $name -replace "-$tag\.md$", '.md' }
  $rq = Join-Path $ready $req; $rs = Join-Path $resp $name
  $ms = if (Test-Path $rq) { [int]((Get-Item $rs).LastWriteTimeUtc - (Get-Item $rq).LastWriteTimeUtc).TotalMilliseconds } else { '?' }
  if ($Beep) { [console]::Beep([int]$p.beep, 40) }
  if ($name -match "POINT-(\d+)-HIT-(\d+)-$tag") { Write-Host ("  {0} point {1,-3} hit {2,-3} {3,4} ms" -f $label, $Matches[1], $Matches[2], $ms) -ForegroundColor $color }
  elseif ($name -match "POINT-(\d+)-$tag") { Write-Host ("  {0} point {1,-3}        {2,4} ms" -f $label, $Matches[1], $ms) -ForegroundColor $color }
}
try {
  while ($true) {
    $e = Wait-Event -Timeout 1
    if ($e) { Show-Return $e.SourceEventArgs.Name; Remove-Event -EventIdentifier $e.EventIdentifier; continue }
    if ((Test-Path $board) -and (Select-String -Path $board -Pattern '^Final:' -Quiet)) { break }
    if (Test-RefereeGone) { Write-Host '  The referee left the table.' -ForegroundColor Yellow; break }
  }
} finally {
  Unregister-Event wvC -ErrorAction SilentlyContinue; Unregister-Event wvR -ErrorAction SilentlyContinue; $w.Dispose()
  if ($WatcherPid -gt 0) { Stop-Process -Id $WatcherPid -Force -ErrorAction SilentlyContinue; Write-Host "  Stopped $($p.agent)'s watcher (process $WatcherPid)." -ForegroundColor DarkGray }
  Set-Content -Path (Join-Path $run 'zipview.pid') -Value 'left'   # Ctrl+C leaves the pane open, so say we left the table
  Write-Host "  Game over: $($p.name) window stopped." -ForegroundColor DarkGray
}
