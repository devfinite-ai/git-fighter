param(
  [string]$Left = 'zip',
  [string]$Right = 'yoyo',
  [string]$Prefix = ''
)
# Git Fighter: the Fighters pane. A static ASCII portrait of each player, side by side, shown
# under the Referee. The art and card come from players/<id>/fighter.txt and player.json.
# Nothing here takes part in the game.
. (Join-Path $PSScriptRoot 'lib\common.ps1')
$Host.UI.RawUI.WindowTitle = 'Git Fighter | Fighters'
try { [Console]::CursorVisible = $false } catch { }

$l = Get-GfPlayer $Left; $r = Get-GfPlayer $Right
function Get-Art($p) { $f = Join-Path $p.Dir 'fighter.txt'; if (Test-Path $f) { @(Get-Content $f) } else { @("  ($($p.name))") } }
function Get-Spaced([string]$s) { ($s.ToUpper().ToCharArray() -join ' ') }
$la = Get-Art $l; $ra = Get-Art $r
$lc = @("  $($l.name.ToUpper())  ($($l.agent))") + @($l.card | ForEach-Object { "  $_" })
$rc = @("  $($r.name.ToUpper())  ($($r.agent))") + @($r.card | ForEach-Object { "  $_" })

Clear-Host
Write-Host ''
Write-Host ('  {0,-34}{1}' -f (Get-Spaced $l.name), (Get-Spaced $r.name)) -ForegroundColor Yellow
Write-Host ''
for ($i = 0; $i -lt [Math]::Max($la.Count, $ra.Count); $i++) {
  $a = if ($i -lt $la.Count) { $la[$i] } else { '' }; $b = if ($i -lt $ra.Count) { $ra[$i] } else { '' }
  Write-Host ('  ' + $a.PadRight(32)) -ForegroundColor $l.color -NoNewline
  Write-Host ('  ' + $b) -ForegroundColor $r.color
}
Write-Host ''
for ($i = 0; $i -lt [Math]::Max($lc.Count, $rc.Count); $i++) {
  $a = if ($i -lt $lc.Count) { $lc[$i] } else { '' }; $b = if ($i -lt $rc.Count) { $rc[$i] } else { '' }
  Write-Host ($a.PadRight(34)) -ForegroundColor $l.dimColor -NoNewline
  Write-Host $b -ForegroundColor $r.dimColor
}
if ($Prefix) { Write-Host ''; Write-Host "  match: $Prefix" -ForegroundColor DarkGray }
