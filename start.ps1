# Sets up (first run only), builds the website and serves everything at http://localhost:8000
#   start.ps1         your real site, with no sample data
#   start.ps1 -Demo   a separate practice copy with made-up people. It never touches your real data
param([switch]$Demo)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'
$py = Join-Path $backend '.venv\Scripts\python.exe'
$envFile = Join-Path $backend '.env'

function Assert-Ok($what) { if ($LASTEXITCODE -ne 0) { throw "$what failed. See the messages above." } }

if (-not (Test-Path $py)) {
    Write-Host 'Setting up Python...'
    python -m venv (Join-Path $backend '.venv'); Assert-Ok 'Creating the Python environment'
    & $py -m pip install -q -r (Join-Path $backend 'requirements.txt'); Assert-Ok 'Installing Python packages'
}

if (-not (Test-Path $envFile)) {
    $secret = & $py -c 'import secrets; print(secrets.token_hex(32))'
    $text = (Get-Content (Join-Path $backend '.env.example') -Raw).Replace('SECRET_KEY=', "SECRET_KEY=$secret")
    [IO.File]::WriteAllText($envFile, $text)
    Write-Host 'Created backend\.env.'
}
if ($Demo) {
    $env:DEMO_MODE = 'true'
    $env:MONGO_URL = 'mongodb://localhost:27017'   # practice data stays on this computer
    $env:MONGO_DB = 'eaa_aol'
    Write-Host 'Practice copy with made-up people. Your real data is not used.' -ForegroundColor Yellow
}

Push-Location $frontend
try {
    if (-not (Test-Path 'node_modules')) { Write-Host 'Installing website packages...'; npm ci; Assert-Ok 'npm ci' }
    npm run build; Assert-Ok 'Building the website'
} finally { Pop-Location }

Write-Host "`nOpen http://localhost:8000   (press Ctrl+C to stop)`n" -ForegroundColor Green
& $py -m uvicorn app.main:app --app-dir $backend --port 8000
