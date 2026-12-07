param([switch]$Build, [switch]$PrepareDemo)

$ErrorActionPreference = 'Stop'
$repoPath = Split-Path $PSScriptRoot -Parent
Set-Location $repoPath
if (-not (Test-Path backend/.env)) { throw 'Create backend/.env with local MySQL and JWT settings first.' }
docker info --format '{{.ServerVersion}}' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop first.' }
$composeArgs = @('compose', '--env-file', 'backend/.env', '-f', 'docker-compose.yml', '-f', 'docker-compose.local.yml')
$upArgs = @('up', '-d')
if ($Build) { $upArgs += '--build' }
& docker @composeArgs @upArgs
if ($LASTEXITCODE -ne 0) { throw 'Docker Compose startup failed.' }

$ready = $false
for ($attempt = 0; $attempt -lt 300; $attempt++) {
    try {
        $response = Invoke-WebRequest 'http://127.0.0.1:8000/up' -UseBasicParsing -TimeoutSec 3
        if ($response.StatusCode -eq 200) { $ready = $true; break }
    } catch { }
    if ($attempt % 15 -eq 0) { Write-Host 'Waiting for Composer and Laravel (first install may take several minutes)...' }
    Start-Sleep -Seconds 2
}
if (-not $ready) { throw 'App did not become ready. Run: docker compose --env-file backend/.env -f docker-compose.yml -f docker-compose.local.yml logs backend' }
& docker @composeArgs exec -T backend php artisan config:clear
if ($LASTEXITCODE -ne 0) { throw 'Cannot clear configuration.' }
& docker @composeArgs exec -T backend php artisan migrate --force --no-interaction
if ($LASTEXITCODE -ne 0) { throw 'Migration failed.' }
Write-Host 'Swagger: http://127.0.0.1:8000/swagger-ui/index.html'
if ($PrepareDemo) {
    & docker @composeArgs exec -T backend php app/Modules/MedicalRecord/Scripts/prepare-api-demo.php
    if ($LASTEXITCODE -ne 0) { throw 'Cannot prepare local demo.' }
    Write-Host 'Paste token into Swagger Authorize (without the Bearer prefix); use appointmentId to create a record.'
}
