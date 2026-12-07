param(
  [Parameter(Mandatory)][string]$Outbox,
  [Parameter(Mandatory)][string]$Prefix,
  [Parameter(Mandatory)][string]$Transport,   # transports\<name>\transport.ps1 starts the referee process
  [string]$Game = 'rally',
  [ValidateSet('on','off')][string]$Sound = 'off',
  [string]$Left = 'zip',
  [string]$Right = 'yoyo',
  [switch]$NoAck,  # both players were started by the launcher: don't wait for an acknowledgement file
  [int]$Target = 21
)
# Git Fighter: the Referee window. Waits for the left player to acknowledge the rules (manual
# mode), asks the transport to start its referee process hidden (logging to
# <outbox>/runs/<prefix>/referee.log), then draws the court from that log until the game ends.
# Ctrl+C or closing this window ends the whole game.
. (Join-Path $PSScriptRoot 'lib\common.ps1')
. (Get-GfTransportFile $Transport)
$Host.UI.RawUI.WindowTitle = 'Git Fighter | Referee'
$L = Get-GfPlayer $Left; $R = Get-GfPlayer $Right
$ack = Join-Path $Outbox "responses\$Prefix-RULES.md"
Write-Host "  Git Fighter | $Game | $Prefix" -ForegroundColor Cyan
if ($NoAck) {
  Write-Host '  Both players were started by the launcher. Serving in 4 seconds ...' -ForegroundColor DarkGray
  Start-Sleep -Seconds 4
} else {
  Write-Host "  Waiting for $($L.Label) to acknowledge ready\$Prefix-RULES.md ..." -ForegroundColor DarkGray
  while (-not (Test-Path $ack)) { Start-Sleep -Milliseconds 500 }
  Write-Host "  $($L.name): $((Get-Content $ack -TotalCount 1))" -ForegroundColor $L.color
}

$run = Join-Path $Outbox "runs\$Prefix"; New-Item -ItemType Directory -Force $run | Out-Null
Set-Content -Path (Join-Path $run 'referee.pid') -Value $PID   # closing this window ends the game
$log = Join-Path $run 'referee.log'
New-Item -ItemType File -Force $log | Out-Null
$refProc = Start-TransportReferee @{ Outbox = $Outbox; Prefix = $Prefix; Game = $Game; Target = $Target; Run = $run; Log = $log; Left = $Left; Right = $Right }
$board = Join-Path $Outbox "responses\$Prefix-SCOREBOARD.md"
try {
  & (Join-Path $PSScriptRoot 'court.ps1') -Log $log -Title "Git Fighter | Referee | $Prefix" -Game $Game -Target $Target -Left $Left -Right $Right -Beep:($Sound -eq 'on')
} catch {
  # A crash in the court display ends the game (below); record why, so it isn't a mystery.
  Add-Content (Join-Path $run 'court-error.log') "$(Get-Date -Format o) $($_.Exception.Message) $($_.InvocationInfo.PositionMessage)"
  Write-Host "`n  The court display crashed: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "  Details: $(Join-Path $run 'court-error.log')" -ForegroundColor DarkGray
} finally {
  # Ctrl+C here ends the whole game, not just this display: stop the referee process and the
  # left player's watcher, and mark the board Final so the player panes stop too.
  $isFinal = (Test-Path $board) -and (Select-String -Path $board -Pattern '^Final:' -Quiet)
  if (-not $isFinal) {
    & $TaskKill /T /F /PID $refProc.Id 2>$null | Out-Null
    $zp = Get-Content (Join-Path $run 'zip.pid') -ErrorAction SilentlyContinue
    if ($zp -match '^\d+$') { Stop-Process -Id ([int]$zp) -Force -ErrorAction SilentlyContinue }
    $last = (Select-String $log -Pattern '^Point' -ErrorAction SilentlyContinue | Select-Object -Last 1).Line
    $m = if ($last) { [regex]::Match($last, '(\w+) (\d+) - (\d+) (\w+)$') } else { $null }
    $ls = if ($m -and $m.Success) { [int]$m.Groups[2].Value } else { 0 }
    $rs = if ($m -and $m.Success) { [int]$m.Groups[3].Value } else { 0 }
    $score = if ($m -and $m.Success) { $m.Value } else { "$($L.agent) 0 - 0 $($R.agent)" }
    [IO.File]::WriteAllText($board, "# Git Fighter: scoreboard`n`n$score`n`nFinal: the Referee was stopped. Game stopped at $score. No winner declared.`n")
    Set-Content (Join-Path $run 'STOP') 'stop'
    Add-Content $log "FINAL: the Referee was stopped. $score"
    Add-GfEvent $run ([ordered]@{ type = 'final'; winner = $null; stopped = $true; reason = 'the Referee was stopped'; scores = [ordered]@{ left = $ls; right = $rs } })
    Add-GfHistory $Outbox $Prefix $Game $Target $ls $rs 'stopped: the Referee was stopped'
    Write-Host "`n  Game stopped by the Referee at $score." -ForegroundColor Yellow
  }
}
