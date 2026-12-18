param([switch]$StartWeb, [switch]$Install)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$py = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (!(Test-Path $py)) {
    if (!(Get-Command py -ErrorAction SilentlyContinue)) {
        throw 'Install Python 3.12 from python.org (with the Windows py launcher), then rerun.'
    }
    py -3.12 -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw 'Python 3.12 virtual environment creation failed.' }
    $Install = $true
}
if ($Install) {
    & $py -m pip install --upgrade pip
    if ($LASTEXITCODE -ne 0) { throw 'pip upgrade failed' }
    & $py -m pip install -r requirements.txt 'sacrebleu>=2.4,<3'
    if ($LASTEXITCODE -ne 0) { throw 'Translation dependencies failed to install' }
    & $py -m pip install --index-url https://download.pytorch.org/whl/cpu 'torch>=2.6,<3'
    if ($LASTEXITCODE -ne 0) { throw 'CPU PyTorch failed to install' }
}
& $py prepare_models.py
if ($LASTEXITCODE -ne 0) { throw 'Failed to prepare translation models.' }
$tokenFile = Join-Path $PSScriptRoot '.local-token'
if (!(Test-Path $tokenFile)) {
    $randomBytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($randomBytes) } finally { $rng.Dispose() }
    [Convert]::ToBase64String($randomBytes) | Set-Content -Path $tokenFile -Encoding ascii
}
$env:WORDTAP_TRANSLATION_TOKEN = (Get-Content $tokenFile -Raw).Trim()
$env:WORDTAP_TRANSLATION_URL = 'http://127.0.0.1:8000'
$env:WORDTAP_TRANSLATION_MODE = 'prefer-phrases'
$env:WORDTAP_MODELS_DIR = Join-Path $PSScriptRoot 'models'
$env:HF_HUB_OFFLINE = '1'
$env:TRANSFORMERS_OFFLINE = '1'
if ($StartWeb) {
    $webDir = Join-Path (Split-Path $PSScriptRoot -Parent) 'web'
    if (!(Test-Path (Join-Path $webDir 'node_modules'))) {
        throw "Run npm ci in $webDir first (and configure web/.env.local), then rerun with -StartWeb."
    }
    Start-Process -FilePath 'cmd.exe' -ArgumentList '/k', 'npm run dev' -WorkingDirectory $webDir
    Write-Host 'Local web app starting. Select English or Arabic explicitly for phrase translation.'
}
Write-Host 'WordTap local translator starting at http://127.0.0.1:8000 (press Ctrl+C to stop).'
& $py -m uvicorn app:app --host 127.0.0.1 --port 8000 --no-access-log
