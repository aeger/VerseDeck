# Builds VerseDeckLink.exe (.NET 10, Windows desktop runtime) next to this script.
# Needs the .NET 10 SDK. The exe needs the .NET 10 Desktop Runtime (x64) on the PC that runs it.
# Usage:  powershell -ExecutionPolicy Bypass -File build.ps1 [-Out <folder>]
param([string]$Out)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) { throw 'dotnet was not found. Install the .NET 10 SDK.' }
$pub = Join-Path $here 'bin\publish'
if (Test-Path $pub) { Remove-Item -Recurse -Force $pub -Confirm:$false }
& dotnet publish (Join-Path $here 'VerseDeckLink.csproj') -c Release -o $pub -nologo -v q
if ($LASTEXITCODE -ne 0) { throw "Build failed with exit code $LASTEXITCODE" }
$dest = if ($Out) { $Out } else { $here }
Copy-Item (Join-Path $pub 'VerseDeckLink.exe') (Join-Path $dest 'VerseDeckLink.exe') -Force
Write-Host "Built $(Join-Path $dest 'VerseDeckLink.exe')"
