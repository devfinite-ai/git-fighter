# Git Fighter transport: repo. A message to another machine's listener, carried as commits on
# one branch of the shared NAS remote (seconds per hop). Games: ping, wake. The protocol itself
# lives in outbox-protocol\repo-mode; this module only opens a sender for it.
# Dot-sourced after client\lib\common.ps1.

$TransportInfo = @{ Name = 'repo'; Order = 2; Games = @('ping', 'wake'); Targets = @(); DefaultTarget = 0
  Summary = 'Commits on the NAS git branch (seconds per hop, across machines)' }

function Test-TransportReady($ctx) {
  $ok = [bool](Find-GitBash)
  [pscustomobject]@{
    Rows = @(@("Sends a $($ctx.Game) over the NAS to", $ctx.To, 'DarkGray'), @('Git Bash', $(if ($ok) { 'READY' } else { 'MISSING' }), $(if ($ok) { 'Green' } else { 'Red' })))
    Note = ''; Overrides = @{}; CanServe = $ok
  }
}

function Start-TransportGame($ctx) {
  if ($ctx.Game -notin $TransportInfo.Games) { throw "Repo transport sends ping or wake, not '$($ctx.Game)'." }
  $bash = Find-GitBash
  if (-not $bash) { throw 'Git Bash not found. Install Git for Windows.' }
  $rm = Join-Path $GfRoot 'outbox-protocol\repo-mode'
  $run = Join-Path $ctx.Outbox "runs\GF-REPO-$($ctx.Match)"; New-Item -ItemType Directory -Force $run | Out-Null
  $sendSh = Join-Path $run 'send.sh'
  $q = { param($s) "'" + ("$s" -replace "'", "'\''") + "'" }
  $envs = "NODE=$(& $q $ctx.Node) REMOTE=$(& $q $ctx.Remote) BRANCH=$(& $q $ctx.Branch)"
  $body = @('#!/usr/bin/env bash', "printf '\033]0;Git Fighter | Sender ($($ctx.Node))\007'",
    "$envs bash '$(ConvertTo-Posix $rm)/send.sh' $(& $q $ctx.To) '$($ctx.Game)' $(& $q $ctx.Message)",
    "echo; read -p 'Press Enter to close.'") -join "`n"
  [IO.File]::WriteAllText($sendSh, $body + "`n")
  Start-Process -FilePath $bash -ArgumentList "`"$(ConvertTo-Posix $sendSh)`""
  Write-Host "  Opened: Sender ($($ctx.Node) -> $($ctx.To), $($ctx.Game)). Replies arrive through the NAS in seconds." -ForegroundColor Green
  Write-Host '  The other machine needs its listener running (outbox-protocol\repo-mode\README.md).' -ForegroundColor DarkGray
}

# The repo transport has no court: the sender window shows the round trip itself.
function Start-TransportReferee($ctx) { throw 'The repo transport has no referee.' }
