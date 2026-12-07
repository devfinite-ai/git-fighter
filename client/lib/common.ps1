# Git Fighter: shared helpers, dot-sourced by every PowerShell script in the repo.
#   . (Join-Path <repo root> 'client\lib\common.ps1')
# Plain ASCII. Windows PowerShell 5.1 and PowerShell 7.

$GfRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent

# Windows tools by full path: a window started from VS Code can have a stripped-down PATH.
$PSExe = [IO.Path]::Combine($env:SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
$TaskKill = [IO.Path]::Combine($env:SystemRoot, 'System32', 'taskkill.exe')

# Git Bash, found without relying on PATH: a new Windows Terminal window may not have git on it.
function Find-GitBash {
  $c = @()
  $g = Get-Command git.exe -ErrorAction SilentlyContinue
  if ($g) { $c += Join-Path (Split-Path (Split-Path $g.Source)) 'bin\bash.exe' }
  $c += "$env:ProgramFiles\Git\bin\bash.exe", "${env:ProgramFiles(x86)}\Git\bin\bash.exe", "$env:LOCALAPPDATA\Programs\Git\bin\bash.exe"
  $c | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
}
function Find-WindowsTerminal {
  $wt = Get-Command wt.exe -ErrorAction SilentlyContinue
  if (-not $wt -and (Test-Path "$env:LOCALAPPDATA\Microsoft\WindowsApps\wt.exe")) { $wt = Get-Command "$env:LOCALAPPDATA\Microsoft\WindowsApps\wt.exe" }
  $wt
}
function ConvertTo-Posix([string]$p) {
  if (Test-Path $p) { $p = (Resolve-Path $p).Path }
  '/' + $p.Substring(0, 1).ToLower() + ($p.Substring(2) -replace '\\', '/')
}

# ---- Settings -----------------------------------------------------------------------------
# gitfighter.config.json at the repo root (gitignored; copy gitfighter.config.example.json).
function Read-GfConfig([string]$Path = (Join-Path $GfRoot 'gitfighter.config.json')) {
  if (-not (Test-Path $Path)) { return [pscustomobject]@{} }
  Get-Content $Path -Raw | ConvertFrom-Json
}
function Get-GfSetting($Config, [string]$Name, $Default) {
  $v = $Config
  foreach ($part in $Name.Split('.')) {
    if ($null -eq $v -or -not ($v.PSObject.Properties.Name -contains $part)) { return $Default }
    $v = $v.$part
  }
  if ($null -eq $v -or "$v" -eq '') { $Default } else { $v }
}
# The outbox: -Outbox wins, then the config file. Live game data lives there, not in this repo.
function Resolve-GfOutbox([string]$Outbox, $Config) {
  $src = '-Outbox'
  if (-not $Outbox) { $Outbox = Get-GfSetting $Config 'outbox' ''; $src = 'gitfighter.config.json' }
  if (-not $Outbox) {
    throw "No outbox set. Pass -Outbox <folder>, or copy gitfighter.config.example.json to gitfighter.config.json and set `"outbox`"."
  }
  $Outbox = [Environment]::ExpandEnvironmentVariables($Outbox)
  if (-not [IO.Path]::IsPathRooted($Outbox)) { $Outbox = Join-Path $GfRoot $Outbox }
  if (-not (Test-Path $Outbox -PathType Container)) { throw "The outbox from $src does not exist: $Outbox" }
  $Outbox = (Resolve-Path $Outbox).Path
  foreach ($d in 'ready', 'responses', 'runs') { New-Item -ItemType Directory -Force (Join-Path $Outbox $d) | Out-Null }
  $Outbox
}

# ---- Players ------------------------------------------------------------------------------
# One folder per player under players/, each with player.json (see docs/ARCHITECTURE.md).
function Get-GfPlayers([switch]$All) {
  Get-ChildItem (Join-Path $GfRoot 'players') -Directory | ForEach-Object {
    $f = Join-Path $_.FullName 'player.json'
    if (Test-Path $f) {
      $p = Get-Content $f -Raw | ConvertFrom-Json
      $p | Add-Member -NotePropertyName Dir -NotePropertyValue $_.FullName -Force
      $p | Add-Member -NotePropertyName Label -NotePropertyValue "$($p.name) ($($p.agent))" -Force
      if ($All -or $p.enabled) { $p }
    }
  } | Sort-Object order
}
function Get-GfPlayer([string]$Id) {
  $p = Get-GfPlayers -All | Where-Object id -eq $Id
  if (-not $p) { throw "No player '$Id' (expected players\$Id\player.json)." }
  $p
}
# First existing match for a list of path globs (environment variables expanded), newest first.
function Find-GfFile([object[]]$Globs) {
  foreach ($g in @($Globs)) {
    if (-not $g) { continue }
    $hit = Get-ChildItem ([Environment]::ExpandEnvironmentVariables($g)) -File -ErrorAction SilentlyContinue |
      Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($hit) { return $hit.FullName }
  }
  $null
}
# Fill {name} placeholders in a manifest argument list.
function Expand-GfArgs([object[]]$Template, [hashtable]$Values) {
  foreach ($a in @($Template)) {
    $s = "$a"
    foreach ($k in $Values.Keys) { $s = $s.Replace("{$k}", "$($Values[$k])") }
    $s
  }
}
# A player's CLI environment (for example CLAUDE_CONFIG_DIR), applied to this process only:
# never user or machine level. Returns the previous values so the caller can restore them.
function Set-GfPlayerEnv($Player) {
  $old = @{}
  # A saved long-lived token (cli.token.env names the variable the CLI reads), decrypted for this
  # process only. Never printed or logged.
  if ($Player.cli.token.env) {
    $t = Get-GfToken $Player.id
    if ($t) { $old[$Player.cli.token.env] = [Environment]::GetEnvironmentVariable($Player.cli.token.env, 'Process'); [Environment]::SetEnvironmentVariable($Player.cli.token.env, $t, 'Process') }
  }
  $envs = $Player.cli.env
  if ($envs) {
    foreach ($p in $envs.PSObject.Properties) {
      $old[$p.Name] = [Environment]::GetEnvironmentVariable($p.Name, 'Process')
      $v = [Environment]::ExpandEnvironmentVariables("$($p.Value)")
      if ($p.Name -like '*_DIR' -or $p.Name -like '*_HOME') { New-Item -ItemType Directory -Force $v | Out-Null }
      [Environment]::SetEnvironmentVariable($p.Name, $v, 'Process')
    }
  }
  $old
}
# Long-lived CLI tokens, one file per player under %LOCALAPPDATA%\GitFighter\secrets, encrypted
# with Windows DPAPI for the current user (only this Windows account on this PC can read it).
function Get-GfTokenPath([string]$Id) { Join-Path $env:LOCALAPPDATA "GitFighter\secrets\$Id.token" }
function Save-GfToken([string]$Id, [Security.SecureString]$Secure) {
  $f = Get-GfTokenPath $Id; New-Item -ItemType Directory -Force (Split-Path $f) | Out-Null
  Set-Content -Path $f -Value (ConvertFrom-SecureString $Secure) -Encoding ASCII
}
function Get-GfToken([string]$Id) {
  $f = Get-GfTokenPath $Id
  if (-not (Test-Path $f)) { return $null }
  try {
    $s = ConvertTo-SecureString (Get-Content $f -Raw).Trim()
    $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
  } catch { $null }
}
function Restore-GfPlayerEnv([hashtable]$Old) {
  foreach ($k in $Old.Keys) { [Environment]::SetEnvironmentVariable($k, $Old[$k], 'Process') }
}
# Sign-in check for a CLI player, from its manifest's cli.auth block. Runs the CLI's own status
# command and looks only at its exit code or a true/false field: no credential is read, shown,
# logged or stored by Git Fighter. Returns MISSING, SIGNED IN, SIGNED OUT or UNKNOWN.
function Test-GfWatcher($Player) { if (Test-Path (Join-Path $Player.Dir $Player.cli.watcher.script)) { 'READY' } else { 'MISSING' } }
# Like for like in CLI matches: a player plays through its watcher if it has no CLI, or if its
# opponent is watcher-only (script vs script); otherwise it makes real CLI calls.
function Test-GfUsesWatcher($Player, $Opponent) {
  if (-not $Player.cli.watcher) { return $false }
  if (-not @($Player.cli.exe).Count) { return $true }
  [bool]($Opponent -and $Opponent.cli.watcher -and -not @($Opponent.cli.exe).Count)
}
function Test-GfAuth($Player) {
  # A player that only answers through its own outbox watcher (cli.watcher, no exe) has no sign-in.
  if ($Player.cli.watcher -and -not @($Player.cli.exe).Count) { return (Test-GfWatcher $Player) }
  $exe = Find-GfFile $Player.cli.exe
  if (-not $exe) { return 'MISSING' }
  $a = $Player.cli.auth
  if (-not $a) { return 'UNKNOWN' }
  $old = Set-GfPlayerEnv $Player
  try {
    $out = & $exe @(@($a.args)) 2>$null
    $ec = $LASTEXITCODE
    if ($a.signedIn -eq 'exit0') { if ($ec -eq 0) { 'SIGNED IN' } else { 'SIGNED OUT' } }
    elseif ($a.signedIn -like 'json:*') {
      $field = $a.signedIn.Substring(5)
      $ok = $false
      try { $ok = (($out | Out-String) | ConvertFrom-Json).$field -eq $true } catch { return 'UNKNOWN' }
      if ($ok) { 'SIGNED IN' } elseif ($Player.cli.token.env -and (Get-GfToken $Player.id)) { 'SIGNED IN (token)' } else { 'SIGNED OUT' }
    } else { 'UNKNOWN' }
  } catch { 'UNKNOWN' } finally { Restore-GfPlayerEnv $old }
}

# ---- Windows and panes --------------------------------------------------------------------
function Format-GfCmd([string]$File, [string[]]$ArgList) {
  (@($PSExe, '-NoProfile', '-NoExit', '-ExecutionPolicy', 'Bypass', '-File', $File) + $ArgList |
    ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -join ' '
}
function Start-GfWindow([string]$File, [string[]]$ArgList) {
  # Start-Process joins arguments with spaces, so quote any that contain one.
  $all = @('-NoProfile', '-NoExit', '-ExecutionPolicy', 'Bypass', '-File', $File) + $ArgList |
    ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }
  Start-Process $PSExe -ArgumentList $all
}
# The 2x2 snap layout: Referee (this pane) | left player, Fighters | right player.
# In Windows Terminal (a game started from the start screen or -Direct) this splits the current
# window; otherwise each pane gets its own window. Focus moves by pane id (focus-pane -t 0 =
# the Referee), not move-focus: move-focus can be skipped while panes are still opening, which
# stacked Fighters under the right column instead of under the Referee.
function Open-GfPanes([bool]$InWindow, $Left, [string]$LeftFile, [string[]]$LeftArgs, $Right, [string]$RightFile, [string[]]$RightArgs) {
  $fighters = Join-Path $GfRoot 'client\fighters.ps1'
  $fArgs = @('-Left', $Left.id, '-Right', $Right.id)
  $wt = Find-WindowsTerminal
  if ($InWindow -and $env:WT_SESSION -and $wt) {
    $lc = Format-GfCmd $LeftFile $LeftArgs; $rc = Format-GfCmd $RightFile $RightArgs; $fc = Format-GfCmd $fighters $fArgs
    Start-Process -FilePath $wt.Source -ArgumentList "-w 0 split-pane -V -s 0.5 --title `"Git Fighter | $($Left.Label)`" $lc ; split-pane -H -s 0.5 --title `"Git Fighter | $($Right.Label)`" $rc ; focus-pane -t 0 ; split-pane -H -s 0.5 --title `"Git Fighter | Fighters`" $fc ; focus-pane -t 0"
  } else {
    Start-GfWindow $RightFile $RightArgs
    Start-GfWindow $LeftFile $LeftArgs
    Start-GfWindow $fighters $fArgs
  }
}
# Is this command line one of Git Fighter's own game processes? Only its pane and referee
# scripts, the local referee shells and Codex's watcher: never unrelated tools that merely
# mention a game name. Matches the old home-network\outbox-pingpong paths too, while both exist.
function Test-GfGameProcess([string]$CommandLine) {
  $names = 'splash|rallyer|racer|zipview|watchview|referee|cliplayer|cli21|fighters|fake|fakezip|watcher'
  $root = [regex]::Escape($GfRoot)
  ($CommandLine -match "$root\\(client|players\\[\w-]+|transports\\[\w-]+)\\($names)\.ps1") -or
  ($CommandLine -match "outbox-pingpong\\scripts\\($names)\.ps1") -or
  ($CommandLine -match '/runs/[^/]*GF-[^/]+/referee\.sh') -or
  ($CommandLine -match '(transports/local|outbox-pingpong/scripts)/(rally|race)21\.sh') -or
  ($CommandLine -match 'game21\.cjs.*--gf-rally')
}
# Close windows and processes left from earlier games (never this window or this game's).
function Close-OldGames([string]$Prefix, [string]$Match) {
  Get-CimInstance Win32_Process | Where-Object {
    $_.ProcessId -ne $PID -and $_.Name -in 'powershell.exe', 'pwsh.exe', 'bash.exe', 'node.exe' -and $_.CommandLine -and
    (Test-GfGameProcess $_.CommandLine) -and
    $_.CommandLine -notmatch [regex]::Escape($Prefix) -and $_.CommandLine -notmatch "--gf-rally $Match"
  } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

# ---- Results ------------------------------------------------------------------------------
# One Markdown table row per finished game in <outbox>/responses/GIT-FIGHTER-HISTORY.md.
# (The bash referees write the same row format themselves.)
function Add-GfHistory([string]$Outbox, [string]$Prefix, [string]$Game, [int]$Target, [int]$LeftScore, [int]$RightScore, [string]$Result) {
  $h = Join-Path $Outbox 'responses\GIT-FIGHTER-HISTORY.md'
  if (-not (Test-Path $h)) { Set-Content $h "# Git Fighter match history`n`n| Finished | Match | Game | First to | Score (Zip - Yoyo) | Result |`n|---|---|---|---|---|---|" }
  Add-Content $h ("| {0} | {1} | {2} | {3} | {4} - {5} | {6} |" -f (Get-Date -Format 'yyyy-MM-dd HH:mm'), $Prefix, $Game, $Target, $LeftScore, $RightScore, $Result)
}

# Structured events for the stage (docs/EVENTS.md): one JSON object per line appended to
# <outbox>/runs/<game>/events.jsonl. $Fields is an [ordered] dictionary starting with 'type'.
# Opened for append with FileShare.ReadWrite and retried, so a reader (the stage bridge, or
# anything tailing the file) can never cost a line. referee.log stays separate and unchanged.
function Add-GfEvent([string]$Run, $Fields) {
  $o = [ordered]@{ v = 1; t = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", [Globalization.CultureInfo]::InvariantCulture) }
  foreach ($k in $Fields.Keys) { $o[$k] = $Fields[$k] }
  $line = (ConvertTo-Json -InputObject $o -Compress -Depth 5) + "`n"
  $f = Join-Path $Run 'events.jsonl'
  for ($i = 0; $i -lt 50; $i++) {
    try {
      $fs = [IO.File]::Open($f, [IO.FileMode]::Append, [IO.FileAccess]::Write, [IO.FileShare]::ReadWrite)
      try { $b = [Text.Encoding]::UTF8.GetBytes($line); $fs.Write($b, 0, $b.Length) } finally { $fs.Dispose() }
      return
    } catch { Start-Sleep -Milliseconds 20 }
  }
}

# ---- Stage (the animated view; src/GitFighter.Stage) ----------------------------------------
# The bridge is a small .NET app that follows the newest events.jsonl and serves the stage page.
# It keeps running between games (it moves to each new game by itself); -StopStage ends it.
$GfStageProject = Join-Path $GfRoot 'src\GitFighter.Stage'
$GfStageDll = Join-Path $GfStageProject 'bin\Release\net10.0\GitFighter.Stage.dll'
$GfStageEdgeDir = Join-Path $env:LOCALAPPDATA 'GitFighter\stage-edge'
function Find-GfDotnet { @("$env:ProgramFiles\dotnet\dotnet.exe", "${env:ProgramFiles(x86)}\dotnet\dotnet.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1 }
function Find-GfEdge {
  @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") |
    Where-Object { Test-Path $_ } | Select-Object -First 1
}
function Get-GfStageUrl($Config) { "http://localhost:$(Get-GfSetting $Config 'stage.port' 5121)" }
function Test-GfStageUp([string]$Url) {
  try { (Invoke-RestMethod -Uri "$Url/api/health" -TimeoutSec 2 -UseBasicParsing).ok -eq $true } catch { $false }
}
# Build the bridge if it is missing or older than its sources, start it hidden, wait until it answers.
function Start-GfStageBridge($Config) {
  $url = Get-GfStageUrl $Config
  if (Test-GfStageUp $url) { return $url }
  $dotnet = Find-GfDotnet
  if (-not $dotnet) { throw 'The stage needs the .NET SDK (dotnet.exe not found under Program Files).' }
  $newest = Get-ChildItem $GfStageProject -Recurse -File -Include *.cs, *.csproj |
    Where-Object { $_.FullName -notmatch '\\(bin|obj)\\' } | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
  if (-not (Test-Path $GfStageDll) -or (Get-Item $GfStageDll).LastWriteTimeUtc -lt $newest.LastWriteTimeUtc) {
    Write-Host '  Building the stage bridge ...' -ForegroundColor DarkGray
    $out = & $dotnet build (Join-Path $GfStageProject 'GitFighter.Stage.csproj') -c Release --nologo -v q 2>&1
    if ($LASTEXITCODE -ne 0) { throw "Stage bridge build failed: $(($out | Select-Object -Last 5) -join ' ')" }
  }
  $logDir = Join-Path $env:LOCALAPPDATA 'GitFighter'; New-Item -ItemType Directory -Force $logDir | Out-Null
  Start-Process -FilePath $dotnet -ArgumentList "`"$GfStageDll`"" -WorkingDirectory $GfStageProject -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logDir 'stage-bridge.log') -RedirectStandardError (Join-Path $logDir 'stage-bridge-errors.log') | Out-Null
  for ($i = 0; $i -lt 60; $i++) { if (Test-GfStageUp $url) { return $url }; Start-Sleep -Milliseconds 500 }
  throw "The stage bridge did not start. See $(Join-Path $logDir 'stage-bridge-errors.log')."
}
# The stage window: Edge in app mode (no tabs or address bar) with its own profile, so it never
# joins your normal browser windows. One window at a time: it follows each new game itself.
function Open-GfStageWindow([string]$Url, [switch]$Maximized) {
  $open = Get-CimInstance Win32_Process -Filter "Name = 'msedge.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($GfStageEdgeDir) }
  if ($open) { return }
  $edge = Find-GfEdge
  if (-not $edge) { Start-Process $Url; return }
  $size = if ($Maximized) { '--start-maximized' } else { '--window-size=1280,760' }
  Start-Process -FilePath $edge -ArgumentList "--app=$Url", "--user-data-dir=`"$GfStageEdgeDir`"", '--no-first-run', '--no-default-browser-check', $size
}
function Start-GfStage([string]$View, $Config) {
  try {
    $url = Start-GfStageBridge $Config
    Open-GfStageWindow $url -Maximized:($View -eq 'stage')
    Write-Host "  Stage: $url (follows the newest game; R in the stage replays, F full screen)." -ForegroundColor Cyan
  } catch {
    # The stage is only a view: if it can't start, the game still runs in the terminal.
    Write-Host "  Stage not started: $($_.Exception.Message)" -ForegroundColor Yellow
  }
}
function Stop-GfStage {
  Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $_.CommandLine -and (($_.Name -eq 'dotnet.exe' -and $_.CommandLine.Contains('GitFighter.Stage.dll')) -or
      ($_.Name -eq 'msedge.exe' -and $_.CommandLine.Contains($GfStageEdgeDir)))
  } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

# ---- Transports ---------------------------------------------------------------------------
# Each transports/<name>/transport.ps1 defines the same four things (see docs/ARCHITECTURE.md):
#   $TransportInfo, Test-TransportReady, Start-TransportGame, Start-TransportReferee
function Get-GfTransports {
  Get-ChildItem (Join-Path $GfRoot 'transports') -Directory |
    Where-Object { Test-Path (Join-Path $_.FullName 'transport.ps1') } |
    ForEach-Object { & { param($f) . $f; [pscustomobject]$TransportInfo } (Join-Path $_.FullName 'transport.ps1') } |
    Sort-Object Order
}
function Get-GfTransportFile([string]$Name) {
  $f = Join-Path $GfRoot "transports\$Name\transport.ps1"
  if (-not (Test-Path $f)) { throw "No transport '$Name' (expected transports\$Name\transport.ps1)." }
  $f
}
# Run the Referee for a game: in this pane (start screen, -Direct), else in a window of its own.
function Invoke-GfReferee([hashtable]$Ctx, [string]$Prefix, [bool]$NoAck) {
  $splat = @{ Outbox = $Ctx.Outbox; Prefix = $Prefix; Transport = $Ctx.Transport; Game = $Ctx.Game; Target = $Ctx.Target
    Sound = $Ctx.Sound; Left = $Ctx.Left.id; Right = $Ctx.Right.id; NoAck = $NoAck }
  $referee = Join-Path $GfRoot 'client\referee.ps1'
  if ($Ctx.InWindow) { & $referee @splat }
  else {
    $a = foreach ($k in $splat.Keys) { if ($k -eq 'NoAck') { if ($NoAck) { '-NoAck' } } else { "-$k"; "$($splat[$k])" } }
    Start-GfWindow $referee @($a)
  }
}
