param(
  [Parameter(Mandatory)][string]$Outbox,
  [Parameter(Mandatory)][string]$Prefix,
  [Parameter(Mandatory)][ValidateSet('left', 'right')][string]$Seat,
  [Parameter(Mandatory)][string]$Player,     # players\<id>\player.json
  [ValidateSet('low', 'medium', 'high')][string]$Effort = 'low',   # fills {effort} in the player's CLI arguments
  [switch]$SitOut,                           # this player sits out every point (turned off on the start screen)
  [string]$Opponent = ''                     # the other seat's player id: like for like (watcher vs watcher)
)
# Git Fighter, CLI transport: one player pane. For each point the referee serves, this pane
# calls its player's CLI with a ping and reports the reply and how long it took. The command,
# its arguments and its sign-in check come from the player's manifest (cli block):
#   Zip  (Codex):  codex exec, read-only sandbox, ephemeral.
#   Yoyo (Claude): claude -p with no tools and no saved session, in Git Fighter's own Claude
#                  config dir (CLAUDE_CONFIG_DIR, set for this process only).
# Silent. No reply text beyond the one pong line is shown; nothing is logged but the timing.
. (Join-Path (Split-Path $PSScriptRoot -Parent | Split-Path -Parent) 'client\lib\common.ps1')
$p = Get-GfPlayer $Player
$name = $p.name; $color = $p.color
$Host.UI.RawUI.WindowTitle = "Git Fighter | $($p.Label)"
$run = Join-Path $Outbox "runs\$Prefix"; New-Item -ItemType Directory -Force $run | Out-Null
$pidFile = Join-Path $run "seat-$Seat.pid"
Set-Content -Path $pidFile -Value $PID
$refPid = Join-Path $run 'referee.pid'
$board = Join-Path $Outbox "responses\$Prefix-SCOREBOARD.md"
$exe = Find-GfFile $p.cli.exe
$null = Set-GfPlayerEnv $p   # this pane's process only; gone when the pane closes
# Watcher players (cli.watcher, e.g. Bolt/Grok) have no CLI this PC can call: their agent wrote a
# watcher script once, and it answers pings through the outbox. This pane starts it hidden,
# serves ready\<Prefix>-POINT-N.md each point and times the agent's -POINT-N-<TAG>.md return.
$opp = if ($Opponent) { Get-GfPlayer $Opponent } else { $null }
$w = if (Test-GfUsesWatcher $p $opp) { $p.cli.watcher } else { $null }; $watchProc = $null
if ($w -and -not $SitOut) {
  $ws = Join-Path $p.Dir $w.script
  if (Test-Path $ws) {
    $watchProc = Start-Process $PSExe -WindowStyle Hidden -PassThru -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass',
      '-File', "`"$ws`"", '-Outbox', "`"$Outbox`"", '-Prefix', $Prefix)
    Set-Content (Join-Path $run "watcher-$Seat.pid") $watchProc.Id
  }
}
$utf8 = New-Object System.Text.UTF8Encoding($false)
function Invoke-WatcherPoint([int]$n) {
  $ping = Join-Path $Outbox "ready\$Prefix-POINT-$n.md"
  $ret = Join-Path $Outbox "responses\$Prefix-POINT-$n-$($w.tag).md"
  if (-not (Test-Path $ping)) {
    $stage = Join-Path $Outbox "ready\.staging-$Prefix-$n-$Seat"
    [IO.File]::WriteAllText($stage, "Ping! Point $n.`n", $utf8); Move-Item $stage $ping -Force   # atomic serve
  }
  $sw = [Diagnostics.Stopwatch]::StartNew(); $limit = [int]$(if ($w.timeoutSec) { $w.timeoutSec } else { 30 })
  while (-not (Test-Path $ret) -and $sw.Elapsed.TotalSeconds -lt $limit) {
    if (Test-Over) { break }
    if ($watchProc -and $watchProc.HasExited) { break }
    Start-Sleep -Milliseconds 20
  }
  $ms = [int]$sw.Elapsed.TotalMilliseconds
  if (-not (Test-Path $ret)) {
    $why = if ($watchProc -and $watchProc.HasExited) { 'watcher-stopped' } else { 'timeout' }
    return @{ mode = $why; ec = -1; ms = $ms; out = @("(no return from $($p.agent)'s watcher)") }
  }
  Start-Sleep -Milliseconds 50   # let the writer finish
  $lines = @(([IO.File]::ReadAllText($ret) -replace "`r", '').TrimEnd("`n").Split("`n"))
  $ok = $lines.Count -eq 2 -and $lines[0] -ceq "Pong! Point $n." -and $lines[1] -ceq 'Answer: pong'
  @{ mode = 'watcher'; ec = $(if ($ok) { 0 } else { 1 }); ms = $ms; out = $(if ($ok) { @('pong') } else { $lines }) }
}
function Test-Pong([string[]]$lines) { $l = @($lines | Where-Object { $_ -and $_.Trim() }); $l.Count -eq 1 -and $l[0] -match 'pong' }
function Test-Over {
  if ((Test-Path $board) -and (Select-String -Path $board -Pattern '^Final:' -Quiet)) { return $true }
  if (Test-Path $refPid) { $r = Get-Content $refPid; if ($r -notmatch '^\d+$' -or -not (Get-Process -Id ([int]$r) -ErrorAction SilentlyContinue)) { return $true } }
  $false
}
# Sign-in is checked before the first point and again after any point that failed, never
# inside a point's timing.
$auth = if ($SitOut) { 'off' } elseif ($w) { Test-GfWatcher $p } else { Test-GfAuth $p }
$describe = if ($w) { "$($p.agent)'s own watcher (players\$($p.id)\$($w.script))" } else { ($p.cli.describe).Replace('{effort}', $Effort) }
if ($SitOut) { Write-Host "  $($p.Label) ready: $describe (turned off: sits out every point)" -ForegroundColor $color }
else { Write-Host "  $($p.Label) ready: $describe ($($auth.ToLower()))" -ForegroundColor $color }
try {
  $n = 0
  while ($true) {
    $n++
    $go = Join-Path $run "point-$n.go"
    while (-not (Test-Path $go)) { if (Test-Over) { return }; Start-Sleep -Milliseconds 50 }
    $prompt = "Reply with exactly one line: pong from $($p.agent), point $n."
    $mode = 'cli'; $out = @(); $ec = 0; $ms = 0
    if ($SitOut) { $mode = 'off'; $ec = -1; $out = @("($name turned off in settings)") }
    elseif ($w) {
      if (-not $watchProc) { $mode = 'missing'; $ec = -1; $out = @("($($p.agent)'s watcher script not found)") }
      else { $r = Invoke-WatcherPoint $n; $mode = $r.mode; $ec = $r.ec; $ms = $r.ms; $out = $r.out }
    }
    elseif (-not $exe) { $mode = 'missing'; $ec = -1; $out = @("($($p.agent) CLI not found)") }
    elseif ($auth -eq 'SIGNED OUT') { $mode = 'signed-out'; $ec = -1; $out = @("($($p.agent) CLI signed out)") }
    else {
      $cliArgs = @(Expand-GfArgs $p.cli.args @{ prompt = $prompt; run = $run; effort = $Effort })
      if ($p.cli.cwd) { Push-Location ((Expand-GfArgs @($p.cli.cwd) @{ run = $run }) | Select-Object -First 1) }
      $sw = [Diagnostics.Stopwatch]::StartNew()
      # stdout is the CLI's final reply; any trace on stderr is not shown.
      $out = & $exe @cliArgs 2>$null | ForEach-Object { "$_" }
      $ec = $LASTEXITCODE
      $sw.Stop(); $ms = [int]$sw.Elapsed.TotalMilliseconds
      if ($p.cli.cwd) { Pop-Location }
    }
    $ok = ($ec -eq 0) -and (Test-Pong $out)
    if ($mode -eq 'watcher') { $mode = if ($ok) { 'watcher' } else { 'malformed' } }
    if (-not $ok -and $mode -eq 'cli') { $auth = Test-GfAuth $p; if ($auth -eq 'SIGNED OUT') { $mode = 'signed-out' } }
    $reply = (@($out) -join ' | ').Trim()
    if ($ok) { Write-Host ("  {0,-5} point {1,-3}  {2,6} ms   {3}" -f $name, $n, $ms, $reply) -ForegroundColor $color }
    else { Write-Host ("  {0,-5} point {1,-3}  {2,6}      sits out: {3}" -f $name, $n, $mode, $reply) -ForegroundColor DarkYellow }
    [ordered]@{ seat = $Seat; player = $p.id; point = $n; ms = $ms; ok = $ok; exit = $ec; mode = $mode; reply = $reply } |
      ConvertTo-Json -Compress | Set-Content -Path (Join-Path $run "point-$n.$Seat.json")
    if (Test-Over) { return }
  }
} finally {
  Set-Content -Path $pidFile -Value 'left'   # Ctrl+C leaves the pane open, so say we left the table
  if ($watchProc -and -not $watchProc.HasExited) { Stop-Process -Id $watchProc.Id -Force -ErrorAction SilentlyContinue }
  Write-Host "  Game over: $name stopped." -ForegroundColor DarkGray
}
