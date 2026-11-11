# Retakes the README pictures in docs\images from the widget's demo mode (headless Edge, no game needed).
# Usage:  powershell -ExecutionPolicy Bypass -File dev\make-screenshots.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$cdp = Join-Path $root 'dev\cdp.js'
$img = Join-Path $root 'docs\images'
New-Item -ItemType Directory -Force $img | Out-Null

# Extra Large slot: the default tab, the block list, picked blocks and the other tabs.
& node $cdp (Join-Path $root 'dev\shots\readme-last.png') 2536 696 'demo=fast' 3500 (Join-Path $root 'dev\actions-readme.json')
# Smaller slots and the vertical mount.
& node $cdp (Join-Path $img 'large.png') 1688 696 'demo=fast' 3500
& node $cdp (Join-Path $img 'medium.png') 840 696 'demo=fast' 3500
& node $cdp (Join-Path $img 'small.png') 840 344 'demo=fast' 3500
& node $cdp (Join-Path $img 'vertical.png') 696 840 'demo=fast' 3500
Get-ChildItem $img | Select-Object Name, Length | Format-Table -AutoSize
