#!/usr/bin/env bash
# One definition of green for local work: format check, lint, tests, build, in that order.
# CLAUDE.md and the review panel run this. CI (.github/workflows/pr-quality-gate.yml) runs the same
# commands as parallel jobs, plus a scan for tracked credentials.
# Needs Docker running (the integration tests start SQL Server containers), and once per
# worktree: `dotnet tool restore` and `npm ci --prefix frontend`.
# Keep scripts/check.ps1 and pr-quality-gate.yml in sync.
set -uo pipefail

cd "$(dirname "$0")/.."

run_step() {
  local name="$1"
  shift
  echo "check: $name: $*"
  if ! "$@"; then
    echo "check: FAILED at $name. Fix it and run ./scripts/check.sh again." >&2
    exit 1
  fi
}

run_step "backend format" dotnet csharpier check backend
run_step "frontend format" npm --prefix frontend run format:check
run_step "frontend lint" npm --prefix frontend run lint
run_step "backend unit tests" dotnet test backend/tests/LootSingles.UnitTests/LootSingles.UnitTests.csproj
run_step "backend integration tests" dotnet test backend/tests/LootSingles.IntegrationTests/LootSingles.IntegrationTests.csproj
run_step "frontend tests" npm --prefix frontend run test
run_step "backend build" dotnet build backend/LootSingles.sln
run_step "frontend build" npm --prefix frontend run build
echo "check: all steps passed."
