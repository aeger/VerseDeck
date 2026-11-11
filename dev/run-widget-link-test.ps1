# Runs the real widget (in headless Edge with a mocked iCUE) against the real companion (dry run).
# Checks that the log replay, live lines, deck and key acknowledgements flow end to end.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$tmp = Join-Path $root 'dev\.companion-test-widget'
if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp -Confirm:$false }
$game = Join-Path $tmp 'StarCitizen\LIVE'
$data = Join-Path $tmp 'data'
New-Item -ItemType Directory -Force $game, $data | Out-Null
Copy-Item (Join-Path $root 'dev\fixtures\demo_game.log') (Join-Path $game 'Game.log')
$cfg = @{ port = 47823; gameFolder = $game; requireGameFocus = $true; refocusGame = $true; tapMs = 60 } | ConvertTo-Json
[System.IO.File]::WriteAllText((Join-Path $data 'config.json'), $cfg)
$p = Start-Process -FilePath (Join-Path $root 'companion\VerseDeckLink.exe') -ArgumentList @('--no-tray', '--dry-run', '--test-mode', '--data', "`"$data`"") -PassThru -WindowStyle Hidden
try {
    Start-Sleep -Milliseconds 1500
    if ($p.HasExited) { throw "Verse Deck Link exited early with code $($p.ExitCode)" }
    $env:CDP_INIT = Join-Path $root 'dev\mock-icue.js'
    & node (Join-Path $root 'dev\cdp.js') (Join-Path $root 'dev\shots\mock-link.png') 2536 696 'src=auto' 3500 (Join-Path $root 'dev\actions-link.json')
    Write-Host "--- layout.json: $(Get-Content (Join-Path $data 'layout.json') -Raw)"
    # A second widget with nothing stored locally must get the layout from the companion.
    & node (Join-Path $root 'dev\cdp.js') (Join-Path $root 'dev\shots\mock-link2.png') 2536 696 'src=auto' 3500 (Join-Path $root 'dev\actions-link2.json')
} finally {
    if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -Confirm:$false }
}
Write-Host '--- companion log'
Get-Content (Join-Path $data 'link.log') | Select-Object -Last 14