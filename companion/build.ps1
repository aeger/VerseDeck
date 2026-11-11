# Builds VerseDeckLink.exe with the C# compiler that ships with Windows. No SDK needed.
# Usage:  powershell -ExecutionPolicy Bypass -File build.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path $csc)) { throw 'csc.exe was not found. .NET Framework 4.x is required (it is part of Windows 10 and 11).' }

$src = Join-Path $here 'src'
$out = Join-Path $here 'VerseDeckLink.exe'
$cscArgs = @(
    '/nologo', '/target:winexe', '/optimize+', '/platform:anycpu', "/out:$out",
    '/r:System.dll', '/r:System.Core.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll',
    '/r:System.Xml.dll', '/r:System.Web.Extensions.dll',
    "/resource:$(Join-Path $src 'res\deck.default.json'),deck.default.json",
    "/resource:$(Join-Path $src 'res\sc-defaults.json'),sc-defaults.json",
    "/resource:$(Join-Path $src 'res\markers.json'),markers.json",
    (Join-Path $src 'VerseDeckLink.cs')
)
& $csc @cscArgs
if ($LASTEXITCODE -ne 0) { throw "Build failed with exit code $LASTEXITCODE" }
Write-Host "Built $out"