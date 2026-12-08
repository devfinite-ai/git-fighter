param([int]$TimeoutSec = 180)
# Git Fighter self-test: no windows, no model calls, and its own throwaway outbox under %TEMP%
# (so it never writes to the real outbox or its match history). Runs against the scripted Zip.
#   1. Static: every script parses; scripts are plain ASCII; the court draws race/CLI points;
#      player manifests, transport modules, outbox resolution and old-game cleanup are sound.
#   2. Full game: a rally to 3 finishes with a valid win-by-2 score, a Final scoreboard, a
#      history row, and both players stop by themselves.
#   3. Leaving the table: killing Zip mid-game stops the game with a "left the table" Final.
#   4. Events (docs/EVENTS.md): the rally's events.jsonl is valid, ordered and agrees with the
#      log; the stopped game ends with a stopped final; appends survive an open reader.
# Prints PASS/FAIL per check and exits 0 only if everything passed.
$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'client\lib\common.ps1')
$bash = Find-GitBash
if (-not $bash) { throw 'Git Bash not found (looked on PATH and in C:\Program Files\Git).' }
$results = [System.Collections.Generic.List[object]]::new()
function Add-Check([string]$name, [bool]$ok, [string]$detail = '') { $results.Add([pscustomobject]@{ Result = $(if ($ok) { 'PASS' } else { 'FAIL' }); Check = $name; Detail = $detail }) }
function Wait-Until([scriptblock]$cond, [int]$sec) { $end = (Get-Date).AddSeconds($sec); while ((Get-Date) -lt $end) { if (& $cond) { return $true }; Start-Sleep -Milliseconds 500 }; $false }
$stamp = Get-Date -Format 'MMddHHmmss'
$games = [System.Collections.Generic.List[object]]::new()
$tmp = Join-Path $env:TEMP "gf-selftest-$stamp"
$outbox = Join-Path $tmp 'outbox'
foreach ($d in 'ready', 'responses', 'runs') { New-Item -ItemType Directory -Force (Join-Path $outbox $d) | Out-Null }
$zipP = Get-GfPlayer 'zip'; $yoyoP = Get-GfPlayer 'yoyo'

function Start-TestGame([string]$prefix, [int]$target) {
  $run = Join-Path $outbox "runs\$prefix"; New-Item -ItemType Directory -Force $run | Out-Null
  Set-Content (Join-Path $run 'referee.pid') $PID   # this test stands in for the Referee window
  $ps = { param($file) Start-Process $PSExe -WindowStyle Hidden -PassThru -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$file`"", '-Outbox', "`"$outbox`"", '-Prefix', $prefix) }
  $yoyo = & $ps (Join-Path $yoyoP.Dir $yoyoP.local.returner.rally)
  $zip = & $ps (Join-Path $zipP.Dir $zipP.local.fake)
  Set-Content (Join-Path $run 'zip.pid') $zip.Id
  Start-Sleep -Seconds 3
  $sh = Join-Path $run 'referee.sh'
  [IO.File]::WriteAllText($sh, "#!/usr/bin/env bash`nexport OUTBOX='$(ConvertTo-Posix $outbox)' G='$prefix' SOUND=0 TARGET=$target GAP=1 SHRINK_MIN=0.80 SHRINK_MAX=0.90`nexec bash '$(ConvertTo-Posix (Join-Path $GfRoot 'transports\local\rally21.sh'))' > '$(ConvertTo-Posix $run)/referee.log' 2>&1`n")
  $ref = Start-Process $bash -ArgumentList "`"$(ConvertTo-Posix $sh)`"" -WindowStyle Hidden -PassThru
  $g = [pscustomobject]@{ Prefix = $prefix; Log = (Join-Path $run 'referee.log'); Yoyo = $yoyo; Zip = $zip; Ref = $ref
    Board = (Join-Path $outbox "responses\$prefix-SCOREBOARD.md") }
  $games.Add($g); $g
}
function Get-LogText($g) { if (Test-Path $g.Log) { Get-Content $g.Log -Raw } else { '' } }
function Get-Events($g) {
  $f = Join-Path (Split-Path $g.Log -Parent) 'events.jsonl'
  if (-not (Test-Path $f)) { return @() }
  @(Get-Content $f | Where-Object { $_ } | ForEach-Object { $_ | ConvertFrom-Json })
}
# Problems with an events stream (empty = valid): versioned, timed, in order, and agreeing with
# the final score in the log. See docs/EVENTS.md.
function Test-EventStream([object[]]$ev, [string]$logText) {
  $bad = [System.Collections.Generic.List[string]]::new()
  if ($ev.Count -lt 3) { return @("only $($ev.Count) events") }
  $types = 'game_on', 'serve', 'hit', 'point', 'final'
  $prevT = [DateTime]::MinValue; $pt = 0; $inPoint = $false; $lastHit = 0; $lastWin = [int]::MaxValue; $hits = 0
  for ($i = 0; $i -lt $ev.Count; $i++) {
    $e = $ev[$i]; $at = "event $($i + 1) ($($e.type))"
    if ($e.v -ne 1) { $bad.Add("$($at): v is not 1") }
    if ($e.type -notin $types) { $bad.Add("$($at): unknown type") }
    $t = [DateTime]::MinValue
    if (-not [DateTime]::TryParse("$($e.t)", [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind, [ref]$t) -or "$($e.t)" -notmatch '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$') { $bad.Add("$($at): t is not ISO UTC") }
    elseif ($t -lt $prevT) { $bad.Add("$($at): time goes backwards") } else { $prevT = $t }
    if (($i -eq 0) -ne ($e.type -eq 'game_on')) { $bad.Add("$($at): game_on must be first and only first") }
    if (($i -eq $ev.Count - 1) -ne ($e.type -eq 'final')) { $bad.Add("$($at): final must be last and only last") }
    switch ($e.type) {
      'game_on' { if (-not $e.left -or -not $e.right -or -not $e.target -or -not $e.game) { $bad.Add("$($at): missing game, target, left or right") } }
      'serve' { if ($inPoint) { $bad.Add("$($at): serve before the last point ended") }; $pt++; if ($e.point -ne $pt) { $bad.Add("$($at): point $($e.point), expected $pt") }; $inPoint = $true; $lastHit = 0; $lastWin = [int]::MaxValue }
      'hit' {
        if (-not $inPoint -or $e.point -ne $pt) { $bad.Add("$($at): hit outside point $pt") }
        if ($e.hit -ne $lastHit + 1) { $bad.Add("$($at): hit $($e.hit) after $lastHit") }
        if ($e.ms -gt $e.window_ms -or $e.window_ms -gt $lastWin) { $bad.Add("$($at): $($e.ms)ms outside a $($e.window_ms)ms window, or the window grew") }
        if ($e.player -notin $ev[0].left, $ev[0].right) { $bad.Add("$($at): unknown player $($e.player)") }
        $lastHit = $e.hit; $lastWin = $e.window_ms; $hits++
      }
      'point' {
        if (-not $inPoint -or $e.point -ne $pt) { $bad.Add("$($at): point $($e.point) without its serve") }
        if ($null -ne $e.winner -and $e.winner -notin $ev[0].left, $ev[0].right) { $bad.Add("$($at): unknown winner") }
        if ($null -eq $e.scores -or $null -eq $e.ms -or -not $e.reason) { $bad.Add("$($at): missing scores, ms or reason") }
        $inPoint = $false
      }
      'final' { if ($null -eq $e.scores -or $null -eq $e.stopped -or -not $e.reason) { $bad.Add("$($at): missing scores, stopped or reason") } }
    }
  }
  $m = [regex]::Match($logText, 'FINAL: .*?(\d+) - (\d+) \w+\s*$')
  $fin = $ev[-1]
  if ($m.Success -and ($fin.scores.left -ne [int]$m.Groups[1].Value -or $fin.scores.right -ne [int]$m.Groups[2].Value)) { $bad.Add("final scores $($fin.scores.left)-$($fin.scores.right) differ from the log") }
  $logPoints = [regex]::Matches($logText, '(?m)^Point \d+ -> ').Count
  if ($logPoints -ne @($ev | Where-Object type -eq 'point').Count) { $bad.Add("log has $logPoints points, events have $(@($ev | Where-Object type -eq 'point').Count)") }
  @($bad)
}

Write-Host '  Git Fighter self-test (no windows, no model calls)' -ForegroundColor Cyan
Write-Host "  Throwaway outbox: $outbox" -ForegroundColor DarkGray
try {
  # 1. Static checks
  $code = @(Get-ChildItem $GfRoot -Recurse -File -Include *.ps1, *.sh | Where-Object { $_.FullName -notmatch '\\\.git\\' })
  $ps1 = @($code | Where-Object Extension -eq '.ps1')
  $bad = @($ps1 | Where-Object { $e = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($_.FullName, [ref]$null, [ref]$e); $e })
  Add-Check 'PowerShell scripts parse' ($bad.Count -eq 0) $(if ($bad) { $bad.Name -join ', ' } else { "$($ps1.Count) files" })
  $sh = @($code | Where-Object { $_.Extension -eq '.sh' -and $_.FullName -notmatch '\\legacy\\' })
  $badSh = @($sh | Where-Object { & $bash -n (ConvertTo-Posix $_.FullName) 2>$null; $LASTEXITCODE -ne 0 })
  Add-Check 'Bash referees parse' ($badSh.Count -eq 0) $(if ($badSh) { $badSh.Name -join ', ' } else { "$($sh.Count) files" })
  $nonAscii = @($code | Where-Object { $_.FullName -notmatch '\\legacy\\' } | Where-Object { Select-String $_.FullName -Pattern '[^\x00-\x7F]' -Quiet })
  Add-Check 'Scripts are plain ASCII' (($nonAscii.Count -eq 0)) $(if ($nonAscii) { $nonAscii.Name -join ', ' } else { 'every script' })
  # The court must draw race/CLI points without unpacking rows (a past bug crashed it on point 2).
  $tl = Join-Path $tmp 'court.log'
  Set-Content $tl (@('CLI ON') + (1..14 | ForEach-Object { "Point $_ -> Codex (Codex $(4000 + $_)ms vs Claude sat out (signed-out)). Codex $_ - 0 Claude" }) + 'FINAL: Codex wins, Codex 14 - 0 Claude')
  $snap = & $PSExe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $GfRoot 'client\court.ps1') -Log $tl -Game cli -Target 21 -Snapshot 2>&1 | Out-String
  $okSnap = ($snap -match '(?m)^\s+3\s+4003ms') -and ($snap -match '(?m)^\s+14\s+4014ms') -and ($snap -notmatch 'Exception|Cannot|error') -and ($snap -match 'ZIP \(Codex\) WINS')
  Add-Check 'Court draws race/CLI points' $okSnap

  # Players are data: every manifest has what the launcher, panes and court read.
  $mBad = @(foreach ($p in Get-GfPlayers -All) {
    foreach ($f in 'id', 'name', 'agent', 'color', 'dimColor', 'beep', 'winBeep', 'order', 'card') { if ($null -eq $p.$f) { "$($p.id): no $f" } }
    if ($p.id -ne (Split-Path $p.Dir -Leaf)) { "$($p.id): id differs from its folder" }
    if ($p.agent -notmatch '^\w+$') { "$($p.id): agent must be one word (log lines use it)" }
    if (-not (Test-Path (Join-Path $p.Dir 'fighter.txt'))) { "$($p.id): no fighter.txt" }
    if ($p.local.fake -and -not (Test-Path (Join-Path $p.Dir $p.local.fake))) { "$($p.id): fake script missing" }
    if ($p.local.returner) { foreach ($r in $p.local.returner.PSObject.Properties) { if (-not (Test-Path (Join-Path $p.Dir $r.Value))) { "$($p.id): $($r.Value) missing" } } }
    if ($p.cli.watcher) {
      if (-not (Test-Path (Join-Path $p.Dir $p.cli.watcher.script))) { "$($p.id): watcher script missing" }
      if (-not $p.cli.watcher.tag) { "$($p.id): watcher has no tag" }
    } elseif ($p.enabled -and $p.cli -and -not @($p.cli.exe).Count) { "$($p.id): enabled with no cli.exe or watcher" }
  })
  $ids = @(Get-GfPlayers -All | ForEach-Object id)
  Add-Check 'Player manifests valid' ($mBad.Count -eq 0 -and 'zip' -in $ids -and 'yoyo' -in $ids) $(if ($mBad) { $mBad -join '; ' } else { $ids -join ', ' })

  # Transports are modules with the same interface; no other script branches on a transport name.
  $tBad = @(foreach ($t in Get-ChildItem (Join-Path $GfRoot 'transports') -Directory) {
    $f = Join-Path $t.FullName 'transport.ps1'
    $have = & { param($f) . $f; @('Test-TransportReady', 'Start-TransportGame', 'Start-TransportReferee' | Where-Object { Get-Command $_ -CommandType Function -ErrorAction SilentlyContinue }).Count; $TransportInfo.Name } $f
    if ($have[0] -ne 3 -or $have[1] -ne $t.Name) { $t.Name }
  })
  $branchy = @(Select-String -Path (Join-Path $GfRoot 'client\referee.ps1'), (Join-Path $GfRoot 'client\court.ps1'), (Join-Path $GfRoot 'gitfighter.ps1') -Pattern 'switch \(\$Transport\)|\$Transport -eq ''(local|cli)''' | ForEach-Object { "$($_.Filename):$($_.LineNumber)" })
  Add-Check 'Transports are modules' ($tBad.Count -eq 0 -and $branchy.Count -eq 0) (@($tBad) + @($branchy) -join ', ')

  # The outbox is a setting: -Outbox wins over the config file; nothing set is a clear error.
  $cfg = [pscustomobject]@{ outbox = (Join-Path $tmp 'nowhere') }
  $o1 = try { Resolve-GfOutbox $outbox $cfg } catch { "error: $_" }
  $o2 = try { Resolve-GfOutbox '' ([pscustomobject]@{ outbox = $outbox }) } catch { "error: $_" }
  $o3 = try { Resolve-GfOutbox '' ([pscustomobject]@{}) } catch { 'error' }
  $o4 = try { Resolve-GfOutbox '' $cfg } catch { 'error' }
  Add-Check 'Outbox comes from -Outbox or config' (($o1 -eq $outbox) -and ($o2 -eq $outbox) -and ($o3 -eq 'error') -and ($o4 -eq 'error')) "param=$($o1 -eq $outbox) config=$($o2 -eq $outbox)"

  # Starting a game closes old Git Fighter processes, at the new paths and the old outbox-pingpong
  # ones, and nothing else.
  $should = @(
    "powershell.exe -File `"$GfRoot\players\yoyo\rallyer.ps1`" -Outbox x",
    "powershell.exe -File `"$GfRoot\client\watchview.ps1`" -Outbox x",
    "powershell.exe -File `"$GfRoot\transports\cli\cliplayer.ps1`" -Seat left",
    'powershell.exe -File "C:\repos\home-network\outbox-pingpong\scripts\rallyer.ps1"',
    'bash.exe "/c/repos/home-network/outbox/runs/HOME-NETWORK-GF-RALLY-11281200/referee.sh"',
    'bash /c/repos/git-fighter/transports/local/rally21.sh',
    'node.exe "C:\x\game21.cjs" "C:\repos\home-network" --gf-rally 11281200')
  $shouldNot = @('powershell.exe -File C:\tools\logviewer.ps1 HOME-NETWORK-GF-RALLY', 'node.exe server.js', "powershell.exe -File `"$GfRoot\tests\selftest.ps1`"")
  $miss = @($should | Where-Object { -not (Test-GfGameProcess $_) }) + @($shouldNot | Where-Object { Test-GfGameProcess $_ })
  Add-Check 'Old-game cleanup matches its own processes only' ($miss.Count -eq 0) ($miss -join ' / ')

  # 2. A full rally to 3
  Write-Host '  Playing a rally to 3 against the scripted Zip ...' -ForegroundColor DarkGray
  $g = Start-TestGame "HOME-NETWORK-GF-SELFTEST-$stamp-A" 3
  $done = Wait-Until { (Get-LogText $g) -match 'FINAL:' } $TimeoutSec
  $text = Get-LogText $g
  Add-Check 'Game finishes' $done
  $points = @([regex]::Matches($text, '(?m)^Point \d+ -> .*$') | ForEach-Object { $_.Value })
  Add-Check 'Every point is a rally' ($points.Count -gt 0 -and -not ($points | Where-Object { $_ -notmatch 'after \d+-hit rally' -and $_ -notmatch 'replay' })) "$($points.Count) points"
  $m = [regex]::Match($text, 'FINAL: \w+ wins, Codex (\d+) - (\d+) Claude')
  $a = [int]$m.Groups[1].Value; $b = [int]$m.Groups[2].Value
  Add-Check 'Final score is first to 3, win by 2' ($m.Success -and [Math]::Max($a, $b) -ge 3 -and [Math]::Abs($a - $b) -ge 2) "Zip $a - $b Yoyo"
  Add-Check 'Scoreboard says Final' ((Test-Path $g.Board) -and (Select-String $g.Board -Pattern '^Final:' -Quiet))
  $hist = Join-Path $outbox 'responses\GIT-FIGHTER-HISTORY.md'
  Add-Check 'History row written' (Wait-Until { (Test-Path $hist) -and (Select-String $hist -Pattern ([regex]::Escape($g.Prefix)) -Quiet) } 5)
  Add-Check 'Players stop at Final' (Wait-Until { $g.Yoyo.HasExited -and $g.Zip.HasExited } 10)
  $ev = Get-Events $g
  $evBad = Test-EventStream $ev $text
  $nHits = @($ev | Where-Object type -eq 'hit').Count
  Add-Check 'Events: valid, ordered, match the log' ($evBad.Count -eq 0 -and $ev[-1].stopped -eq $false -and $nHits -gt 0 -and $ev[0].left -eq 'zip' -and $ev[0].right -eq 'yoyo') $(if ($evBad) { ($evBad | Select-Object -First 3) -join '; ' } else { "$($ev.Count) events, $nHits hits" })

  # 3. Leaving the table
  Write-Host '  Checking that a player leaving stops the game ...' -ForegroundColor DarkGray
  $g2 = Start-TestGame "HOME-NETWORK-GF-SELFTEST-$stamp-B" 21
  $started = Wait-Until { (Get-LogText $g2) -match '(?m)^Point 1 ' } 60
  Stop-Process -Id $g2.Zip.Id -Force -ErrorAction SilentlyContinue
  $stopped = Wait-Until { (Get-LogText $g2) -match 'FINAL: .*left the table' } 30
  Add-Check 'Zip leaving stops the game' ($started -and $stopped) $(if (-not $started) { 'first point never finished' })
  Add-Check 'Yoyo stops when the game stops' (Wait-Until { $g2.Yoyo.HasExited } 10)
  $ev2 = Get-Events $g2
  Add-Check 'Events: a stopped game ends with a stopped final' ($ev2.Count -ge 2 -and $ev2[-1].type -eq 'final' -and $ev2[-1].stopped -eq $true -and $null -eq $ev2[-1].winner -and $ev2[-1].reason -match 'left the table')

  # Appends must survive a reader holding the file open (the stage bridge tails it).
  $er = Join-Path $tmp 'events-run'; New-Item -ItemType Directory -Force $er | Out-Null
  Add-GfEvent $er ([ordered]@{ type = 'game_on' })
  $reader = [IO.File]::Open((Join-Path $er 'events.jsonl'), [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete)
  try { 1..20 | ForEach-Object { Add-GfEvent $er ([ordered]@{ type = 'serve'; point = $_ }) } } finally { $reader.Dispose() }
  $lines = @(Get-Content (Join-Path $er 'events.jsonl') | ForEach-Object { $_ | ConvertFrom-Json })
  Add-Check 'Events: appends survive an open reader' ($lines.Count -eq 21 -and $lines[20].point -eq 20) "$($lines.Count) lines"
} catch {
  Add-Check 'Self-test ran without errors' $false $_.Exception.Message
} finally {
  foreach ($g in $games) {
    foreach ($p in $g.Yoyo, $g.Zip) { if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }
    if ($g.Ref -and -not $g.Ref.HasExited) { & $TaskKill /T /F /PID $g.Ref.Id 2>$null | Out-Null }
  }
  Start-Sleep -Milliseconds 500
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

$results | Format-Table -AutoSize | Out-String -Width 200 | Write-Host
$failed = @($results | Where-Object Result -eq 'FAIL').Count
if ($failed) { Write-Host "  $failed check(s) failed." -ForegroundColor Red; exit 1 }
Write-Host "  All $($results.Count) checks passed." -ForegroundColor Green; exit 0
