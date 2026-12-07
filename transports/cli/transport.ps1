# Git Fighter transport: cli. Each point, both seats' agent CLIs get a ping at the same moment;
# the faster valid pong wins (seconds per point, one model call per side per point).
# Any two enabled players with a cli block can play. Dot-sourced after client\lib\common.ps1.

$TransportInfo = @{ Name = 'cli'; Order = 3; Games = @('match'); Targets = @(3, 5, 7); DefaultTarget = 5
  Summary = "Each agent's CLI answers the pings (seconds per point)" }

function Test-TransportReady($ctx) {
  $rows = @(); $note = ''; $can = $true
  foreach ($s in @(@('left', $ctx.Left), @('right', $ctx.Right))) {
    $p = $s[1]
    $opp = if ($s[0] -eq 'left') { $ctx.Right } else { $ctx.Left }
    $viaWatcher = Test-GfUsesWatcher $p $opp
    $st = if ($ctx.SitOut -eq $p.id) { 'OFF (sits out)' } elseif ($viaWatcher) { Test-GfWatcher $p } else { Test-GfAuth $p }
    $color = switch -Wildcard ($st) { 'SIGNED IN*' { 'Green' } 'READY' { 'Green' } 'MISSING' { 'Red' } 'OFF*' { 'DarkGray' } default { 'Yellow' } }
    $rows += , @("$($p.Label) $(if ($viaWatcher) { 'watcher' } else { 'CLI' })", $st, $color)
    if ($st -eq 'MISSING' -and $s[0] -eq 'left') { $can = $false; $note = "$($p.agent) CLI not found; cannot serve a CLI match." }
    elseif ($st -in 'SIGNED OUT', 'UNKNOWN' -and -not $note) {
      $note = "$($p.name) is $($st.ToLower()): sits out. Fix: .\gitfighter.ps1 -SignIn $($p.id), then R."
    }
  }
  [pscustomobject]@{ Rows = $rows; Note = $note; Overrides = @{}; CanServe = $can }
}

function Start-TransportGame($ctx) {
  $L = $ctx.Left; $R = $ctx.Right
  if ($L.id -eq $R.id) { throw 'Pick two different players.' }
  foreach ($p in $L, $R) { if (-not $p.cli) { throw "$($p.Label) has no cli block in its player.json." } }
  $prefix = "$($ctx.PrefixBase)-CLI-$($ctx.Match)"
  if (Test-Path (Join-Path $ctx.Outbox "runs\$prefix")) { throw "$prefix already exists. Pick another -Match name." }
  Close-OldGames $prefix $ctx.Match
  $player = Join-Path $GfRoot 'transports\cli\cliplayer.ps1'
  $common = @('-Outbox', $ctx.Outbox, '-Prefix', $prefix, '-Effort', $ctx.Effort)
  $la = $common + @('-Seat', 'left', '-Player', $L.id, '-Opponent', $R.id); if ($ctx.SitOut -eq $L.id) { $la += '-SitOut' }
  $ra = $common + @('-Seat', 'right', '-Player', $R.id, '-Opponent', $L.id); if ($ctx.SitOut -eq $R.id) { $ra += '-SitOut' }
  Open-GfPanes $ctx.InWindow $L $player $la $R $player $ra
  Write-Host "  Opened: $($L.Label) and $($R.Label). First to $($ctx.Target)." -ForegroundColor Green
  Write-Host '  Each point is a real model call on both sides: several seconds per point.' -ForegroundColor DarkGray
  $rc = $ctx.Clone(); $rc.Game = 'cli'   # the court and history call CLI games "cli"
  Invoke-GfReferee $rc $prefix $true
}

# Called by client\referee.ps1: start the PowerShell referee hidden; it appends to $ctx.Log itself.
function Start-TransportReferee($ctx) {
  Start-Process -FilePath $PSExe -WindowStyle Hidden -PassThru -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $GfRoot 'transports\cli\cli21.ps1')`"",
    '-Outbox', "`"$($ctx.Outbox)`"", '-Prefix', $ctx.Prefix, '-Left', $ctx.Left, '-Right', $ctx.Right,
    '-Target', $ctx.Target, '-Log', "`"$($ctx.Log)`"")
}
