param([Parameter(Mandatory)][string]$Outbox, [int]$Hours = 6)
# Git Fighter housekeeping: move old game files out of the outbox into <outbox>/archive/<date>/.
# Moves only, never deletes. Only game files (serves, returns, rules, scoreboards and run
# folders of Git Fighter and the earlier ping-pong games). Requests and handoffs about other
# work stay where they are, as does anything newer than -Hours (so a running game is safe),
# the match history, and the CLI PONG folder.
$outbox = (Resolve-Path $Outbox).Path
$cutoff = (Get-Date).AddHours(-$Hours)
$dest = Join-Path $outbox ("archive\" + (Get-Date -Format 'yyyy-MM-dd-HHmm'))
$game = 'HOME-NETWORK-(GF-|RALLY21|RACE21|GAME21|CODEX-PINGPONG|CLAUDE-SPEED-PING|CLAUDE-CHAT-RACE|CLI-MATCH-SCOREBOARD|CLAUDE-AGENT-TO-AGENT|CLAUDE-HELLO|CLAUDE-ROUNDTRIP)'
$moved = @{ ready = 0; responses = 0; runs = 0 }
foreach ($box in 'ready', 'responses') {
  $src = Join-Path $outbox $box
  $files = Get-ChildItem $src -File -ErrorAction SilentlyContinue | Where-Object {
    $_.Name -match "^$game" -and $_.Name -ne 'GIT-FIGHTER-HISTORY.md' -and $_.LastWriteTime -lt $cutoff }
  if ($files) {
    $to = Join-Path $dest $box; New-Item -ItemType Directory -Force $to | Out-Null
    $files | Move-Item -Destination $to
    $moved[$box] = @($files).Count
  }
}
$runs = Get-ChildItem (Join-Path $outbox 'runs') -Directory -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt $cutoff }
$skipped = @()
if ($runs) {
  $to = Join-Path $dest 'runs'; New-Item -ItemType Directory -Force $to | Out-Null
  foreach ($r in $runs) {
    # A folder still open in some process (for example a watcher another agent left running) is skipped.
    try { Move-Item -LiteralPath $r.FullName -Destination $to -ErrorAction Stop; $moved.runs++ } catch { $skipped += $r.Name }
  }
}
if ($skipped) { Write-Host "  Skipped run folders still in use: $($skipped -join ', ')" -ForegroundColor Yellow }
Write-Host ("  Archived {0} serve/request files, {1} reply files and {2} run folders older than {3} h." -f $moved.ready, $moved.responses, $moved.runs, $Hours) -ForegroundColor Green
if ($moved.ready + $moved.responses + $moved.runs) { Write-Host "  Moved to $dest (nothing was deleted)." -ForegroundColor DarkGray }
