# Git Fighter: start screen in the Referee window. Choose settings with the number keys,
# press ENTER to serve. The game then splits this window into the 2x2 layout and this pane
# becomes the court. Transports (transports\*) and players (players\*) are read from disk, so a
# new player folder shows up here without editing this file.
param([string]$Outbox, [ValidateSet('terminal', 'stage', 'both')][string]$View = 'terminal')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$Host.UI.RawUI.WindowTitle = 'Git Fighter | Referee'
. (Join-Path $PSScriptRoot 'lib\common.ps1')
$launcher = Join-Path $GfRoot 'gitfighter.ps1'
$config = Read-GfConfig
$Outbox = Resolve-GfOutbox $Outbox $config

# Block-letter logo, written with ASCII stand-ins so the file stays plain ASCII
# (Windows PowerShell 5.1 misreads UTF-8 without a BOM). B=full block, the rest are box lines.
$glyphs = @{
  'G' = ' BBBBBBq ', 'BBp====J ', 'BB|  BBBq', 'BB|   BB|', 'LBBBBBBpJ', ' L=====J '
  'I' = 'BBq', 'BB|', 'BB|', 'BB|', 'BB|', 'L=J'
  'T' = 'BBBBBBBBq', 'L==BBp==J', '   BB|   ', '   BB|   ', '   BB|   ', '   L=J   '
  'F' = 'BBBBBBBq', 'BBp====J', 'BBBBBq  ', 'BBp==J  ', 'BB|     ', 'L=J     '
  'H' = 'BBq  BBq', 'BB|  BB|', 'BBBBBBB|', 'BBp==BB|', 'BB|  BB|', 'L=J  L=J'
  'E' = 'BBBBBBBq', 'BBp====J', 'BBBBBq  ', 'BBp==J  ', 'BBBBBBBq', 'L======J'
  'R' = 'BBBBBBq ', 'BBp==BBq', 'BBBBBBpJ', 'BBp==BBq', 'BB|  BB|', 'L=J  L=J'
  ' ' = '  ', '  ', '  ', '  ', '  ', '  '
}
$map = @{ 'B' = [char]0x2588; 'q' = [char]0x2557; 'p' = [char]0x2554; '=' = [char]0x2550; '|' = [char]0x2551; 'L' = [char]0x255A; 'J' = [char]0x255D }
function Get-Logo([string]$text) {
  foreach ($row in 0..5) {
    $line = ($text.ToCharArray() | ForEach-Object { $glyphs[[string]$_][$row] }) -join ''
    '  ' + (($line.ToCharArray() | ForEach-Object { $c = [string]$_; if ($map.ContainsKey($c)) { $map[$c] } else { $c } }) -join '')
  }
}
$logo = Get-Logo 'GIT FIGHTER'

function Show-Rally {
  $w = 56
  for ($i = 0; $i -le 2 * $w; $i++) {
    $x = if ($i -le $w) { $i } else { 2 * $w - $i }
    Write-Host ("`r  ZIP  |" + (' ' * $x) + 'o' + (' ' * ($w - $x)) + "|  YOYO") -NoNewline -ForegroundColor Green
    Start-Sleep -Milliseconds 10
  }
  Write-Host ''
}

$transports = @(Get-GfTransports)
$players = @(Get-GfPlayers)
# CLI seat pairs: every pair of enabled players that have a cli block, in player order (Zip v Yoyo first).
$cliPlayers = @($players | Where-Object { $_.cli })
$pairs = @(foreach ($a in $cliPlayers) { foreach ($b in $cliPlayers) { if ($a.order -lt $b.order) { , @($a, $b) } } })
$localPair = @((Get-GfPlayer 'zip'), (Get-GfPlayer 'yoyo'))   # the local referees' CODEX / CLAUDE seats
if (-not $pairs.Count) { $pairs = @(, $localPair) }
$efforts = 'low', 'medium', 'high'
$set = @{ T = 0; G = 0; Target = @{}; Zip = 'auto'; Sound = 'on'; Effort = 0; SitOut = 0; Pair = 0 }
foreach ($t in $transports) { $set.Target[$t.Name] = [Math]::Max(0, [array]::IndexOf(@($t.Targets), $t.DefaultTarget)) }

Clear-Host; $logo | ForEach-Object { Write-Host $_ -ForegroundColor Cyan }; Show-Rally
Write-Host ('               ' + ((@($localPair | ForEach-Object { "$(($_.name.ToUpper().ToCharArray()) -join ' ')  ($($_.agent))" })) -join '   |  o  |   ')) -ForegroundColor Magenta
Write-Host ''
$menuTop = [Console]::CursorTop
try { [Console]::CursorVisible = $false } catch { }

$readyKey = ''; $ready = $null; $rowCount = 0
while ($true) {
  $tr = $transports[$set.T]; $transport = $tr.Name; $games = @($tr.Games); $game = $games[$set.G % $games.Count]
  $pair = if ($transport -eq 'cli') { $pairs[$set.Pair % $pairs.Count] } else { $localPair }
  $sitChoices = @('') + @($pair | ForEach-Object { $_.id })
  $sitOut = $sitChoices[$set.SitOut % $sitChoices.Count]
  $target = if (@($tr.Targets).Count) { @($tr.Targets)[$set.Target[$transport]] } else { 0 }
  $ctx = @{ Transport = $transport; Game = $game; Zip = $set.Zip; Left = $pair[0]; Right = $pair[1]; SitOut = $sitOut
    To = (Get-GfSetting $config 'repo.to' 'other-pc-claude') }
  # Readiness comes from the transport module. It is recomputed only when a setting it depends on
  # changes (the CLI check runs each player's own status command), or on R.
  $key = "$transport|$game|$($set.Zip)|$($pair[0].id)|$($pair[1].id)|$sitOut"
  if ($key -ne $readyKey) {
    $ready = & { param($f, $c) . $f; Test-TransportReady $c } (Get-GfTransportFile $transport) $ctx
    $readyKey = $key
  }
  # Redraw only the settings block, in place under the logo (no screen clear, no flicker).
  # Every line is padded to the same width and the block always has the same height, so
  # shorter text overwrites whatever was there before.
  $rows = [System.Collections.Generic.List[object]]::new()
  $rows.Add(@('  +------------------------- SETTINGS -------------------------+', 'DarkCyan'))
  $tList = ($transports | ForEach-Object { if ($_.Name -eq $transport) { "[$($_.Name)]" } else { " $($_.Name) " } }) -join ' '
  $gList = ($games | ForEach-Object { if ($_ -eq $game) { "[$_]" } else { " $_ " } }) -join ' '
  $rows.Add(@(('  |  [1]  Transport ..... {0,-37}|' -f $tList), 'White'))
  $rows.Add(@(('  |  [2]  Game .......... {0,-37}|' -f $gList), 'White'))
  if ($transport -eq 'local') {
    $rows.Add(@(('  |  [3]  First to ...... {0,-37}|' -f "$target (win by 2)"), 'White'))
    $rows.Add(@(('  |  [4]  {0} {1,-37}|' -f "$($pair[0].name) ".PadRight(15, '.'), $(if ($set.Zip -eq 'auto') { "auto ($($pair[0].agent)'s watcher)" } else { "manual (tell $($pair[0].agent))" })), 'White'))
    $rows.Add(@(('  |  [5]  Sound ......... {0,-37}|' -f $set.Sound), 'White'))
    $rows.Add(@(('  |  [6]  Players ....... {0,-37}|' -f "$($pair[0].name) v $($pair[1].name) (fixed for local)"), 'DarkGray'))
  } elseif ($transport -eq 'cli') {
    $rows.Add(@(('  |  [3]  First to ...... {0,-37}|' -f "$target (win by 2)"), 'White'))
    $rows.Add(@(('  |  [4]  Codex effort .. {0,-37}|' -f $efforts[$set.Effort]), 'White'))
    $rows.Add(@(('  |  [5]  Sits out ...... {0,-37}|' -f $(if ($sitOut) { (Get-GfPlayer $sitOut).Label } else { 'nobody (both play)' })), 'White'))
    $rows.Add(@(('  |  [6]  Players ....... {0,-37}|' -f "$($pair[0].Label) v $($pair[1].Label)"), 'White'))
  } else {
    # Keep 3-6 on screen, greyed out, so the menu never looks like it cleared.
    foreach ($n in 3..6) { $rows.Add(@(('  |  [{0}]  -               {1,-37}|' -f $n, '(local and cli only)'), 'DarkGray')) }
  }
  $rows.Add(@('  +------------------------------------------------------------+', 'DarkCyan'))
  # Every transport reports two readiness rows, so the block keeps the same height.
  foreach ($i in 0..1) {
    $r = @($ready.Rows)[$i]
    if ($r) { $rows.Add(@(('  |  {0} {1,-36}|' -f "$($r[0]) ".PadRight(21, '.'), $r[1]), $r[2])) }
    else { $rows.Add(@(('  |{0,60}|' -f ''), 'White')) }
  }
  $rows.Add(@('  +------------------------------------------------------------+', 'DarkCyan'))
  $rows.Add(@($(if ($ready.Note) { "   $($ready.Note)" } else { '' }), 'Yellow'))
  # Last few results from the match history (self-test games left out).
  $hist = Join-Path $Outbox 'responses\GIT-FIGHTER-HISTORY.md'
  $recent = @()
  if (Test-Path $hist) {
    $recent = @(Get-Content $hist | Where-Object { $_ -match '^\| \d{4}-' -and $_ -notmatch 'SELFTEST' } | Select-Object -Last 3 | ForEach-Object {
      $c = $_.Trim('|').Split('|') | ForEach-Object { $_.Trim() }
      '   {0}  {1,-5} to {2,-2}  Zip {3} Yoyo   {4}' -f $c[0].Substring(5), $c[2], $c[3], $c[4], $c[5]
    })
  }
  $rows.Add(@('   Recent results:', 'DarkGray'))
  foreach ($i in 0..2) { $rows.Add(@($(if ($i -lt $recent.Count) { $recent[$i] } else { '' }), 'DarkGray')) }
  $rows.Add(@('', 'White'))
  $rows.Add(@($(if ($transport -eq 'cli') { '   [1-6] change    [R] recheck sign-in    [ENTER] serve    [Q] quit' } else { '   [1-6] change    [ENTER] serve    [Q] quit' }), 'Cyan'))
  [Console]::SetCursorPosition(0, $menuTop)
  foreach ($r in $rows) { Write-Host ($r[0].PadRight(78)) -ForegroundColor $r[1] }
  $rowCount = $rows.Count

  $k = [Console]::ReadKey($true)
  $n = if ($k.KeyChar -match '[1-6]') { [int][string]$k.KeyChar } else { 0 }
  switch ($n) {
    1 { $set.T = ($set.T + 1) % $transports.Count; $set.G = 0 }
    2 { $set.G = ($set.G + 1) % $games.Count }
    3 { if (@($tr.Targets).Count) { $set.Target[$transport] = ($set.Target[$transport] + 1) % @($tr.Targets).Count } }
    4 { if ($transport -eq 'local') { $set.Zip = if ($set.Zip -eq 'auto') { 'manual' } else { 'auto' } }
        elseif ($transport -eq 'cli') { $set.Effort = ($set.Effort + 1) % $efforts.Count } }
    5 { if ($transport -eq 'local') { $set.Sound = if ($set.Sound -eq 'on') { 'off' } else { 'on' } }
        elseif ($transport -eq 'cli') { $set.SitOut = ($set.SitOut + 1) % $sitChoices.Count } }
    6 { if ($transport -eq 'cli') { $set.Pair = ($set.Pair + 1) % $pairs.Count; $set.SitOut = 0 } }
  }
  if ($k.Key -eq 'R' -and $transport -eq 'cli') { $readyKey = '' }
  if ($k.Key -eq 'Q') { [Environment]::Exit(0) }
  if ($k.Key -eq 'Enter') {
    if ($ready.CanServe) { break }
    [Console]::SetCursorPosition(0, $menuTop + $rowCount); Write-Host ("   Can't serve yet: $($ready.Note)").PadRight(78) -ForegroundColor Red
  }
}

try { [Console]::CursorVisible = $true } catch { }
Write-Host ''   # launch messages print below the settings; the court takes over the pane once play starts
$go = @{ Direct = $true; Transport = $transport; Game = $game; Outbox = $Outbox; Left = $pair[0].id; Right = $pair[1].id; Sound = $set.Sound; View = $View }
if ($target) { $go.Target = $target }
switch ($transport) {
  'local' { $go.InWindow = $true; $go.Zip = $(if ($ready.Overrides.Zip) { $ready.Overrides.Zip } else { $set.Zip }) }
  'cli' { $go.InWindow = $true; $go.Effort = $efforts[$set.Effort]; if ($sitOut) { $go.SitOut = $sitOut } }
}
& $launcher @go
