# Data Model: TCGplayer Calls Through the Gateway

**Feature**: `022-tcgplayer-gateway`

No database change and no migration. Nothing new is persisted; `ImportAttempt.AttemptFailureCode` keeps its existing `FailureType` values.

## TcgplayerOptions (Infrastructure, bound from `Tcgplayer`)

| Member | Change |
|---|---|
| `GatewayUrl : string?` | **Added.** Absolute `https` URL when present ([configuration.md](contracts/configuration.md)). |
| `GatewayKey : string?` | **Added.** Secret. |
| `IsConfigured` | **Changed:** `GatewayUrl` and `GatewayKey` both non-blank. |
| `PublicKey`, `PrivateKey`, `AccessToken`, `CallsPerMinute`, `MaxCallsPerMinute`, `BaseUrl` | **Removed.** |
| `StoreKey`, `OpenOrderStatuses`, `OpenPickupStatuses`, `OrderTypes`, `PageSize`, `CollectorNumberField`, `RarityField`, `ApiVersion` | Unchanged. |

## GatewayRefusal (Application, enum)

The gateway's fixed refusal reasons, as typed values (research R4). Lives next to `TcgplayerFeedFailure` in `ITcgplayerOrderFeed.cs`, because the import service hands it to the completion log.

`UnknownAppKey`, `PathNotAllowed`, `PriorityNotAllowed`, `QueueFull`, `QueueTimeout`, `ShuttingDown`, `TcgplayerUnreachable`, `TcgplayerAuthRefused`.

Mapping from the gateway's wire `code` and to `TcgplayerFeedFailure`: [gateway-calls.md](contracts/gateway-calls.md#answers--feed-failure). The wire-name table lives in Infrastructure only.

## TcgplayerFeedException (Application)

| Member | Change |
|---|---|
| `GatewayRefusal? GatewayRefusal` | **Added**, optional constructor argument, null when the failure did not come from a gateway refusal. |

## TcgplayerCallCounter (Infrastructure, singleton)

Replaces `TcgplayerRateLimiter`'s count. `long Count`; `void Increment()`. Feeds `ITcgplayerOrderFeed.CallCount` (research R6).

## Removed types

`TcgplayerAuthenticationHandler`, `TcgplayerTokenCache` (and `TcgplayerRequestSender`), `TcgplayerRateLimiter`, `TcgplayerRateLimitHandler`, the synthetic `token.json` fixture and `/token` route.
