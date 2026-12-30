# Packages the widget, copies the tray app and builds the source bundle into dist\.
# Usage:  powershell -ExecutionPolicy Bypass -File dev\make-dist.ps1 -Version 1.8.0
param([Parameter(Mandatory = $true)][string]$Version)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null

& node (Join-Path $root 'tools\node_modules\icuewidget-cli\node-bin\icuewidget.js') package (Join-Path $root 'widget\VerseDeck') -o (Join-Path $dist 'VerseDeck.icuewidget')
if ($LASTEXITCODE -ne 0) { throw 'widget packaging failed' }
Copy-Item (Join-Path $root 'companion\VerseDeckLink.exe') (Join-Path $dist 'VerseDeckLink.exe') -Force
Copy-Item (Join-Path $root 'LICENSE') (Join-Path $dist 'LICENSE') -Force

$stage = Join-Path $root 'dev\.source-stage'
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage -Confirm:$false }
$top = Join-Path $stage 'VerseDeck-source'
New-Item -ItemType Directory -Force (Join-Path $top 'companion'), (Join-Path $top 'dev'), (Join-Path $top 'tools'), (Join-Path $top 'widget') | Out-Null
Copy-Item (Join-Path $root 'widget\VerseDeck') (Join-Path $top 'widget') -Recurse
Copy-Item (Join-Path $root 'companion\src') (Join-Path $top 'companion') -Recurse
Copy-Item (Join-Path $root 'companion\build.ps1'), (Join-Path $root 'companion\VerseDeckLink.csproj') (Join-Path $top 'companion')
Get-ChildItem (Join-Path $root 'dev') -File | Where-Object { $_.Extension -in '.js', '.json', '.ps1' } | Copy-Item -Destination (Join-Path $top 'dev')
Copy-Item (Join-Path $root 'dev\fixtures') (Join-Path $top 'dev') -Recurse
Copy-Item (Join-Path $root 'tools\package.json'), (Join-Path $root 'tools\package-lock.json') (Join-Path $top 'tools')
Copy-Item (Join-Path $root 'README.md'), (Join-Path $root 'LICENSE') $top
Copy-Item (Join-Path $root 'docs') $top -Recurse
# The README that ships next to the files has no docs folder beside it, so its picture blocks are removed.
$readme = [System.IO.File]::ReadAllText((Join-Path $root 'README.md'))
$readme = [regex]::Replace($readme, '(?s)<!-- images:start -->.*?<!-- images:end -->\r?\n\r?\n', '')
[System.IO.File]::WriteAllText((Join-Path $dist 'README.md'), $readme)

$zip = Join-Path $dist "VerseDeck-source-$Version.zip"
if (Test-Path $zip) { Remove-Item $zip -Force -Confirm:$false }
Compress-Archive -Path $top -DestinationPath $zip
Remove-Item -Recurse -Force $stage -Confirm:$false
Get-ChildItem $dist | Select-Object Name, Length, LastWriteTime | Format-Table -AutoSize
