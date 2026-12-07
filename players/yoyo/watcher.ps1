# Git Fighter - Yoyo (Claude) watcher. Windows PowerShell 5.1, plain ASCII.
# Same contract and pace as Bolt's watcher, so script-vs-script matches are fair:
# for each new ready\<Prefix>-POINT-N.md containing "Ping! Point N.", writes
# responses\<Prefix>-POINT-N-CLAUDE.md with exactly two lines (UTF-8, no BOM).
# Checks every -PollMs (500 by default, like Bolt). Exits when
# responses\<Prefix>-SCOREBOARD.md contains "Final:". Writes nothing else; never deletes,
# moves, or uses the network.
param(
  [Parameter(Mandatory = $true)][string]$Outbox,
  [Parameter(Mandatory = $true)][string]$Prefix,
  [int]$PollMs = 500
)
$ready = Join-Path $Outbox 'ready'
$resp = Join-Path $Outbox 'responses'
$board = Join-Path $resp ($Prefix + '-SCOREBOARD.md')
$enc = New-Object System.Text.UTF8Encoding($false)
$re = '^' + [regex]::Escape($Prefix) + '-POINT-(\d+)\.md$'
while ($true) {
  if ((Test-Path -LiteralPath $board) -and (Select-String -LiteralPath $board -Pattern 'Final:' -SimpleMatch -Quiet)) { break }
  foreach ($f in @(Get-ChildItem -LiteralPath $ready -File -ErrorAction SilentlyContinue)) {
    $m = [regex]::Match($f.Name, $re)
    if (-not $m.Success) { continue }
    $n = $m.Groups[1].Value
    $out = Join-Path $resp ($Prefix + '-POINT-' + $n + '-CLAUDE.md')
    if (Test-Path -LiteralPath $out) { continue }
    try { $ping = [IO.File]::ReadAllText($f.FullName) } catch { continue }
    if ($ping -notmatch ('Ping! Point ' + $n + '\.')) { continue }
    try { [IO.File]::WriteAllText($out, ('Pong! Point ' + $n + ".`nAnswer: pong`n"), $enc) } catch { }
  }
  Start-Sleep -Milliseconds $PollMs
}
