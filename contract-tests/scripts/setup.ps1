param([string]$Project='healthcare-contract18', [switch]$RequireFresh)
$ErrorActionPreference='Stop'
if ($Project -notmatch '^healthcare-contract18(?:-clean-[a-z0-9]+)?$') { throw 'Only dedicated contract18 projects allowed' }
Push-Location (Split-Path $PSScriptRoot -Parent)
function Run-Checked([scriptblock]$Step) { & $Step; if ($LASTEXITCODE -ne 0) { throw 'Setup command failed; inspect runtime logs' } }
try {
    Run-Checked { node scripts/fixtures.mjs prepare }
    if ($RequireFresh) {
        Run-Checked { node scripts/setup-provenance.mjs begin $Project --require-fresh }
    } else {
        Run-Checked { node scripts/setup-provenance.mjs begin $Project }
    }
    Run-Checked { docker compose -p $Project --env-file .runtime/compose.env -f compose.yml --profile java up -d mysql oracle }
    Run-Checked { node scripts/wait-oracle.mjs }
    Run-Checked { docker compose -p $Project --env-file .runtime/compose.env -f compose.yml build php }
    Run-Checked { docker compose -p $Project --env-file .runtime/compose.env -f compose.yml run --rm --no-deps php composer install --no-interaction --prefer-dist --no-progress --no-scripts }
    Run-Checked { docker compose -p $Project --env-file .runtime/compose.env -f compose.yml run --rm --no-deps php php artisan migrate --force --no-interaction }
    Run-Checked { powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-java.ps1 }
    Run-Checked { docker compose -p $Project --env-file .runtime/compose.env -f compose.yml up -d php }
    Run-Checked { node scripts/readiness.mjs local }
    Run-Checked { node scripts/setup-provenance.mjs complete $Project }
} finally { Pop-Location }
