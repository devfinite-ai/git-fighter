param(
  [Parameter(Mandatory)][string]$Outbox,
  [Parameter(Mandatory)][string]$Prefix,
  [string]$Left = 'zip',
  [string]$Right = 'yoyo',
  [int]$Target = 5,
  [int]$PointTimeout = 180,
  [Parameter(Mandatory)][string]$Log   # the court reads this file; lines are appended as they happen
)
# Git Fighter, CLI transport: the referee. Each point it serves both seats at the same moment
# (a point-N.go file); each seat's pane calls its player's CLI and writes point-N.<seat>.json
# with how long the reply took. The faster valid pong wins the point; a side that can't play
# sits out. First to $Target, win by 2. Log lines use the same format as the local referees,
# with each player's agent name (Codex, Claude, Grok), so the court shows them the same way.
# Stops if any pane leaves the table.
. (Join-Path (Split-Path $PSScriptRoot -Parent | Split-Path -Parent) 'client\lib\common.ps1')
$L = Get-GfPlayer $Left; $R = Get-GfPlayer $Right
$LA = $L.agent; $RA = $R.agent
$run = Join-Path $Outbox "runs\$Prefix"; New-Item -ItemType Directory -Force $run | Out-Null
$board = Join-Path $Outbox "responses\$Prefix-SCOREBOARD.md"
$ls = 0; $rs = 0; $p = 0; $replays = 0
$game = if ($Left -eq 'zip' -and $Right -eq 'yoyo') { 'cli' } else { "cli $Left-$Right" }
function Get-Score { "$LA $ls - $rs $RA" }
function Get-Scores { [ordered]@{ left = $ls; right = $rs } }
# The court reads this log while we write it; a plain Add-Content can lose a line to that
# sharing clash on fast points (seen with Bolt's sub-second returns), so retry the append.
function Out-Log([string]$s) {
  for ($i = 0; $i -lt 50; $i++) {
    try {
      $fs = [IO.File]::Open($Log, [IO.FileMode]::Append, [IO.FileAccess]::Write, [IO.FileShare]::ReadWrite)
      try { $b = [Text.Encoding]::UTF8.GetBytes($s + "`r`n"); $fs.Write($b, 0, $b.Length) } finally { $fs.Dispose() }
      return
    } catch { Start-Sleep -Milliseconds 20 }
  }
}
function Add-History([string]$result) { Add-GfHistory $Outbox $Prefix $game $Target $ls $rs $result }
function Write-Board([string]$msg) { [IO.File]::WriteAllText($board, "# Git Fighter CLI match: scoreboard`n`n$(Get-Score)`n`n$msg`n") }
function Test-Won { ($ls -ge $Target -or $rs -ge $Target) -and [Math]::Abs($ls - $rs) -ge 2 }
function Stop-IfLeft {
  foreach ($role in 'referee', 'seat-left', 'seat-right') {
    $f = Join-Path $run "$role.pid"
    if (-not (Test-Path $f)) { continue }
    $v = (Get-Content $f -Raw).Trim()
    if ($v -notmatch '^\d+$' -or -not (Get-Process -Id ([int]$v) -ErrorAction SilentlyContinue)) {
      $who = @{ referee = 'The Referee window'; 'seat-left' = $L.Label; 'seat-right' = $R.Label }[$role]
      Set-Content (Join-Path $run 'STOP') 'stop'
      Write-Board "Final: $who left the table. Game stopped at $(Get-Score). No winner declared."
      Out-Log "FINAL: $who left the table. $(Get-Score)"
      Add-GfEvent $run ([ordered]@{ type = 'final'; winner = $null; stopped = $true; reason = "$who left the table"; scores = (Get-Scores) })
      Add-History "stopped: $who left the table"
      exit 0
    }
  }
}

Write-Board 'CLI match on.'
Out-Log 'CLI ON'
Add-GfEvent $run ([ordered]@{ type = 'game_on'; game = $Prefix; mode = 'cli'; target = $Target; left = $L.id; right = $R.id })
Start-Sleep -Seconds 2
while (-not (Test-Won)) {
  Stop-IfLeft
  $p++
  # A random pause before each serve: watchers poll on a fixed beat, and back-to-back serves
  # kept the same one ahead every point (Bolt 7-0). The pause reshuffles that each point and
  # leaves time to watch the court.
  if ($p -gt 1) { Start-Sleep -Milliseconds (Get-Random -Minimum 1000 -Maximum 3000) }
  Set-Content (Join-Path $run "point-$p.go") (Get-Date -Format o)
  Add-GfEvent $run ([ordered]@{ type = 'serve'; point = $p; to = 'both' })
  $deadline = (Get-Date).AddSeconds($PointTimeout); $res = @{}
  foreach ($s in 'left', 'right') {
    $f = Join-Path $run "point-$p.$s.json"
    while (-not (Test-Path $f) -and (Get-Date) -lt $deadline) { Stop-IfLeft; Start-Sleep -Milliseconds 100 }
    Start-Sleep -Milliseconds 100
    $res[$s] = if (Test-Path $f) { Get-Content $f -Raw | ConvertFrom-Json } else { [pscustomobject]@{ ms = $PointTimeout * 1000; ok = $false; mode = 'timeout' } }
  }
  $a = $res.left; $b = $res.right
  $aTxt = if ($a.ok) { "$($a.ms)ms" } else { "sat out ($($a.mode))" }
  $bTxt = if ($b.ok) { "$($b.ms)ms" } else { "sat out ($($b.mode))" }
  if ($a.ok -and ($a.ms -lt $b.ms -or -not $b.ok)) { $ls++; $who = $LA }
  elseif ($b.ok) { $rs++; $who = $RA }
  else { $who = 'replay' }
  $replays = if ($who -eq 'replay') { $replays + 1 } else { 0 }
  $line = "Point $p -> $who ($LA $aTxt vs $RA $bTxt). $(Get-Score)"
  $winId = if ($who -eq $LA) { $L.id } elseif ($who -eq $RA) { $R.id } else { $null }
  Add-GfEvent $run ([ordered]@{ type = 'point'; point = $p; winner = $winId; reason = "$LA $aTxt vs $RA $bTxt"; scores = (Get-Scores)
    ms = [ordered]@{ left = $(if ($a.ok) { [int]$a.ms } else { $null }); right = $(if ($b.ok) { [int]$b.ms } else { $null }) }
    modes = [ordered]@{ left = "$($a.mode)"; right = "$($b.mode)" } })
  Out-Log $line
  Write-Board "Last: $line"
  if ($replays -ge 3) {
    # Neither side could play three points running: something is broken, so stop instead of looping.
    Set-Content (Join-Path $run 'STOP') 'stop'
    Write-Board "Final: neither side could play 3 points in a row. Game stopped at $(Get-Score)."
    Out-Log "FINAL: neither side could play 3 points in a row. $(Get-Score)"
    Add-GfEvent $run ([ordered]@{ type = 'final'; winner = $null; stopped = $true; reason = 'neither side could play 3 points in a row'; scores = (Get-Scores) })
    Add-History 'stopped: neither side could play'
    exit 0
  }
}
Set-Content (Join-Path $run 'STOP') 'stop'
$w = if ($rs -gt $ls) { $R } else { $L }
Write-Board "Final: $($w.agent) wins, $(Get-Score). Good game!"
Out-Log "FINAL: $($w.agent) wins, $(Get-Score)"
Add-GfEvent $run ([ordered]@{ type = 'final'; winner = $w.id; stopped = $false; reason = "first to $Target, win by 2"; scores = (Get-Scores) })
Add-History "$($w.Label) wins"
