param(
  [Parameter(Mandatory)][string]$Log,
  [string]$Title = 'Git Fighter | Referee',
  [string]$Game = 'rally',
  [int]$Target = 21,
  [string]$Left = 'zip',    # left seat (players\<id>\player.json)
  [string]$Right = 'yoyo',  # right seat
  [switch]$Beep,  # point-end tone: each player's own pitch when it wins the point
  [switch]$Snapshot   # read the whole log, print the final frame as plain text, and exit (no animation)
)
# Git Fighter: the Referee's court. Follows the referee's log and draws an ASCII court:
# logo, scoreboard, a court row where the ball is replayed hit by hit, the last rally's hit
# table, and a strip of who won each point. Plain ASCII only, so it looks the same in
# Windows PowerShell 5.1 and PowerShell 7. The screen is redrawn in place (no clearing).
# Log lines name players by agent (Codex, Claude, Grok); names and colours come from the seats.
. (Join-Path $PSScriptRoot 'lib\common.ps1')
$Host.UI.RawUI.WindowTitle = $Title
$LP = Get-GfPlayer $Left; $RP = Get-GfPlayer $Right
$LA = $LP.agent; $RA = $RP.agent
# Rally hit codes in the local referees' log: the first two letters of each side's file tag (CO, CL).
$LCode = $(if ($LP.local) { $LP.local.tag } else { $LA.ToUpper() }).Substring(0, 2)
$LPad = $LP.name.ToUpper().PadRight(4).Substring(0, 4); $RPad = $RP.name.ToUpper().PadLeft(4).Substring(0, 4)
function Get-Seat([string]$agent) { if ($agent -eq $RA) { $RP } elseif ($agent -eq $LA) { $LP } else { $null } }
try { [Console]::CursorVisible = $false } catch { }

$logo = @(
  '   ____ ___ _____   _____ ___ ____ _   _ _____ _____ ____  ',
  '  / ___|_ _|_   _| |  ___|_ _/ ___| | | |_   _| ____|  _ \ ',
  ' | |  _ | |  | |   | |_   | | |  _| |_| | | | |  _| | |_) |',
  ' | |_| || |  | |   |  _|  | | |_| |  _  | | | | |___|  _ < ',
  '  \____|___| |_|   |_|   |___\____|_| |_| |_| |_____|_| \_\'
)
$BoxInner = 60                        # every box line is '  |' + 60 + '|' = 64 characters
$CourtW = $BoxInner - 11             # court between the paddles: '  |ZIP |' + court + '| YOYO|' = 64
function Get-BoxLine([string]$t) { '  |' + (' ' + $t).PadRight($BoxInner).Substring(0, $BoxInner) + '|' }
$st = @{
  L = 0; R = 0; Point = 0; Status = 'Waiting for the first serve ...'; StatusColor = 'DarkGray'
  Rows = @(); Strip = [System.Collections.Generic.List[string]]::new(); Final = $null; Ball = -1; Mark = 'o'
}
$script:courtRow = 0; $script:height = 0

function Get-Bar([int]$ms) { '#' * [Math]::Max(1, [Math]::Min(20, [int]($ms / 4))) }
function Get-CourtLine {
  $inner = (' ' * $CourtW).ToCharArray()
  if ($st.Ball -ge 0 -and $st.Ball -lt $CourtW) { $inner[$st.Ball] = $st.Mark }
  "  |$LPad|" + (-join $inner) + "| $RPad|"
}
function Get-Frame {
  $f = [System.Collections.Generic.List[object]]::new()
  foreach ($l in $logo) { $f.Add(@($l, 'Cyan')) }
  $f.Add(@('', 'White'))
  $box = '  +' + ('-' * $BoxInner) + '+'
  $f.Add(@($box, 'DarkCyan'))
  $f.Add(@((Get-BoxLine ('{0,-18} {1,3}    :    {2,-3} {3,20}' -f "$($LP.name.ToUpper()) ($LA)", $st.L, $st.R, "$($RP.name.ToUpper()) ($RA)")), 'Yellow'))
  $f.Add(@((Get-BoxLine "$Game . first to $Target . win by 2 . point $($st.Point)"), 'DarkGray'))
  $f.Add(@($box, 'DarkCyan'))
  $script:courtRow = $f.Count
  $f.Add(@((Get-CourtLine), 'White'))
  $f.Add(@($box, 'DarkCyan'))
  $f.Add(@(('  ' + $st.Status), $st.StatusColor))
  $f.Add(@('', 'White'))
  # Fit the table to the window: everything else is fixed, so keep the table's header and as
  # many of its latest rows as the window has room for (the whole table in a snapshot).
  $tail = 3 + $(if ($st.Final) { 3 } else { 0 })
  $room = if ($Snapshot) { [int]::MaxValue } else { [Console]::WindowHeight - 1 - $f.Count - $tail }
  $rows = @($st.Rows)
  if ($rows.Count -gt [Math]::Max(1, $room)) {
    $keep = [Math]::Max(0, $room - 1)
    $f.Add($st.Rows[0])
    for ($i = $st.Rows.Count - $keep; $i -lt $st.Rows.Count; $i++) { if ($i -gt 0) { $f.Add($st.Rows[$i]) } }
  } else { foreach ($r in $st.Rows) { $f.Add($r) } }
  $f.Add(@('', 'White'))
  $f.Add(@(('  Points: ' + (($st.Strip | Select-Object -Last 30) -join ' ')), 'DarkGray'))
  if ($st.Final) {
    $f.Add(@('', 'White'))
    $f.Add(@(('  ***  ' + $st.Final + '  ***'), 'Yellow'))
    $f.Add(@('  (close this window when done)', 'DarkGray'))
  }
  $f
}
function Write-Row([int]$y, [string]$text, [string]$color) {
  $w = [Math]::Max(20, [Math]::Min(100, [Console]::WindowWidth - 1))
  if ($y -lt 0 -or $y -ge [Console]::BufferHeight) { return }   # never draw past the bottom of the window
  [Console]::SetCursorPosition(0, $y)
  if ($text.Length -gt $w) { $text = $text.Substring(0, $w) }
  Write-Host $text.PadRight($w) -ForegroundColor $color -NoNewline
}
function Show-Frame {
  $f = Get-Frame
  for ($i = 0; $i -lt $f.Count; $i++) { Write-Row $i $f[$i][0] $f[$i][1] }
  for ($i = $f.Count; $i -lt $script:height; $i++) { Write-Row $i '' 'White' }   # blank leftover lines
  $script:height = $f.Count
}
function Show-Court { Write-Row $script:courtRow (Get-CourtLine) 'White' }
# Ball crossing the court: from the left player's side to the right player's, or back.
function Move-Ball([bool]$toRight, [int]$frames = 12, [int]$delay = 9) {
  for ($i = 0; $i -le $frames; $i++) {
    $x = [int](($CourtW - 1) * $i / $frames)
    $st.Ball = if ($toRight) { $x } else { $CourtW - 1 - $x }
    Show-Court; Start-Sleep -Milliseconds $delay
  }
}

if ($Snapshot) {
  # Plain-text frame for documents and checks: draw nothing until the end, then print it.
  function Show-Frame { }; function Show-Court { }
} else { Clear-Host; Show-Frame }
# Lines already in the log when the court opens are drawn without animation.
$skip = @(Get-Content -Path $Log -ErrorAction SilentlyContinue).Count; $seen = 0
# A script block, so the live view streams lines as they arrive (the -Wait read never ends).
$source = if ($Snapshot) { { Get-Content -Path $Log } } else { { Get-Content -Path $Log -Wait -Tail 1000 } }
& $source | ForEach-Object {
  $l = $_; $seen++; $animate = $seen -gt $skip
  if ($l -match '^Point (\d+) -> (\w+) after (\d+)-hit rally \((.+?)\)\. Hits: (.+?)\. \w+ (\d+) - (\d+) \w+$') {
    $p, $win, $n, $why, $hits, $lx, $rx = $Matches[1..7]
    $hitList = @($hits.Trim() -split '\s+' | Where-Object { $_ -match '^[A-Z]{2}\d+$' })
    $st.Point = [int]$p
    $st.Status = "Point $p in play: $($hitList.Count)-hit rally"; $st.StatusColor = 'White'
    # Hit table for this rally: the left player's returns on the left, the right player's on the right.
    $rows = [System.Collections.Generic.List[object]]::new()   # a list keeps each [text, color] row intact
    $rows.Add(@(('  {0,4}   {1,-26} {2,-26}' -f 'hit', $LP.Label, $RP.Label), 'DarkGray'))
    $i = 0
    foreach ($h in $hitList) {
      $i++; $ms = [int]$h.Substring(2)
      if ($h.StartsWith($LCode)) { $rows.Add(@(('  {0,4}   {1,-26}' -f $i, ("{0,3} ms {1}" -f $ms, (Get-Bar $ms))), $LP.color)) }
      else { $rows.Add(@(('  {0,4}   {1,-26} {2,-26}' -f $i, '', ("{0,3} ms {1}" -f $ms, (Get-Bar $ms))), $RP.color)) }
    }
    $st.Rows = $rows
    $wp = Get-Seat $win
    if ($animate) {
      Show-Frame
      foreach ($h in $hitList) { Move-Ball ($h.StartsWith($LCode)) }   # the left player's return travels right, and back
      # The miss: the ball goes past the slow player's paddle.
      $st.Mark = 'X'; $st.Ball = if ($wp -eq $RP) { 0 } else { $CourtW - 1 }; Show-Court; Start-Sleep -Milliseconds 250; $st.Mark = 'o'
    }
    $st.L = [int]$lx; $st.R = [int]$rx; $st.Strip.Add($wp.name.Substring(0, 1))
    $st.Status = "Point $p -> $($wp.name) after $n hits ($why)"; $st.StatusColor = $wp.color
    $st.Ball = -1; Show-Frame
    if ($Beep -and $animate) { [console]::Beep([int]$wp.winBeep, 150) }
  }
  elseif ($l -match '^Point (\d+) -> (\w+) \((.+?)\)\. \w+ (\d+) - (\d+) \w+$') {
    # Race and CLI points: one ping to both players, the faster return wins.
    $p, $win, $detail, $lx, $rx = $Matches[1..5]
    $wp = Get-Seat $win
    $st.Point = [int]$p; $st.L = [int]$lx; $st.R = [int]$rx
    if ($wp) { $st.Strip.Add($wp.name.Substring(0, 1)) } else { $st.Strip.Add('-') }
    $color = if ($wp) { $wp.color } else { 'DarkGray' }
    $lt = [regex]::Match($detail, "^$LA (.+?) vs").Groups[1].Value; $rt = [regex]::Match($detail, " vs $RA (.+)$").Groups[1].Value
    # Previous point rows, kept by index: piping a single [text, color] row through the
    # pipeline would unpack it into two strings.
    $prev = [System.Collections.Generic.List[object]]::new()
    foreach ($r in $st.Rows) { if ($r[0] -notmatch '^\s+(pt|hit)\s') { $prev.Add($r) } }
    $rows = [System.Collections.Generic.List[object]]::new()   # recent points, newest last
    $rows.Add(@(('  {0,4}   {1,-26} {2,-26}' -f 'pt', $LP.Label, $RP.Label), 'DarkGray'))
    for ($i = [Math]::Max(0, $prev.Count - 11); $i -lt $prev.Count; $i++) { $rows.Add($prev[$i]) }
    $rows.Add(@(('  {0,4}   {1,-26} {2,-26}' -f $p, $lt, $rt), $color))
    $st.Rows = $rows
    if ($animate -and $wp) { Show-Frame; Move-Ball ($wp -eq $LP) }
    $st.Status = "Point $p -> $(if ($wp) { $wp.name } else { 'replay' }) ($detail)"; $st.StatusColor = $color
    $st.Ball = -1; Show-Frame
    if ($Beep -and $animate -and $wp) { [console]::Beep([int]$wp.winBeep, 150) }
  }
  elseif ($l -match '^FINAL: ?(.*)') {
    $fin = $Matches[1]
    $st.Final = if ($fin -match '^(\w+) wins, \w+ (\d+) - (\d+) \w+') {
      $wp = Get-Seat $Matches[1]
      '{0} ({1}) WINS   {2} {3} - {4} {5}' -f $wp.name.ToUpper(), $wp.agent, $LP.name, $Matches[2], $Matches[3], $RP.name
    } else { $fin }
    $st.Status = "Game over. $($st.Status)"; $st.StatusColor = 'Cyan'; Show-Frame
    try { [Console]::CursorVisible = $true } catch { }
  }
  elseif ($l -match '(RALLY|RACE|CLI) ON') { $st.Status = 'Game on. First serve coming ...'; $st.StatusColor = 'Cyan'; Show-Frame }
}
if ($Snapshot) { Get-Frame | ForEach-Object { $_[0] } }
