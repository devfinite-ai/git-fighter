# Git Fighter - Bolt (Grok) watcher. Windows PowerShell 5.1, plain ASCII.
# For each new ready\<Prefix>-POINT-N.md containing "Ping! Point N.", writes
# responses\<Prefix>-POINT-N-GROK.md with exactly two lines (UTF-8, no BOM).
# Exits when responses\<Prefix>-SCOREBOARD.md contains "Final:".
# Writes nothing else. Never deletes, moves, or uses the network.
param(
    [Parameter(Mandatory = $true)][string]$Outbox,
    [Parameter(Mandatory = $true)][string]$Prefix,
    [int]$PollMs = 500
)

$ErrorActionPreference = 'Stop'
$readyDir = Join-Path $Outbox 'ready'
$respDir = Join-Path $Outbox 'responses'
$scoreboard = Join-Path $respDir ($Prefix + '-SCOREBOARD.md')
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$pattern = '^' + [regex]::Escape($Prefix) + '-POINT-(\d+)\.md$'

function Test-Final {
    if (-not (Test-Path -LiteralPath $scoreboard)) { return $false }
    try {
        $text = [System.IO.File]::ReadAllText($scoreboard)
        return $text.Contains('Final:')
    } catch { return $false }
}

while ($true) {
    if (Test-Final) { break }

    if (Test-Path -LiteralPath $readyDir) {
        $files = Get-ChildItem -LiteralPath $readyDir -File -ErrorAction SilentlyContinue
        foreach ($f in $files) {
            $m = [regex]::Match($f.Name, $pattern)
            if (-not $m.Success) { continue }
            $n = $m.Groups[1].Value
            $out = Join-Path $respDir ($Prefix + '-POINT-' + $n + '-GROK.md')
            if (Test-Path -LiteralPath $out) { continue }

            # Only return a ping that says the matching point. Unsure means no file.
            try { $ping = [System.IO.File]::ReadAllText($f.FullName) } catch { continue }
            if ($ping -notmatch ('Ping! Point ' + $n + '\.')) { continue }

            $body = 'Pong! Point ' + $n + '.' + "`n" + 'Answer: pong' + "`n"
            try {
                [System.IO.File]::WriteAllText($out, $body, $utf8NoBom)
            } catch { }
        }
    }

    Start-Sleep -Milliseconds $PollMs
}