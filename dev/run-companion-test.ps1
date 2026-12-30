# Starts Verse Deck Link in dry-run mode against a throwaway game folder and runs the protocol test.
# Dry run means no keystrokes are ever sent to this PC.
param([string]$Mode = 'testmode')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$tmp = Join-Path $root "dev\.companion-test-$Mode"
if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp -Confirm:$false }
$game = Join-Path $tmp 'StarCitizen\LIVE'
$data = Join-Path $tmp 'data'
$profile = Join-Path $game 'user\client\0\Profiles\default'
New-Item -ItemType Directory -Force $game, $data, $profile | Out-Null
Copy-Item (Join-Path $root 'dev\fixtures\demo_game.log') (Join-Path $game 'Game.log')
@'
<ActionMaps>
 <ActionProfiles version="1" optionsVersion="2" rebindVersion="2" profileName="default">
  <actionmap name="spaceship_movement">
   <action name="v_toggle_landing_system">
    <rebind input="js1_button12"/>
    <rebind input="kb1_lalt+g"/>
   </action>
  </actionmap>
  <actionmap name="vehicle_general">
   <action name="v_horn">
    <rebind input="kb1_rctrl+np_3"/>
   </action>
   <action name="v_toggle_all_doors">
    <rebind input="kb1_ralt+pgup"/>
   </action>
  </actionmap>
  <actionmap name="lights_controller">
   <action name="v_lights">
    <rebind input="kb1_ "/>
   </action>
  </actionmap>
 </ActionProfiles>
</ActionMaps>
'@ | ForEach-Object { [System.IO.File]::WriteAllText((Join-Path $profile 'actionmaps.xml'), $_) }
$port = if ($Mode -eq 'testmode') { 47991 } else { 47992 }
$cfg = @{ port = $port; gameFolder = $game; requireGameFocus = $true; refocusGame = $true; tapMs = 60 } | ConvertTo-Json
[System.IO.File]::WriteAllText((Join-Path $data 'config.json'), $cfg)
# a deck.json from release 1.0 must be migrated
Copy-Item (Join-Path $root 'dev\fixtures\deck.v1.json') (Join-Path $data 'deck.json')

$env:VERSEDECK_TEST_TELEMETRY = 'http://127.0.0.1:47990' # nothing listens there: a running game must not answer the test
$exeArgs = @('--no-tray', '--dry-run', '--data', "`"$data`"")
if ($Mode -eq 'testmode') { $exeArgs += '--test-mode' }
$p = Start-Process -FilePath (Join-Path $root 'companion\VerseDeckLink.exe') -ArgumentList $exeArgs -PassThru -WindowStyle Hidden
try {
    Start-Sleep -Milliseconds 1500
    if ($p.HasExited) { throw "Verse Deck Link exited early with code $($p.ExitCode). Log: $(Get-Content (Join-Path $data 'link.log') -Raw)" }
    & node (Join-Path $root 'dev\test-companion.js') $port $game $data $Mode
    $code = $LASTEXITCODE
} finally {
    if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -Confirm:$false }
}
if ($code -ne 0) { Write-Host '--- link.log'; Get-Content (Join-Path $data 'link.log') | Select-Object -Last 40 }
exit $code