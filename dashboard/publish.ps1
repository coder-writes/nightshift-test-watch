$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$site = Join-Path $repo '_site'
New-Item -ItemType Directory -Force -Path $site | Out-Null
foreach ($file in 'index.html', 'style.css', 'app.js') {
    Copy-Item (Join-Path $PSScriptRoot $file) (Join-Path $site $file)
}
Copy-Item (Join-Path $repo 'demo/night-shift.mp4') $site
Copy-Item (Join-Path $repo 'demo/cover.png') $site
Copy-Item (Join-Path $repo 'evidence/recovery.txt') $site
Copy-Item (Join-Path $repo 'evidence/report-in-progress.md') $site
$record = Get-Content (Join-Path $site 'recovery.txt') |
    Where-Object { $_.StartsWith('{') } |
    ForEach-Object { ConvertFrom-Json -InputObject $_ }
if ($record[-1].event -ne 'shift.finished' -or $record[-1].verified -ne 1) {
    throw 'Recovery console is incomplete'
}
$index = Join-Path $site 'index.html'
$html = Get-Content $index -Raw
$html = $html.Replace('../evidence/', './').Replace('../demo/', './')
Set-Content $index -Value $html -Encoding utf8
node --check (Join-Path $site 'app.js')
if ($LASTEXITCODE -ne 0) { throw 'Dashboard JavaScript failed its syntax check' }
Write-Host "Built $($record.Count) recorded events and the recovery video."
