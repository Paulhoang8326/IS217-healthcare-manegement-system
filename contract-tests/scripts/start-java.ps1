param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    node scripts/verify-baseline.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Baseline archive verification failed' }
    node scripts/fixtures.mjs prepare
    if (-not $SkipBuild) {
        node scripts/build-java.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Pinned clean build failed' }
    }
    node scripts/verify-jar.mjs
    if ($LASTEXITCODE -ne 0) { throw 'JAR does not match pinned clean build' }
    $existing = Get-NetTCPConnection -LocalPort 18019 -State Listen -ErrorAction SilentlyContinue
    if ($existing) { throw 'Port 18019 is already in use; refusing to start another server' }
    $taskJava = Start-Process -FilePath 'java' -ArgumentList @('-Duser.timezone=UTC','-jar','.runtime/java/target/healthcare-backend-0.0.1-SNAPSHOT.jar','--spring.config.location=file:.runtime/java.properties') -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -RedirectStandardOutput '.runtime/java.stdout.log' -RedirectStandardError '.runtime/java.stderr.log' -PassThru
    Set-Content -LiteralPath '.runtime/java.pid' -Value $taskJava.Id
    $taskProvenance = Get-Content '.runtime/build-provenance.json' -Raw | ConvertFrom-Json
    @{ pid = $taskJava.Id; jarSha256 = $taskProvenance.jarSha256; startedAt = [DateTime]::UtcNow.ToString('o') } | ConvertTo-Json | Set-Content '.runtime/java-process.json'
    node scripts/readiness.mjs java
    if ($LASTEXITCODE -ne 0) { Stop-Process -Id $taskJava.Id -ErrorAction SilentlyContinue; throw 'Java server failed readiness' }
    Write-Output ('Java test process started: ' + $taskJava.Id)
} finally { Pop-Location }
