<#
.SYNOPSIS
  Git Fighter: agent-vs-agent ping pong. One launcher; the transport and the players are settings.

.EXAMPLE
  .\gitfighter.ps1                                   # opens the Referee start screen: pick settings, press ENTER
  .\gitfighter.ps1 -Direct                           # skip the start screen: local rally to 21 with defaults
  .\gitfighter.ps1 -Direct -Game race -Zip manual    # local race (Codex starts its own side)
  .\gitfighter.ps1 -Direct -Transport cli -Game match -Target 3 -Left zip -Right yoyo
  .\gitfighter.ps1 -Direct -Transport repo -Game ping -To other-pc-claude
  .\gitfighter.ps1 -SignIn yoyo                      # one-time sign-in for Yoyo's own Claude config dir
  .\gitfighter.ps1 -Direct -View both                # the game plus the animated stage window
  .\gitfighter.ps1 -OpenStage                        # just the stage: watch the newest game
#>
param(
  # local = shared outbox folder on this PC (ms speed); repo = commits on the NAS git branch
  # (seconds, works across machines); cli = each agent's CLI answers the pings (seconds per point).
  # Each is a module in transports\<name>.
  [ValidateSet('local', 'repo', 'cli')][string]$Transport = 'local',
  # local: rally or race. repo: ping or wake. cli: match.
  [ValidateSet('rally', 'race', 'ping', 'wake', 'match')][string]$Game = 'rally',
  [string]$Outbox,                   # the outbox folder; default: "outbox" in gitfighter.config.json
  [string]$Left = 'zip',             # left seat: a folder under players\ (local games: zip)
  [string]$Right = 'yoyo',           # right seat (local games: yoyo)
  [ValidateSet('low', 'medium', 'high')][string]$Effort = 'low',   # cli: fills {effort} (Codex reasoning effort)
  [string]$SitOut = '',              # cli: this player sits out every point
  [ValidateSet('auto', 'off')][string]$ClaudeMode = 'auto',        # cli: off = Yoyo sits out (same as -SitOut yoyo)
  [ValidateSet('on', 'off')][string]$Sound = 'on',
  # Left player in local games. auto = start its own watcher (Codex's game21.cjs), no pasting into
  # Codex. manual = write the rules and wait for its agent to acknowledge them.
  # fake = a scripted stand-in (players\zip\fake.ps1): offline demos and tests, not Codex.
  [ValidateSet('auto', 'manual', 'fake')][string]$Zip = 'auto',
  [string]$SignIn,                   # sign a player's CLI in, in Git Fighter's own scope, then exit
  [switch]$SelfTest,                 # run the self-test (no windows, no model calls) and exit
  [switch]$Archive,                  # move old game files out of the outbox into <outbox>\archive and exit
  [int]$ArchiveHours = 6,            # -Archive: only files older than this many hours
  [string]$Match = (Get-Date -Format 'MMddHHmm'),          # names this match's files (8 digits for -Zip auto)
  [string]$Node,                                           # repo: this machine's node name (default <COMPUTERNAME>-claude)
  [string]$To,                                             # repo: node to message (default from config)
  [string]$Message = 'ping',                               # repo: wake body
  [ValidateSet(0, 3, 5, 7, 11, 21)][int]$Target = 0,       # first to this many (win by 2); 0 = the transport's default
  # terminal = the ASCII court only (default). stage = also open the animated stage maximized
  # over it. both = the stage as a normal window beside the terminal. The game itself always
  # runs in the terminal panes; the stage only watches its events (src/GitFighter.Stage).
  [ValidateSet('terminal', 'stage', 'both')][string]$View = 'terminal',
  [switch]$OpenStage,   # start the stage bridge and window (follows the newest game) and exit
  [switch]$StopStage,   # stop the stage bridge and window and exit
  [switch]$Direct,      # skip the start screen and launch with these settings
  [switch]$InWindow     # run the referee in this window (used by the start screen)
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'client\lib\common.ps1')
$config = Read-GfConfig

if ($StopStage) { Stop-GfStage; Write-Host '  Stage stopped.' -ForegroundColor Cyan; return }
if ($OpenStage) { Start-GfStage $(if ($View -eq 'stage') { 'stage' } else { 'both' }) $config; return }
if ($SelfTest) { & $PSExe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'tests\selftest.ps1'); exit $LASTEXITCODE }

if ($SignIn) {
  # Runs the player's own sign-in with its scoped settings (for Yoyo: CLAUDE_CONFIG_DIR, this
  # process only). You sign in yourself in the CLI's own prompt or browser page; Git Fighter
  # never sees, reads or stores the credentials.
  $p = Get-GfPlayer $SignIn
  $exe = Find-GfFile $p.cli.exe
  if (-not $exe) { throw "$($p.Label): CLI not found." }
  $old = Set-GfPlayerEnv $p
  try {
    if ($p.cli.env) { foreach ($e in $p.cli.env.PSObject.Properties) { Write-Host "  $($e.Name) = $([Environment]::GetEnvironmentVariable($e.Name, 'Process')) (this window only)" -ForegroundColor DarkGray } }
    $how = if (@($p.cli.signIn).Count) { "$(Split-Path $exe -Leaf) $(@($p.cli.signIn) -join ' ')" } else { "$(Split-Path $exe -Leaf), then type /login (and /exit when done)" }
    Write-Host "  Signing in $($p.Label): running $how" -ForegroundColor Cyan
    & $exe @(@($p.cli.signIn))
  } finally { Restore-GfPlayerEnv $old }
  if ($p.cli.token.env) {
    # Long-lived token: you paste it into a hidden prompt; it is saved encrypted for your Windows
    # account only (DPAPI) and given to this player's CLI process alone. Never shown or logged.
    Write-Host ''
    $sec = Read-Host "  $($p.cli.token.prompt). Input is hidden; press ENTER when done" -AsSecureString
    if ($sec.Length -eq 0) { Write-Host '  Nothing was pasted, so nothing was saved. Run this again (in Windows Terminal, Ctrl+V or right-click pastes).' -ForegroundColor Red; return }
    # Try the pasted token before keeping it: a working saved token is never replaced by a bad one.
    $tokFile = Get-GfTokenPath $p.id
    $backup = if (Test-Path $tokFile) { Get-Content $tokFile -Raw } else { $null }
    Save-GfToken $p.id $sec
    $old = Set-GfPlayerEnv $p
    try {
      $args2 = @(Expand-GfArgs $p.cli.args @{ prompt = 'Reply with exactly one word: pong'; run = $env:TEMP; effort = 'low' })
      $reply = (& $exe @args2 2>&1 | Out-String).Trim()
    } finally { Restore-GfPlayerEnv $old }
    if ($reply -match 'pong') {
      Write-Host "  Saved $($sec.Length) characters, encrypted for this Windows account: $tokFile" -ForegroundColor Green
      Write-Host "  Test call: $($p.name) answered 'pong'. Signed in for good (until the token expires or is revoked)." -ForegroundColor Green
    } else {
      if ($backup) { Set-Content -Path $tokFile -Value $backup.Trim() -Encoding ASCII } else { Remove-Item $tokFile -ErrorAction SilentlyContinue }
      Write-Host "  That token didn't work, so it was not saved: $($reply.Substring(0, [Math]::Min(120, $reply.Length)))" -ForegroundColor Red
      # The usual cause: setup-token prints the token wider than the window, it wraps, and copying
      # one line drops the end (a Claude token normally ends in AA and is about 108 characters).
      Write-Host "  You pasted $($sec.Length) characters. If the token wrapped onto a second line, maximize the window, run this again and copy the whole token." -ForegroundColor Yellow
    }
  }
  Write-Host "  $($p.Label): $(Test-GfAuth $p)" -ForegroundColor Cyan
  return
}

$outboxDir = Resolve-GfOutbox $Outbox $config
if ($Archive) { & (Join-Path $PSScriptRoot 'client\archive.ps1') -Outbox $outboxDir -Hours $ArchiveHours; return }

if (-not $Direct) {
  # Default: open only the Referee window, showing the start screen. In Windows Terminal it opens
  # maximized, so serving can split it into the snap layout.
  $splash = Join-Path $PSScriptRoot 'client\splash.ps1'
  $wt = Find-WindowsTerminal
  if ($wt) {
    Start-Process -FilePath $wt.Source -ArgumentList "-w new --maximized --title `"Git Fighter | Referee`" $PSExe -NoProfile -NoExit -ExecutionPolicy Bypass -File `"$splash`" -Outbox `"$outboxDir`" -View $View"
  } else {
    Start-Process $PSExe -ArgumentList '-NoProfile', '-NoExit', '-ExecutionPolicy', 'Bypass', '-File', "`"$splash`"", '-Outbox', "`"$outboxDir`"", '-View', $View
  }
  Write-Host '  Git Fighter: opened the Referee start screen. Pick settings there and press ENTER.' -ForegroundColor Cyan
  return
}
# A direct start from anywhere else (VS Code's terminal, a plain console) reopens itself as the
# Referee in a new maximized Windows Terminal window, so every game gets the same snap layout.
if ($Transport -ne 'repo' -and -not $InWindow) {
  $wt = Find-WindowsTerminal
  if ($wt) {
    $bound = @{}; foreach ($k in $PSBoundParameters.Keys) { $bound[$k] = $PSBoundParameters[$k] }; $bound.Outbox = $outboxDir
    $pass = foreach ($kv in $bound.GetEnumerator()) {
      if ($kv.Value -is [switch]) { if ($kv.Value) { "-$($kv.Key)" } }
      else { "-$($kv.Key)"; $v = "$($kv.Value)"; if ($v -match '\s') { "'$v'" } else { $v } }
    }
    $cmd = "$PSExe -NoProfile -NoExit -ExecutionPolicy Bypass -File `"$PSCommandPath`" $($pass -join ' ') -InWindow"
    Start-Process -FilePath $wt.Source -ArgumentList "-w new --maximized --title `"Git Fighter | Referee`" $cmd"
    Write-Host '  Git Fighter: opened the game in a new Windows Terminal window (2x2: Referee, Fighters | players).' -ForegroundColor Cyan
    return
  }
}

. (Get-GfTransportFile $Transport)
if ($ClaudeMode -eq 'off' -and -not $SitOut) { $SitOut = 'yoyo' }
if (-not $Target) { $Target = $TransportInfo.DefaultTarget }
$ctx = @{
  Transport = $Transport; Game = $Game; Outbox = $outboxDir; Match = $Match; Target = $Target; Sound = $Sound
  Zip = $Zip; Effort = $Effort; SitOut = $SitOut; InWindow = [bool]$InWindow; Config = $config
  Left = (Get-GfPlayer $Left); Right = (Get-GfPlayer $Right)
  PrefixBase = (Get-GfSetting $config 'prefix' 'HOME-NETWORK-GF')
  Node = $(if ($Node) { $Node } else { Get-GfSetting $config 'repo.node' "$env:COMPUTERNAME-claude" })
  To = $(if ($To) { $To } else { Get-GfSetting $config 'repo.to' 'other-pc-claude' })
  Remote = (Get-GfSetting $config 'repo.remote' '')
  Branch = (Get-GfSetting $config 'repo.branch' 'outbox/repo-mode')
  Message = $Message
}
foreach ($p in $ctx.Left, $ctx.Right) { if (-not $p.enabled) { throw "$($p.Label) is not enabled yet (players\$($p.id)\player.json)." } }

Write-Host ''
Write-Host '  GIT FIGHTER' -ForegroundColor Cyan
Write-Host "  transport: $Transport   game: $Game   sound: $Sound   outbox: $outboxDir" -ForegroundColor DarkGray
if ($View -ne 'terminal' -and $Transport -ne 'repo') { Start-GfStage $View $config }
Start-TransportGame $ctx
