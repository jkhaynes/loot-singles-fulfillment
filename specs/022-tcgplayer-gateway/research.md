# Research: TCGplayer Calls Through the Gateway

**Feature**: `022-tcgplayer-gateway` | [spec.md](spec.md) | [plan.md](plan.md)

All findings come from reading the gateway's source and specs (`tcgplayer-gateway` repo, features 001–003) and this repo's code. No live gateway or TCGplayer call was made, and none is needed.

## R1. The gateway's contract, as far as this app is concerned

- **Request**: `GET {gateway}/{the path and query this app sends today}`. The version prefix (`/v1.39.0/...`) is accepted and forwarded unchanged, so the client keeps `Tcgplayer:ApiVersion` and its relative paths.
- **Headers**: `X-Gateway-Key: <app key>` (required), `X-Gateway-Priority: interactive` (optional; the default is `background`). The gateway forwards only `Accept` and `Accept-Encoding`; it drops `Authorization`, `User-Agent` and everything else.
- **Allowlist**: all 7 requests the import makes are on the gateway's 64-template GET allowlist: `stores/self`, `stores/{key}/orders/manifest`, `stores/{key}/orders`, `stores/{key}/orders/{numbers}`, `stores/{key}/orders/{n}/items`, `catalog/skus/{ids}`, `catalog/products/{ids}`. The token request (`POST /token`) is not, and goes away.
- **Answers**: TCGplayer's own status, body and content headers pass through unchanged. A TCGplayer 401 is retried once by the gateway with a new token; a second 401 becomes the gateway's `tcgplayer_auth_refused`.
- **Gateway refusals**: `application/problem+json`, camelCase, with a `code`:

| Code | Status | Meaning |
|---|---|---|
| `unknown_app_key` | 401 | Key missing, empty or unknown |
| `path_not_allowed` | 403 | Not GET, or path not on the allowlist |
| `priority_not_allowed` | 403 | Priority above the app's maximum |
| `queue_full` | 503 | Too many of this app's requests waiting |
| `queue_timeout` | 503 | Not sent within 30 s (interactive) |
| `shutting_down` | 503 | Gateway stopping for a redeploy (feature 003) |
| `tcgplayer_unreachable` | 502 | Network error or no answer within 30 s per attempt |
| `tcgplayer_auth_refused` | 503 | TCGplayer refused the gateway's credentials, or 401 twice |

  `detail` never holds a path, key, token or TCGplayer body, but this app does not read it anyway (R4).

## R2. Who owns what after the switch

- **Decision**: The gateway owns the TCGplayer keys, store access token, bearer token, the account-wide call limit (270/min, paced) and the User-Agent TCGplayer sees. This app removes its token cache, auth handler, rate limiter and the three TCGplayer secrets.
- **Rationale**: Spec FR-006 and the amended 020 FR-020/021/022. The gateway drops `Authorization` anyway, so a token here would be dead weight; a second limiter here would only slow a large import below what the account allows.
- **Alternatives considered**: Keep the local limiter as a second line of defence. Rejected: the gateway is the one budget for every Loot app, and a 200-order backlog (about 210 calls) would wait an extra minute for no gain. Keep the auth handler for "no-gateway" fallback. Rejected: FR-001 forbids any direct path.

## R3. Interactive priority on every request

- **Decision**: Every request carries `X-Gateway-Priority: interactive`.
- **Rationale**: The only trigger is an employee pressing "Get new orders" (020 FR-002). The app is registered with `MaxPriority interactive`.
- **Alternatives**: Background for the bulk calls (items, catalog). Rejected: the employee is waiting for all of them; background could wait up to 5 minutes.

## R4. Mapping gateway refusals to the existing failure categories

- **Decision**: `TcgplayerApiClient` reads the `code` from a non-success answer whose `Content-Type` is `application/problem+json`, bounded to a small body, and maps it:
  - `unknown_app_key`, `path_not_allowed`, `priority_not_allowed`, `tcgplayer_auth_refused` → `AccessRefused`
  - `queue_full`, `queue_timeout`, `shutting_down`, `tcgplayer_unreachable` → `Unavailable`
  - any other or no code → today's status mapping (401/403 refused; 429 and 5xx unavailable; otherwise invalid).
- **Rationale**: Spec FR-007/FR-008. The status alone puts `tcgplayer_auth_refused` (503) on the wrong side. Typed mapping, not message text (constitution IX, XII).
- **Why the code is safe to keep**: only codes in the fixed table above are kept, as a `GatewayRefusal` enum value. An unknown code is not carried, so nothing the gateway sends can reach a log as free text (spec FR-010, FR-014).
- **Alternatives**: map by status only. Rejected for the reason above.

## R5. The attempt timeout

- **Decision**: Raise `TcgplayerAttemptTimeoutHandler.AttemptTimeout` from 30 s to **125 s**.
- **Rationale**: Spec FR-009. The gateway's longest legitimate interactive answer is 30 s queue + 30 s attempt + (rare) 30 s retry wait + 30 s retry = 120 s; it always answers within that, so 125 s never cuts it off and still bounds a hung connection. There is no local limiter wait any more, so the handler can sit anywhere in the pipeline; it stays innermost.
- **Alternatives**: 65 s (queue + one attempt). Rejected: it would report a failure while the gateway is still finishing a 401 retry that might succeed.

## R6. Counting calls for the completion log

- **Decision**: A singleton `TcgplayerCallCounter` replaces `TcgplayerRateLimiter.CallCount`; the gateway handler increments it once per request sent to the gateway. `ITcgplayerOrderFeed.CallCount` keeps its meaning (requests this process sent for TCGplayer data), minus token requests, which no longer exist.
- **Rationale**: 020 FR-025's `CallCount` stays in the completion entry with no change to the log shape.

## R7. Configuration

- **Decision**: In the existing `Tcgplayer` section, `BaseUrl` is replaced by `GatewayUrl` (committed default `https://tcgplayer-gateway-production.up.railway.app/` in `appsettings.json`) and the secret `GatewayKey` is added. `PublicKey`, `PrivateKey`, `AccessToken` and `CallsPerMinute` are removed from the options and never read. `IsConfigured` is true only when both `GatewayUrl` and `GatewayKey` are present.
- **Rationale**: The business settings (statuses, page size, field names, API version, store key) stay where 020 put them. A new name (`GatewayUrl`) instead of reusing `BaseUrl` means a leftover `Tcgplayer__BaseUrl=https://api.tcgplayer.com/` setting can never send traffic to TCGplayer directly (FR-001). The URL is not a secret; the key is.
- **Validation at startup**: `GatewayUrl`, when present, must be an absolute `https` URL, or startup fails naming the key. A leftover TCGplayer secret is ignored, not an error, so removing it (FR-015) can happen after the deploy.
- **Alternatives**: a new `TcgplayerGateway` section. Rejected: splits one integration's settings across two sections for no gain.

## R8. Keeping the key on the gateway only

- **Decision**: The gateway handler sets `X-Gateway-Key` and the priority only on requests whose scheme, host and port match `GatewayUrl`, the same guard the auth handler applies today. The client also doesn't follow redirects (added 2026-12-26 from the round 1 security review), because .NET would re-send the key to the redirect's host, below that guard.
- **Rationale**: the key can never leak to another host. `System.Net.Http.HttpClient.Tcgplayer` stays at `Warning`, and .NET redacts logged header values by default, so the key never reaches a log.

## R9. Synthetic data and the E2E host

- **Decision**: `SyntheticTcgplayerHandler` stands in for the gateway: it drops its `/token` route and `token.json`, records `X-Gateway-Key` and `X-Gateway-Priority` on each request, and answers `401 unknown_app_key` (problem+json) when the key differs from its expected synthetic key. Program.cs (Development) and the E2E host set `GatewayUrl` to the synthetic base URL and `GatewayKey` to an obviously fake value.
- **Rationale**: FR-011, FR-012. The real gateway handler runs in front of the synthetic one, so every local run and test proves the key and priority are sent.
- **E2E**: the existing outage header gains a second value that answers a gateway `tcgplayer_auth_refused`, so Playwright covers the connection-problem message through the gateway.

## R10. Employee-facing messages

- **Decision**: Unchanged. The two categories and their texts stay as 020 wrote them ("Couldn't reach TCGplayer…", "TCGplayer refused the store's connection. A manager needs to check the TCGplayer API setup…").
- **Rationale**: Spec FR-007/FR-008 keep the categories; the manager checks the setup either way and the log names the gateway reason (FR-014). No frontend change.
