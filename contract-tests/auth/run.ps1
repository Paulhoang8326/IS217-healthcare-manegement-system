param(
    [ValidateSet('java', 'php', 'both', 'bcrypt')][string]$Target = 'both',
    [string]$OutputDirectory = (Join-Path $env:USERPROFILE 'Codex-Logs\issue-29-contract')
)

$ErrorActionPreference = 'Stop'
$workspaceRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$outputRoot = [System.IO.Path]::GetFullPath($OutputDirectory)
if ($outputRoot.Equals($workspaceRoot, [StringComparison]::OrdinalIgnoreCase) -or $outputRoot.StartsWith($workspaceRoot + [System.IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Keep contract fixtures, credentials and reports outside the project.'
}
$env:AUTH_CONTRACT_ROOT = $outputRoot
$env:NODE_PATH = Join-Path $outputRoot 'runner-deps\node_modules'
$env:AUTH_CONTRACT_JAVA = (Get-Command java).Source
if ($Target -ne 'php') {
    if (-not $env:AUTH_CONTRACT_ORACLE_PASSWORD) { throw 'Set AUTH_CONTRACT_ORACLE_PASSWORD for the dedicated local test schema.' }
    $env:AUTH_CONTRACT_ORACLE_URL = 'jdbc:oracle:thin:@//127.0.0.1:15219/XEPDB1'
    $env:AUTH_CONTRACT_ORACLE_USER = 'auth_contract'
}
$targets = if ($Target -eq 'both') { @('java', 'php') } elseif ($Target -eq 'bcrypt') { @() } else { @($Target) }
foreach ($currentTarget in $targets) {
    & node (Join-Path $PSScriptRoot 'run.cjs') $currentTarget
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
if ($Target -eq 'both' -or $Target -eq 'bcrypt') {
    & node (Join-Path $PSScriptRoot 'bcrypt-roundtrip.cjs')
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
