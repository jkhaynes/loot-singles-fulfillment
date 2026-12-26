# Implementation Plan: TCGplayer Calls Through the Gateway

**Branch**: `022-tcgplayer-gateway` | **Date**: 2026-11-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/022-tcgplayer-gateway/spec.md`

## Summary

The TCGplayer `HttpClient` that `AddTcgplayer` builds keeps its shape, its typed `TcgplayerApiClient` and its relative paths. Only what sits under it changes:

- **Address**: the client's base address becomes `Tcgplayer:GatewayUrl` + `ApiVersion`, replacing `BaseUrl` (research R7).
- **Pipeline**: the auth handler and token cache go (the gateway owns credentials), and so does the rate limiter (the gateway owns the account-wide limit). A new `TcgplayerGatewayHandler` adds `X-Gateway-Key` and `X-Gateway-Priority: interactive` to requests for the gateway's host only, and counts each one in a singleton `TcgplayerCallCounter` (research R2, R3, R6, R8).
- **Timeout**: each attempt is bounded at 125 s instead of 30 s, so the app never gives up before the gateway's own queue and retry limits do (research R5).
- **Failures**: `TcgplayerApiClient` reads the gateway's problem `code` and maps it to the existing `TcgplayerFeedFailure` categories. The typed `GatewayRefusal` travels on `TcgplayerFeedException` into the completion log entry (research R4, spec FR-014).
- **Synthetic**: the synthetic handler becomes a stand-in gateway. It has no token route, records the gateway headers and refuses a wrong key, so Development, the integration tests and E2E prove the headers on every run (research R9).
- **Config and docs**: the three TCGplayer secrets leave the app's options and deployment docs; one new secret, the gateway key, joins them (contracts/configuration.md, quickstart.md B).

Employee-facing behaviour, messages, data and the frontend are unchanged.

## Technical Context

**Language/Version**: C# on .NET 10 (backend). No frontend change.

**Primary Dependencies**: existing ASP.NET Core and `IHttpClientFactory`. No new packages.

**Storage**: Azure SQL / SQL Server. No migration.

**Testing**: xUnit unit tests (handler, client mapping, options, registration); integration tests through `WebApplicationFactory` with the synthetic handler (import, logging); Playwright through the E2E host.

**Target Platform**: Linux container on Azure Container Apps (stage; production later). The gateway runs on Railway, outside this repo.

**Project Type**: web application (backend + frontend).

**Performance Goals**: unchanged (020 SC-001: up to 50 orders with results within 30 s when the account is quiet). Removing the local 120/min limiter can only make large imports faster.

**Constraints**: no live gateway or TCGplayer call from an AI tool or test; the gateway key is a secret; no direct TCGplayer path (spec FR-001).

**Scale/Scope**: one store, two employees; about 10 production files and 12 test files touched.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Check | Status |
|---|---|---|
| I, II Authority / no invented requirements | Every change traces to spec FR-001–FR-015, clarified 2026-11-05. Messages and UI left as they are. | Pass |
| III Small, reviewable changes | One integration's transport; no unrelated refactoring. | Pass |
| IV TDD | Each behaviour has a failing test first (tasks). Deleting the auth handler, token cache and limiter, with their tests, is removal of behaviour the spec retires; the replacement behaviour (headers, mapping, counting, timeout) is test-first. | Pass |
| V Safe failure | Unknown problem codes and unreadable bodies fall back to status mapping; nothing is treated as success. No partial order (unchanged import service). | Pass |
| VII Credential security | Key only in user secrets / Container App secret; sent only to the gateway's host; header values redacted in HttpClient logs; only enum reasons logged. Three TCGplayer secrets leave the app. | Pass |
| IX Replaceable integrations | Change stays inside `Infrastructure/Tcgplayer`; the Application layer gains only the `GatewayRefusal` enum and one optional log field. Branching on typed values, never message text. | Pass |
| XI Observability | The completion entry gains `GatewayRefusal` (spec FR-014). No new per-request logs. | Pass |
| XII, XIII Design and simplicity | Net removal of 4 classes; one small handler and one counter added. No new interface: the counter is concrete, the handler is a `DelegatingHandler` like its predecessors. | Pass |
| CLAUDE.md API agreement | 300/min and User-Agent are now met by the gateway (spec amendments, Product Owner decision 2026-11-05). CLAUDE.md's agreement section is updated to say so. | Pass, with doc update |

Post-design re-check: unchanged, all pass. No Complexity Tracking entries.

## Architecture and Changeability Review (for the owner)

- **Responsibility**: `TcgplayerGatewayHandler` is the one place that knows the gateway's headers and host; `TcgplayerApiClient` is the one place that knows the gateway's refusal codes; the Application layer knows only `TcgplayerFeedFailure` and `GatewayRefusal`.
- **Dependency direction**: unchanged. Application defines the feed contract; Infrastructure implements it.
- **Expected variation**: a new gateway refusal code means one row in the client's map and one enum value; a gateway address change is one setting; rotating the key is a secret change with no code. If the gateway ever moved the call budget back to apps, the old limiter is in git history.
- **What goes away**: no direct TCGplayer path remains, and leftover `Tcgplayer__BaseUrl` or secrets can't recreate one (research R7).
- **Risk**: during rollout, stage needs its gateway key before the merge (quickstart B, steps 2–3); otherwise "Get new orders" reports "not set up" until it is added. PDF upload is unaffected.

## Project Structure

### Documentation (this feature)

```text
specs/022-tcgplayer-gateway/
├── spec.md
├── plan.md               # this file
├── research.md           # R1–R10
├── data-model.md
├── quickstart.md         # A: automated validation; B: owner's stage rollout
├── contracts/
│   ├── gateway-calls.md  # requests, headers, answer → failure mapping
│   └── configuration.md  # added and removed settings
├── checklists/requirements.md
└── tasks.md              # /speckit-tasks
```

### Source Code

```text
backend/src/LootSingles.Application/Import/
├── ITcgplayerOrderFeed.cs          # + GatewayRefusal enum; exception gains GatewayRefusal?
├── TcgplayerApiImportService.cs    # passes the refusal to the completion log
└── ImportAttemptLog.cs             # + GatewayRefusal field on failure entries

backend/src/LootSingles.Infrastructure/Tcgplayer/
├── TcgplayerOptions.cs             # GatewayUrl, GatewayKey; credentials, limit, BaseUrl removed
├── TcgplayerServiceCollectionExtensions.cs  # new pipeline: Gateway → AttemptTimeout
├── TcgplayerGatewayHandler.cs      # NEW: key + priority (gateway host only), counts calls
├── TcgplayerCallCounter.cs         # NEW: singleton count
├── TcgplayerAttemptTimeoutHandler.cs        # 30 s → 125 s
├── TcgplayerApiClient.cs           # problem-code mapping
├── TcgplayerOrderFeed.cs           # CallCount from the counter; not-configured check
├── TcgplayerAuthenticationHandler.cs, TcgplayerTokenCache.cs,
│   TcgplayerRateLimiter.cs, TcgplayerRateLimitHandler.cs     # DELETED
└── Synthetic/
    ├── SyntheticTcgplayerHandler.cs  # stand-in gateway: no /token, checks key, records headers
    └── Data/token.json               # DELETED

backend/src/LootSingles.Api/
├── Program.cs                      # Development: GatewayUrl/GatewayKey synthetic values
└── appsettings.json                # GatewayUrl default; BaseUrl, CallsPerMinute removed

backend/tests/
├── LootSingles.UnitTests/Tcgplayer/   # gateway handler, client mapping, options, registration;
│                                      # auth-handler and limiter tests deleted
├── LootSingles.IntegrationTests/      # import through the stand-in gateway, logging
└── LootSingles.E2EHost/Program.cs     # synthetic gateway values; outage header gains a refusal

frontend/e2e/tcgplayer-import.spec.ts  # gateway-credentials-refused case

docs touched: CLAUDE.md (API agreement section), specs/019 deployment contract + quickstart
(secrets table), specs/020 contracts/configuration.md and tcgplayer-setup.md (superseded notes),
README if it lists TCGplayer settings.
```

**Structure Decision**: the existing web-application layout. All production changes stay in the TCGplayer adapter, plus one enum and one log field in the Application import code.

## Complexity Tracking

None.
