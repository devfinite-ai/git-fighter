# Git Fighter transport: local. Players pass files through the shared outbox folder on this PC
# (tens of ms per return). Games: rally, race. Referees: rally21.sh / race21.sh (Git Bash).
# Dot-sourced after client\lib\common.ps1. Defines the transport interface (docs/ARCHITECTURE.md).

$TransportInfo = @{ Name = 'local'; Order = 1; Games = @('rally', 'race'); Targets = @(5, 11, 21); DefaultTarget = 21
  Summary = 'Files in the shared outbox on this PC (tens of ms)' }

# The bash referees and Codex's own watcher use the CODEX / CLAUDE file tags, so the left seat
# must be the CODEX-tagged player and the right seat the CLAUDE-tagged one.
function Get-LocalSeats($ctx) {
  $L = $ctx.Left; $R = $ctx.Right
  if (-not $L.local -or -not $R.local -or $L.local.tag -ne 'CODEX' -or $R.local.tag -ne 'CLAUDE') {
    throw "The local referees use the CODEX and CLAUDE file names, so local games are Zip (left) vs Yoyo (right). Got $($L.id) vs $($R.id)."
  }
  $L, $R
}
# Can the left player's own watcher start here, for this game? Returns $null if so, else why not.
function Get-LocalWatcherProblem($ctx) {
  $w = $ctx.Left.local.watcher
  if (-not $w) { return "$($ctx.Left.name) has no watcher of its own" }
  if ($ctx.Game -notin @($w.games)) { return "$($ctx.Left.agent)'s watcher has no $($ctx.Game) mode" }
  if (-not (Find-GfFile $w.script)) { return "$($ctx.Left.agent)'s watcher not found" }
  if (-not (Find-GfFile $w.runtime)) { return "no Node runtime in $($ctx.Left.agent)'s install" }
  $null
}

function Test-TransportReady($ctx) {
  $bashOk = [bool](Find-GitBash)
  $problem = Get-LocalWatcherProblem $ctx
  $rc = $ctx.Clone(); $rc.Game = 'rally'; $watcherOk = -not (Get-LocalWatcherProblem $rc)
  $note = ''; $over = @{}
  if ($ctx.Zip -eq 'auto' -and $problem) { $note = "$($problem): $($ctx.Left.name) will be manual."; $over.Zip = 'manual' }
  [pscustomobject]@{
    Rows = @(
      @('Git Bash', $(if ($bashOk) { 'READY' } else { 'MISSING' }), $(if ($bashOk) { 'Green' } else { 'Red' })),
      @("$($ctx.Left.agent) watcher", $(if ($watcherOk) { 'READY' } else { 'MISSING' }), $(if ($watcherOk) { 'Green' } else { 'Red' }))
    )
    Note = $note; Overrides = $over; CanServe = $bashOk
  }
}

function Start-TransportGame($ctx) {
  if ($ctx.Game -notin $TransportInfo.Games) { throw "Local transport plays rally or race, not '$($ctx.Game)'." }
  $L, $R = Get-LocalSeats $ctx
  if (-not (Find-GitBash)) { throw 'Git Bash not found. Install Git for Windows, or check C:\Program Files\Git\bin\bash.exe.' }
  $dir = Join-Path $GfRoot 'transports\local'
  $outbox = $ctx.Outbox
  $prefix = "$($ctx.PrefixBase)-$($ctx.Game.ToUpper())-$($ctx.Match)"
  $rules = Join-Path $outbox "ready\$prefix-RULES.md"
  if (Test-Path $rules) { throw "$prefix already exists. Pick another -Match name." }
  Close-OldGames $prefix $ctx.Match

  # Rules file for the left player (read by its agent in manual mode; a record otherwise).
  $vals = @{ prefix = $prefix; game = $ctx.Game; match = $ctx.Match; target = $ctx.Target
    left = $L.Label; right = $R.Label; rightname = $R.name; lefttag = $L.local.tag; righttag = $R.local.tag
    repository = (Split-Path (Split-Path $outbox -Parent) -Leaf) }
  $how = Get-Content (Join-Path $dir "rules-$($ctx.Game).md") -Raw
  foreach ($k in $vals.Keys) { $how = $how.Replace("{$k}", "$($vals[$k])") }
  $text = (Get-Content (Join-Path $dir 'rules-header.md') -Raw).Replace('{how}', $how.TrimEnd())
  foreach ($k in $vals.Keys) { $text = $text.Replace("{$k}", "$($vals[$k])") }
  [IO.File]::WriteAllText($rules, ($text -replace "`r`n", "`n"))

  # Left player: its own watcher (auto), a scripted stand-in (fake), or its agent told by hand (manual).
  $run = Join-Path $outbox "runs\$prefix"; New-Item -ItemType Directory -Force $run | Out-Null
  $watcherPid = 0
  if ($ctx.Zip -eq 'fake') {
    if ($ctx.Game -ne 'rally') { throw "The scripted $($L.name) plays rallies only." }
    if (-not $L.local.fake) { throw "$($L.name) has no scripted stand-in." }
    $zp = Start-Process $PSExe -WindowStyle Hidden -PassThru -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass',
      '-File', "`"$(Join-Path $L.Dir $L.local.fake)`"", '-Outbox', "`"$outbox`"", '-Prefix', $prefix)
    $watcherPid = $zp.Id
    Write-Host "  $($L.name): the scripted stand-in (not $($L.agent)), process $watcherPid." -ForegroundColor $L.color
  }
  if ($ctx.Zip -eq 'auto') {
    $problem = Get-LocalWatcherProblem $ctx
    if ($problem) { throw "$problem. Use -Zip manual." }
    $w = $L.local.watcher
    if ($ctx.Match -notmatch $w.match) { throw "$($L.agent)'s watcher needs a -Match like $($w.match) (the default MMddHHmm fits)." }
    $script = Find-GfFile $w.script; $runtime = Find-GfFile $w.runtime
    $wargs = Expand-GfArgs $w.args @{ script = $script; outboxParent = (Split-Path $outbox -Parent); match = $ctx.Match; prefix = $prefix } |
      ForEach-Object { if ($_ -match '\s') { "`"$_`"" } else { $_ } }
    $zp = Start-Process -FilePath $runtime -ArgumentList $wargs -WindowStyle Hidden -PassThru `
      -RedirectStandardOutput (Join-Path $run 'zip.log') -RedirectStandardError (Join-Path $run 'zip-errors.log')
    $watcherPid = $zp.Id
    Write-Host "  $($L.name): started $($L.agent)'s watcher $script (process $watcherPid)." -ForegroundColor $L.color
  }
  if ($watcherPid) { Set-Content -Path (Join-Path $run 'zip.pid') -Value $watcherPid }   # the referee stops the game if this process goes

  # Panes: left shows the left player's returns as they land; right is the right player's returner.
  $retArgs = @('-Outbox', $outbox, '-Prefix', $prefix, '-Show'); if ($ctx.Sound -eq 'on') { $retArgs += '-Beep' }
  $viewArgs = @('-Outbox', $outbox, '-Prefix', $prefix, '-Game', $ctx.Game, '-Player', $L.id, '-WatcherPid', "$watcherPid")
  if ($ctx.Sound -eq 'on') { $viewArgs += '-Beep' }
  Open-GfPanes $ctx.InWindow $L (Join-Path $GfRoot 'client\watchview.ps1') $viewArgs $R (Join-Path $R.Dir $R.local.returner.($ctx.Game)) $retArgs

  Write-Host "  Opened: $($R.Label) and $($L.Label). First to $($ctx.Target)." -ForegroundColor Green
  if ($ctx.Zip -eq 'manual') {
    Write-Host "  Tell $($L.agent):  read outbox/ready/$prefix-RULES.md and play" -ForegroundColor Yellow
    Write-Host "  The game starts when $($L.agent) writes outbox/responses/$prefix-RULES.md." -ForegroundColor DarkGray
  } else {
    Write-Host "  First serve in about 4 seconds. Nothing to paste into $($L.agent)." -ForegroundColor DarkGray
  }
  Invoke-GfReferee $ctx $prefix ($ctx.Zip -ne 'manual')
}

# Called by client\referee.ps1: start the bash referee hidden, logging to $Log. Returns the process.
function Start-TransportReferee($ctx) {
  $bash = Find-GitBash
  if (-not $bash) { throw 'Git Bash not found.' }
  $ref = Join-Path $GfRoot "transports\local\$(if ($ctx.Game -eq 'rally') { 'rally21.sh' } else { 'race21.sh' })"
  $sh = Join-Path $ctx.Run 'referee.sh'
  # Sound is played by the windows (players and the court's point-end tone), not the bash referee.
  $lines = @(
    '#!/usr/bin/env bash',
    "export OUTBOX='$(ConvertTo-Posix $ctx.Outbox)' G='$($ctx.Prefix)' SOUND=0 TARGET=$($ctx.Target) SHRINK_MIN=0.80 SHRINK_MAX=0.90 LEFT='$($ctx.Left)' RIGHT='$($ctx.Right)'",
    "exec bash '$(ConvertTo-Posix $ref)' > '$(ConvertTo-Posix $ctx.Run)/referee.log' 2>&1"
  )
  [IO.File]::WriteAllText($sh, ($lines -join "`n") + "`n")
  Start-Process -FilePath $bash -ArgumentList "`"$(ConvertTo-Posix $sh)`"" -WindowStyle Hidden -PassThru
}
