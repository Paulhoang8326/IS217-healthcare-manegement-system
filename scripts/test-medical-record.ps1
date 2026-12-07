param([switch]$Live, [string]$BaseUrl = 'http://127.0.0.1:8000')

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$composeArgs = @('compose', '--env-file', 'backend/.env', '-f', 'docker-compose.yml', '-f', 'docker-compose.local.yml')
if (-not $Live) {
    & docker @composeArgs exec -T backend php artisan test app/Modules/MedicalRecord/Tests/MedicalRecordApiTest.php
    if ($LASTEXITCODE -ne 0) { throw 'MedicalRecord API integration tests failed.' }
    exit 0
}

$BaseUrl = $BaseUrl.TrimEnd('/')
if ($BaseUrl -notmatch '^http://(127\.0\.0\.1|localhost):8000$') { throw 'Live demo is restricted to the local Docker app on port 8000.' }
$fixtureJson = & docker @composeArgs exec -T backend php app/Modules/MedicalRecord/Scripts/prepare-api-demo.php
if ($LASTEXITCODE -ne 0) { throw 'Cannot prepare local demo.' }
$fixture = ($fixtureJson -join "`n") | ConvertFrom-Json
$headers = @{ Authorization = "Bearer $($fixture.token)"; Accept = 'application/json' }
function Invoke-Api([string]$Method, [string]$Path, [object]$Body, [int]$ExpectedStatus) {
    $requestArgs = @{ Uri = "$BaseUrl$Path"; Method = $Method; Headers = $headers; UseBasicParsing = $true }
    if ($null -ne $Body) { $requestArgs.ContentType = 'application/json'; $requestArgs.Body = $Body | ConvertTo-Json -Compress }
    $response = Invoke-WebRequest @requestArgs
    if ($response.StatusCode -ne $ExpectedStatus) { throw "$Method $Path returned $($response.StatusCode)" }
    Write-Host "PASS $Method $Path -> $ExpectedStatus"
    return ($response.Content | ConvertFrom-Json)
}
$spec = Invoke-RestMethod "$BaseUrl/v3/api-docs"
if ($spec.openapi -ne '3.0.3') { throw 'OpenAPI document is unavailable.' }
$record = Invoke-Api POST "/api/medical-records/from-appointment/$($fixture.appointmentId)" @{ initialDiagnosis = 'Local API smoke test'; clinicalNotes = 'Demo only' } 201
if ($record.status -ne 'DRAFT' -or $record.version -ne 0) { throw 'Unexpected creation response.' }
$id = $record.medicalRecordId
$detail = Invoke-Api GET "/api/medical-records/$id" $null 200
if ($detail.medicalRecordId -ne $id) { throw 'Detail ID mismatch.' }
$records = @(Invoke-Api GET "/api/medical-records?patientId=$($fixture.patientId)" $null 200)
if ($id -notin $records.medicalRecordId) { throw 'Created record is missing from the list.' }
$versionBeforeComplete = $record.version
$updatedAtBeforeComplete = $record.updatedAt
$record = Invoke-Api POST "/api/medical-records/$id/complete" $null 200
if ($record.status -ne 'COMPLETED') { throw 'Completion failed.' }
if ($record.version -ne $versionBeforeComplete -or $record.updatedAt -ne $updatedAtBeforeComplete) { throw 'Completion metadata differs from the Java response before commit.' }
# Java maps completion metadata before commit; reload the persisted version before updating.
$record = Invoke-Api GET "/api/medical-records/$id" $null 200
if ($record.version -ne ($versionBeforeComplete + 1) -or $null -eq $record.updatedAt) { throw 'Completion was not persisted correctly.' }
$record = Invoke-Api PUT "/api/medical-records/$id" @{ version = $record.version; clinicalConclusion = 'Smoke test completed'; conclusionType = 'COMPLETED' } 200
if ($record.clinicalConclusion -ne 'Smoke test completed') { throw 'Update failed.' }
$versionBeforeLock = $record.version
$updatedAtBeforeLock = $record.updatedAt
$record = Invoke-Api POST "/api/medical-records/$id/lock" $null 200
if ($record.status -ne 'LOCKED') { throw 'Lock failed.' }
if ($record.version -ne $versionBeforeLock -or $record.updatedAt -ne $updatedAtBeforeLock) { throw 'Lock metadata differs from the Java response before commit.' }
$record = Invoke-Api GET "/api/medical-records/$id" $null 200
if ($record.version -ne ($versionBeforeLock + 1) -or $record.status -ne 'LOCKED') { throw 'Lock was not persisted correctly.' }
Write-Host "PASS all 6 endpoints. Demo record $id remains in the local development database."
