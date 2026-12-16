# Builds the portal and puts it on the Hostinger server. Run it again any time to update the site.
# It asks for the server password once.
param([string]$Server = '31.97.186.191', [string]$User = 'root', [string]$Domain = 'campus360.juooa.cloud', [switch]$PackageOnly)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$package = Join-Path $env:TEMP "campus360-$PID.tgz"
# Windows' own programs; the ones that come with Git read C: as a computer name.
$system = "$env:SystemRoot\System32"
$ssh = "$system\OpenSSH\ssh.exe"
function Assert-Ok($what) { if ($LASTEXITCODE -ne 0) { throw "$what did not work. See the messages above." } }

Push-Location (Join-Path $root 'frontend')
try { npm run build; Assert-Ok 'Building the website' } finally { Pop-Location }

try {
    & "$system\tar.exe" -czf $package -C $root --exclude __pycache__ backend/app backend/requirements.txt backend/.env frontend/dist deploy/install.sh
    Assert-Ok 'Packing the files'
    if ($PackageOnly) { Write-Host "Packed: $package"; return }

    # One connection uploads the package and installs it, so the password is asked only once.
    $remote = "/root/campus360-$PID.tgz"
    $install = "umask 077; cat > $remote && tar -xzOf $remote deploy/install.sh > /root/campus360-install.sh && bash /root/campus360-install.sh $remote $Domain"
    Write-Host "`nType the server password within 2 minutes, then press Enter. Nothing shows while you type." -ForegroundColor Yellow
    Write-Host "The upload is about 60 MB and can take a few minutes.`n"
    do {
        $run = Start-Process $ssh "-o ServerAliveInterval=15 ${User}@${Server} `"$install`"" -NoNewWindow -Wait -PassThru -RedirectStandardInput $package
        # 255: ssh itself gave up, so nothing was installed
        if ($run.ExitCode -eq 255) { Write-Host "`nWrong password, or it waited too long. Asking again (close the window to stop).`n" -ForegroundColor Yellow; Start-Sleep 3 }
    } while ($run.ExitCode -eq 255)
    if ($run.ExitCode -ne 0) { throw 'The upload or the installation did not work. See the messages above.' }
    Write-Host "`nThe portal is at https://$Domain" -ForegroundColor Green
} finally {
    if (-not $PackageOnly -and (Test-Path $package)) { Remove-Item $package }   # it holds the database password
}
