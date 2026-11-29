param(
    [Parameter(Mandatory)][string]$SignTool,
    [Parameter(Mandatory)][string]$MakeNsis,
    [Parameter(Mandatory)][ValidatePattern('^[0-9A-Fa-f]{40}$')][string]$CertificateThumbprint
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -Raw (Join-Path $root 'package.json') | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Expected a three-part release version' }
$exe = Join-Path $root 'dist\NanumLoL-win32-x64\NanumLoL.exe'
$setup = Join-Path $root "dist\Nanum-LoL-$version-win-x64-setup.exe"

function Sign-ReleaseFile([string]$Path, [string]$Description) {
    & $SignTool sign /sha1 $CertificateThumbprint /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 /d $Description $Path
    if ($LASTEXITCODE -ne 0) { throw "Signing failed: $Path" }
    & $SignTool verify /pa /tw $Path
    if ($LASTEXITCODE -ne 0) { throw "Signature or timestamp check failed: $Path" }
}

if (-not (Test-Path -LiteralPath $exe)) { throw 'Run npm run package:win first' }
Sign-ReleaseFile $exe 'Nanum LoL'
& $MakeNsis "/DRELEASE_VERSION=$version" (Join-Path $PSScriptRoot 'installer.nsi')
if ($LASTEXITCODE -ne 0) { throw 'Installer compilation failed' }
Sign-ReleaseFile $setup 'Nanum LoL Windows Installer'
$hash = (Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -LiteralPath "$setup.sha256" -Encoding ascii "$hash  $([IO.Path]::GetFileName($setup))"
Write-Output $setup
