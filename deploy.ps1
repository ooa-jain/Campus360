# Builds the portal and puts it on the Hostinger server. Run it again any time to update the site.
# It asks for the server password twice: once to upload, once to install.
param([string]$Server = '31.97.186.191', [string]$User = 'root', [string]$Domain = 'campus360.juooa.cloud', [switch]$PackageOnly)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$package = Join-Path $env:TEMP 'campus360.tgz'
function Assert-Ok($what) { if ($LASTEXITCODE -ne 0) { throw "$what did not work. See the messages above." } }

Push-Location (Join-Path $root 'frontend')
try { npm run build; Assert-Ok 'Building the website' } finally { Pop-Location }

try {
    # Windows' own tar; the one from Git reads C: as a computer name.
    & "$env:SystemRoot\System32\tar.exe" -czf $package -C $root --exclude __pycache__ backend/app backend/requirements.txt backend/.env frontend/dist
    Assert-Ok 'Packing the files'
    if ($PackageOnly) { Write-Host "Packed: $package"; return }

    Write-Host "`nUploading to $Server. Type the server password when asked (nothing shows while you type)." -ForegroundColor Yellow
    scp $package (Join-Path $root 'deploy\install.sh') "${User}@${Server}:/root/"
    Assert-Ok 'The upload'
    Write-Host "`nInstalling. Type the same password once more." -ForegroundColor Yellow
    ssh "${User}@${Server}" "chmod 600 /root/campus360.tgz; mv /root/install.sh /root/campus360-install.sh; bash /root/campus360-install.sh /root/campus360.tgz $Domain"
    Assert-Ok 'The installation'
    Write-Host "`nThe portal is at https://$Domain" -ForegroundColor Green
} finally {
    if (-not $PackageOnly -and (Test-Path $package)) { Remove-Item $package }   # it holds the database password
}
