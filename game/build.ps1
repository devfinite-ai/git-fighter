param([string]$Destination = "$PSScriptRoot\out")
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Path $Destination -Force | Out-Null
$Destination = (Resolve-Path -LiteralPath $Destination).Path
$html = [IO.File]::ReadAllText("$PSScriptRoot\web\index.html")
$splash = [Convert]::ToBase64String([IO.File]::ReadAllBytes("$PSScriptRoot\design\07\title.png"))
$html = $html.Replace('../design/07/title.png',"data:image/png;base64,$splash")
foreach ($unit in 'arena','city','cast','sound','forge','snapshots','outfit','league','showdown','editor','club','play') {
    $src = [IO.File]::ReadAllText("$PSScriptRoot\web\$unit.js")
    $html = $html.Replace("<script src=""$unit.js""></script>", "<script>$src</script>")
}
if ($html.Contains('<script src=')) { throw 'External dependency in demo' }
[IO.File]::WriteAllText("$Destination\GitFighter.html", $html, [Text.UTF8Encoding]::new($false))
Get-FileHash "$Destination/GitFighter.html"
