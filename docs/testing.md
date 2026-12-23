# Testing Strategy

The constitution (Principle IV) says tests come first. This file says what kind of tests, where they go, and how to run them.

## Run

```bash
# Everything CI checks:  ./scripts/check.sh   (or ./scripts/check.ps1)
# Backend unit:          dotnet test backend/tests/LootSingles.UnitTests/LootSingles.UnitTests.csproj
# Backend integration:   dotnet test backend/tests/LootSingles.IntegrationTests/LootSingles.IntegrationTests.csproj
# Frontend:              npm --prefix frontend run test
# End-to-end:            npm --prefix frontend run test:e2e
```

Integration and end-to-end tests start their own SQL Server containers, so Docker must be running. They never use the development database.

`scripts/check` and CI (`pr-quality-gate.yml`) run the same commands, with two differences: CI also scans tracked files for credentials, and neither runs the Playwright suite. Run Playwright yourself for any change to a critical picking flow.

## Levels

| Level | What it covers | Location | Framework |
|-------|----------------|----------|-----------|
| Unit | Pure logic, no I/O | `backend/tests/LootSingles.UnitTests` | xUnit |
| Integration | Real SQL Server and HTTP pipeline, external services faked | `backend/tests/LootSingles.IntegrationTests` | xUnit, Testcontainers, `WebApplicationFactory` |
| Frontend | Components and client logic | `frontend/src`, `frontend/tests` | Vitest, React Testing Library |
| End-to-end | Critical user journeys, on desktop and phone sizes | `frontend/e2e` | Playwright |

## Rules

- Each acceptance criterion in a feature's tickets maps to at least one test.
- Tests go at the seams agreed in the feature's spec.md.
- Tests describe behavior, not implementation (name them after the scenario).
- No mocking what you own at the integration level; fake only external services.
- External APIs are never called from tests. TCGplayer fixtures are synthetic, built from its published schema (CLAUDE.md, TCGplayer API Agreement).
- A bug fix starts with a failing test that reproduces the bug.
- Import, card image, claiming, quantity and picker UI changes have extra gates: `docs/development/ai-assisted-development-workflow.md`.

## Run the app for review

How the review panel looks at a branch without touching real data. The back end is `LootSingles.E2EHost`: seeded orders and employees, a disposable SQL Server container and a fake TCGplayer.

**Back end**, started once per round by `/review-panel`, from the worktree root. Its port is fixed at 5199, so only one can run on the machine at a time:

```bash
dotnet run --project backend/tests/LootSingles.E2EHost --artifacts-path backend/artifacts/e2e
```

**Front end**, one per reviewer, with its own output folder and port:

```bash
cd frontend
npx vite build --outDir ../.review-panel/<lens> --emptyOutDir
VITE_API_TARGET=http://127.0.0.1:5199 npx vite preview --outDir ../.review-panel/<lens> --port <port> --strictPort
```

Open it at `http://localhost:<port>`. The seeded sign-ins are in `backend/tests/LootSingles.E2EHost/Program.cs`; use the manager and a picker. The database is shared by the round's reviewers, so an order one of them claims is claimed for the others too.

## Test Data

- Integration tests get a fresh database per lease from a shared container (`SqlServerDatabaseLease`).
- The end-to-end host seeds its data at startup, with separate employees and orders for specs that would otherwise collide.
- Packing slips are generated, sanitized fixtures (`backend/tests/LootSingles.Fixtures`, `backend/tools/LootSingles.FixtureGenerator`). Never commit a real one.
