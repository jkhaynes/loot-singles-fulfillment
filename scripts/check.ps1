<#
.SYNOPSIS
  One definition of green for local work: format check, lint, tests, build, in that order.
.DESCRIPTION
  CLAUDE.md and the review panel run this (or scripts/check.sh). CI
  (.github/workflows/pr-quality-gate.yml) runs the same commands as parallel jobs, plus a scan for
  tracked credentials.
  Needs Docker running (the integration tests start SQL Server containers), and once per
  worktree: `dotnet tool restore` and `npm ci --prefix frontend`.
  Keep scripts/check.sh and pr-quality-gate.yml in sync.
.EXAMPLE
  ./scripts/check.ps1
#>
Set-Location (Split-Path -Parent $PSScriptRoot)

function Invoke-Step([string]$Name, [scriptblock]$Command) {
    Write-Host "check: ${Name}:$Command"
    $global:LASTEXITCODE = 0
    $ok = $true
    try { & $Command; $ok = $? } catch { Write-Host $_; $ok = $false }
    if ((-not $ok) -or ($LASTEXITCODE -ne 0)) {
        Write-Host "check: FAILED at $Name. Fix it and run ./scripts/check.ps1 again." -ForegroundColor Red
        exit 1
    }
}

Invoke-Step "backend format" { dotnet csharpier check backend }
Invoke-Step "frontend format" { npm --prefix frontend run format:check }
Invoke-Step "frontend lint" { npm --prefix frontend run lint }
Invoke-Step "backend unit tests" { dotnet test backend/tests/LootSingles.UnitTests/LootSingles.UnitTests.csproj }
Invoke-Step "backend integration tests" { dotnet test backend/tests/LootSingles.IntegrationTests/LootSingles.IntegrationTests.csproj }
Invoke-Step "frontend tests" { npm --prefix frontend run test }
Invoke-Step "backend build" { dotnet build backend/LootSingles.sln }
Invoke-Step "frontend build" { npm --prefix frontend run build }
Write-Host "check: all steps passed."
