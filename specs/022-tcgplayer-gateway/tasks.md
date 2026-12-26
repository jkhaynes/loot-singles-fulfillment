# Tasks: TCGplayer Calls Through the Gateway

**Input**: Design documents from `specs/022-tcgplayer-gateway/` ([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md))

**Tests**: Required. Constitution IV (strict TDD): every behaviour task is preceded by a test task that must fail first for the expected reason. TDD exceptions, stated explicitly: deleting the retired auth handler, token cache, rate limiter and their tests (T007), and documentation (T024).

**Agreement rule for every task**: no live gateway or TCGplayer call, and no real response, key or token. Test values are obviously fake (`synthetic-gateway-key`, `https://tcgplayer-synthetic.invalid/`).

**Organization**: by user story from spec.md. US1 carries the transport switch that every other story builds on.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US4 from spec.md

---

## Phase 1: Setup

- [x] T001 Run the backend suite (`dotnet test backend/LootSingles.sln`) and the frontend unit tests (`npm test` in `frontend/`) on the branch before any change, and record the pass counts in this task's line, so later tasks can show nothing else regressed. Baseline 2026-11-05: backend unit 515, integration 390 (all passing); frontend 383 tests in 24 files (all passing).

---

## Phase 2: Foundational (blocking)

**Purpose**: the new settings, so the pipeline in US1 has something to read. After this phase the old settings still exist; US1 removes them.

- [x] T002 Write failing tests in `backend/tests/LootSingles.UnitTests/Tcgplayer/TcgplayerOptionsTests.cs` (contracts/configuration.md): `GatewayUrl` and `GatewayKey` bind from `Tcgplayer`; `IsConfigured` is true only when both are non-blank (missing either → false); a `GatewayUrl` that is relative, not a URL, or `http://` fails `FromConfiguration` with a message naming `Tcgplayer:GatewayUrl`; `PublicKey`/`PrivateKey`/`AccessToken` set with no `GatewayKey` → `IsConfigured` false and no exception.
- [x] T003 Make T002 pass in `backend/src/LootSingles.Infrastructure/Tcgplayer/TcgplayerOptions.cs`: add `GatewayUrl`, `GatewayKey`, the https validation and the new `IsConfigured`. Set `Tcgplayer:GatewayUrl` (the synthetic base URL) and `Tcgplayer:GatewayKey` (`synthetic-gateway-key`, as a new public const `SyntheticTcgplayerHandler.GatewayKey`) wherever the synthetic keys are set today, keeping the old keys for now: `backend/src/LootSingles.Api/Program.cs` (Development block), `backend/tests/LootSingles.E2EHost/Program.cs`, `backend/tests/LootSingles.IntegrationTests/ImportUi/ImportUiTestSupport.cs` (the gateway key follows the existing `configured` flag) and any other test that builds the options with keys. Add `"GatewayUrl": "https://tcgplayer-gateway-production.up.railway.app/"` to `backend/src/LootSingles.Api/appsettings.json`. Whole backend suite green.

**Checkpoint**: settings exist; nothing uses them yet.

---

## Phase 3: User Story 1 - Get new orders through the gateway (P1) 🎯 MVP

**Goal**: every TCGplayer request goes to the gateway with the app key and interactive priority; imports give identical results.

**Independent test**: an import through the synthetic stand-in gateway gives the same orders and results as before, and every recorded request has the key and `interactive`, no `Authorization`, and no `/token` request exists.

- [x] T004 [P] [US1] Write failing tests in a new `backend/tests/LootSingles.UnitTests/Tcgplayer/TcgplayerGatewayHandlerTests.cs` (contracts/gateway-calls.md, "Every request"; research R6, R8), driving `TcgplayerGatewayHandler` over a recording inner handler: a request to the gateway's scheme, host and port gets `X-Gateway-Key: <GatewayKey>` and `X-Gateway-Priority: interactive`; a request to any other host (different host, scheme or port) gets neither header; the handler never adds an `Authorization` header; each request sent to the gateway counts once in `TcgplayerCallCounter.Count`, and a request to another host is not counted.
- [x] T005 [US1] Make T004 pass: add `backend/src/LootSingles.Infrastructure/Tcgplayer/TcgplayerCallCounter.cs` (singleton, `Count`, `Increment`) and `backend/src/LootSingles.Infrastructure/Tcgplayer/TcgplayerGatewayHandler.cs` (a `DelegatingHandler` taking `TcgplayerOptions` and the counter). Not registered yet.
- [x] T006 [US1] Rewrite `backend/tests/LootSingles.UnitTests/Tcgplayer/TcgplayerServiceCollectionExtensionsTests.cs` as failing tests for the new pipeline, with a recording primary handler: an API request goes to `GatewayUrl` + `ApiVersion` + the relative path, carrying `X-Gateway-Key`, `X-Gateway-Priority: interactive` and the User-Agent, and no `Authorization`; no `/token` request is ever made; `ITcgplayerOrderFeed.CallCount` rises by one per request; a leftover `Tcgplayer:BaseUrl` of `https://api.tcgplayer.com/` does not change where requests go (spec FR-001); an attempt the gateway answers after 120 s (fake `TimeProvider`) succeeds and one with no answer after 125 s is `Unavailable` (spec FR-009, research R5); the client still has no overall `HttpClient.Timeout`; options and counter are singletons; with no gateway key it still registers and reports not configured. Remove the tests about the token, the limiter, `CallsPerMinute` and the 30 s token timeout.
- [x] T007 [US1] Make T006 pass and retire the old pipeline (TDD exception for the deletions, stated above): in `TcgplayerServiceCollectionExtensions.cs` base the client on `GatewayUrl` + `ApiVersion` and use `TcgplayerGatewayHandler` then `TcgplayerAttemptTimeoutHandler` (125 s) as the only handlers; register `TcgplayerCallCounter`; make `TcgplayerOrderFeed.CallCount` read the counter and its not-configured check use the new `IsConfigured`. Delete `TcgplayerAuthenticationHandler.cs`, `TcgplayerTokenCache.cs`, `TcgplayerRateLimiter.cs`, `TcgplayerRateLimitHandler.cs` and their tests (`TcgplayerAuthenticationHandlerTests.cs`, `TcgplayerRateLimiterTests.cs`, token-cache tests if any). Remove `PublicKey`, `PrivateKey`, `AccessToken`, `CallsPerMinute`, `MaxCallsPerMinute` and `BaseUrl` from `TcgplayerOptions.cs` and its tests (keep T002's "leftover keys ignored" tests passing), and the old keys from Program.cs, the E2E host, `ImportUiTestSupport.cs`, other tests and `appsettings.json` (`BaseUrl`, `CallsPerMinute`). In `SyntheticTcgplayerHandler.cs` remove the `/token` route and delete `Synthetic/Data/token.json` and its mention in `Synthetic/Data/README.md`. Update doc comments that describe the old pipeline (e.g. `TcgplayerApiClient`, `TcgplayerAttemptTimeoutHandler`, `ITcgplayerOrderFeed.CallCount`, `SyntheticTcgplayerServiceCollectionExtensions`). Whole backend suite green.
- [x] T008 [P] [US1] Write failing tests in `backend/tests/LootSingles.IntegrationTests/Tcgplayer/SyntheticTcgplayerHandlerTests.cs` for the stand-in gateway (research R9): each recorded request exposes its `X-Gateway-Key` and `X-Gateway-Priority`; a request whose key is missing or not `SyntheticTcgplayerHandler.GatewayKey` gets `401` with `Content-Type: application/problem+json` and `"code":"unknown_app_key"`, and no fixture data; a `/token` request is not served as a token.
- [x] T009 [US1] Make T008 pass in `backend/src/LootSingles.Infrastructure/Tcgplayer/Synthetic/SyntheticTcgplayerHandler.cs` (add the header fields to `RecordedRequest`, the key check before `Override` and the fixtures, and a small helper that builds a gateway problem answer for a given status and code, for T013 and T016 to reuse). Whole backend suite green.
- [x] T010 [US1] Write a test in `backend/tests/LootSingles.IntegrationTests/Import/SyntheticTcgplayerSourceTests.cs` (or `ImportUi/TcgplayerImportControllerTests.cs`, whichever already drives a full import) asserting that a full synthetic import through the API records only requests with the gateway key and `interactive`, none to a `/token` path, and gives exactly the same imported orders, lines, rejections and counts as the existing expectations (spec FR-002, FR-003, SC-002, SC-006). If it passes at once, record that it is a characterization test of T007/T009 and keep it.

**Checkpoint**: MVP. Imports run through the stand-in gateway; the suite is green.

---

## Phase 4: User Story 2 - Connection problem vs temporary outage (P1)

**Goal**: each gateway refusal and TCGplayer failure lands in the right employee-facing category, and the completion log names the gateway's reason.

**Independent test**: with the stand-in gateway answering each refusal, the Import page result and the completion log entry match contracts/gateway-calls.md.

- [x] T011 [P] [US2] Write failing tests in `backend/tests/LootSingles.UnitTests/Tcgplayer/TcgplayerApiClientTests.cs` for the table in contracts/gateway-calls.md, "Answers → feed failure": each of the 8 codes, sent as `application/problem+json` with its listed status, gives the listed `TcgplayerFeedFailure` and `GatewayRefusal` (notably `503 tcgplayer_auth_refused` → `AccessRefused`); an unknown code, a problem body without `code`, a body over 4 KB, an unreadable body, or the same JSON with `Content-Type: application/json` all fall back to the status mapping with `GatewayRefusal` null; TCGplayer's own 401/403/429/5xx keep today's mapping; the exception message contains no body text, key or code beyond the fixed failure wording; the 404-means-empty rule for SKUs and products still holds.
- [x] T012 [US2] Make T011 pass: add the `GatewayRefusal` enum and the optional `GatewayRefusal?` on `TcgplayerFeedException` in `backend/src/LootSingles.Application/Import/ITcgplayerOrderFeed.cs` (data-model.md); in `backend/src/LootSingles.Infrastructure/Tcgplayer/TcgplayerApiClient.cs` read the problem `code` before `ThrowForStatus`, with the wire-name → (`GatewayRefusal`, `TcgplayerFeedFailure`) map kept private to Infrastructure.
- [x] T013 [P] [US2] Write failing tests in `backend/tests/LootSingles.IntegrationTests/Import/ImportLoggingTests.cs` (spec FR-014, FR-010): an API attempt the stand-in gateway refuses with `queue_timeout` logs its completion entry with `AttemptFailureType=TcgplayerUnavailable` and `GatewayRefusal=QueueTimeout`, and with `tcgplayer_auth_refused` → `TcgplayerAccessRefused` and `GatewayRefusal=TcgplayerAuthRefused`; a TCGplayer 503 with no gateway code logs no `GatewayRefusal`; a successful API import and a PDF import log exactly as before; no captured log line (any category, HttpClient included) contains `synthetic-gateway-key`.
- [x] T014 [US2] Make T013 pass: `backend/src/LootSingles.Application/Import/TcgplayerApiImportService.cs` keeps the first failure's `GatewayRefusal` and passes it to `ImportAttemptLog.LogCompletion`; `backend/src/LootSingles.Application/Import/ImportAttemptLog.cs` takes an optional `GatewayRefusal?` and appends `GatewayRefusal={GatewayRefusal}` to the failure entries (the before-any-orders entry and the completed-with-failures entry) only when it is set. Not persisted, not shown to employees.
- [x] T015 [P] [US2] Write failing tests in `backend/tests/LootSingles.IntegrationTests/ImportUi/TcgplayerImportControllerTests.cs` (spec US2 scenarios 1–6, SC-003): through the controller with the stand-in gateway, `unknown_app_key` (wrong key configured), `path_not_allowed`, `priority_not_allowed` and `tcgplayer_auth_refused` end the attempt as `TcgplayerAccessRefused` with today's manager message; `queue_full`, `queue_timeout`, `shutting_down` and `tcgplayer_unreachable` end it as `TcgplayerUnavailable` with today's retry message; so does a gateway that can't be reached (the stand-in throws `HttpRequestException`); a refusal on the items call after earlier orders committed leaves those orders imported and no partial order. Make them pass with any wiring left over (expected: none beyond T012/T014).
- [x] T016 [US2] E2E: in `backend/tests/LootSingles.E2EHost/Program.cs` give the existing outage header a second value, `gateway-auth-refused`, answering a gateway `503 tcgplayer_auth_refused` problem (helper from T009). Then write the failing case first in `frontend/e2e/tcgplayer-import.spec.ts`, beside the outage case and in the same per-request header style: "Get new orders" shows the connection-problem alert ("TCGplayer refused the store's connection…"), and the page still offers packing-slip upload. Run that spec through the E2E host.

**Checkpoint**: both failure categories proven per gateway reason, in the API, the log and the browser.

---

## Phase 5: User Story 3 - No TCGplayer credentials in the app (P2)

**Goal**: the app runs on gateway settings alone and never reads leftover TCGplayer credentials.

**Independent test**: gateway settings with no TCGplayer keys import; TCGplayer keys with no gateway key report "not set up" and send nothing.

- [x] T017 [P] [US3] Write tests in `backend/tests/LootSingles.IntegrationTests/ImportUi/TcgplayerImportControllerTests.cs` (spec FR-005, FR-006, US3 scenarios): with `GatewayKey` blank, "Get new orders" ends as `TcgplayerNotConfigured` with today's message and the stand-in gateway records 0 requests; the same with `PublicKey`, `PrivateKey` and `AccessToken` set to fake values; with only the gateway settings (no TCGplayer keys anywhere) the import succeeds. Run them red first where they can fail (the leftover-keys case), then confirm green; anything still failing is fixed in `TcgplayerOptions.cs` / `TcgplayerOrderFeed.cs`.
- [x] T018 [US3] Write a failing test in `backend/tests/LootSingles.IntegrationTests/Configuration/DeploymentConfigurationTests.cs` asserting that no checked-in file (`appsettings*.json`, workflow files, infra templates already scanned by this class) sets `Tcgplayer:PublicKey`, `PrivateKey`, `AccessToken`, `BaseUrl`, `CallsPerMinute` or `GatewayKey`, and that `appsettings.json` sets `Tcgplayer:GatewayUrl` to an https URL; extend the class's existing credential-pattern checks to `GatewayKey`. Make it pass (expected: already true after T007).

---

## Phase 6: User Story 4 - Local development and tests stay synthetic (P2)

**Goal**: Development and E2E import the synthetic orders through the same gateway request path, with nothing leaving the machine.

**Independent test**: the Development host imports the synthetic set and every recorded request carries the synthetic gateway key and `interactive`.

- [x] T019 [P] [US4] Write a test (in the existing test that boots the API in Development for 021, e.g. `backend/tests/LootSingles.IntegrationTests/Import/SyntheticTcgplayerSourceTests.cs`) asserting that in Development the TCGplayer client's base address is the synthetic host, that the configured `GatewayUrl`/`GatewayKey` from other sources are overridden (set them to a fake real-looking value and show requests still go to the synthetic host), and that every recorded request carries `synthetic-gateway-key` and `interactive` (spec FR-011, FR-012). Fix `backend/src/LootSingles.Api/Program.cs` if anything fails.
- [x] T020 [US4] Run the whole Playwright suite through the E2E host (memory: `--artifacts-path`), confirming the synthetic import, the outage case and T016's case pass. Record the count here. Result 2026-11-05: 41 passed (1.1 min), including the outage case and the T016 gateway-refused case.

---

## Phase 7: Polish & cross-cutting

- [x] T021 Grep the repository (excluding `specs/0**` history, `bin/`, `obj/`, `node_modules/`) for `api.tcgplayer.com`, `/token`, `PublicKey`, `PrivateKey`, `AccessToken`, `CallsPerMinute`, `TcgplayerRateLimiter`, `TcgplayerTokenCache` and `bearer`, and confirm the only hits are the human-run `specs/020-tcgplayer-api-import/probe/Authorize-Store.ps1` and historical spec text (spec SC-001). Fix any other hit test-first if it is code.
- [x] T022 Observability check (constitution XI, CLAUDE.md Definition of Done): confirm the completion entry is the only new log output, that `System.Net.Http.HttpClient.Tcgplayer` stays at `Warning` in `appsettings.json`, and that HttpClient header redaction is the default (no `RedactLoggedHeaders` override). Record the result here; no new log lines.
- [x] T023 Run `dotnet format` on the backend, then the full backend suite, `npm test` and `npm run build` in `frontend/`, and compare counts with T001 (expected: the deleted handler/limiter tests are gone, the new ones added, nothing else changed).
- [x] T024 Documentation (TDD exception): update `CLAUDE.md`'s "TCGplayer API Agreement" section (the 300/min limit and the User-Agent are now enforced by the gateway; this app holds only its gateway key; credentials live in the gateway); `specs/019-automated-deployment/contracts/deployment.md` and `specs/019-automated-deployment/quickstart.md` (secrets table: `tcgplayer-gateway-key` replaces the three `tcgplayer-*` secrets); a superseded-by-022 note at the top of `specs/020-tcgplayer-api-import/contracts/configuration.md`, `contracts/tcgplayer-upstream.md` and the credential parts of `tcgplayer-setup.md`; `backend/src/LootSingles.Infrastructure/Tcgplayer/Synthetic/Data/README.md`; and `README.md` if it lists TCGplayer settings. Add a `docs/state`-style note only if the repo has one.
- [ ] T025 [MANUAL] **Before merging to `main`** (a merge deploys to production), the owner does quickstart.md B steps 1–3: make the key and hash, register `loot-singles-fulfillment-production` with the gateway on Railway (`MaxPriority` `interactive`), and add the `tcgplayer-gateway-key` secret and `Tcgplayer__GatewayKey` setting to the production Container App.
- [ ] T026 [MANUAL] **After the merge**, the owner does quickstart.md B steps 5–6: one import on production through the gateway, then delete the three `tcgplayer-*` secrets and their settings from production (spec FR-015, SC-004).

---

## Dependencies & execution order

- T001 → T002 → T003 (Foundational) → US1.
- US1 is a chain: T004 → T005 → T006 → T007 → T008 → T009 → T010.
- US2 needs US1. T011 ∥ T013 ∥ T015 can be written together, but each is made green in order: T012 (after T011) → T014 (after T013, needs T012) → T015 green → T016 (needs T009's helper and T012).
- US3 needs US1 (T017, T018 parallel).
- US4 needs US1; T020 needs T016.
- Polish after all stories; T024 can start any time after T007. T025 before the merge; T026 after it.

## Parallel examples

- After T003: T004 can be written while reviewing the pipeline plan for T006.
- After T009: T011, T013, T017, T018 and T019 touch different test files and can be written in parallel.

## Implementation strategy

- **MVP = Phases 1–3**: the transport switch with identical results. It is shippable only with US2, because without T012 a TCGplayer credential refusal would show as a temporary outage.
- Then US2 (failure categories), US3 and US4 (mostly proofs), polish, and the two manual rollout tasks.
- subagent-driven-development: one fresh subagent per task, test first, then the spec-compliance and code-quality reviews; check each task off here as it lands.
