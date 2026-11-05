# Contract: Gateway Configuration

**Feature**: `022-tcgplayer-gateway` | Research: [R7](../research.md#r7-configuration)

Amends [`specs/020-tcgplayer-api-import/contracts/configuration.md`](../../020-tcgplayer-api-import/contracts/configuration.md). Settings not listed here (`StoreKey`, `OpenOrderStatuses`, `OpenPickupStatuses`, `OrderTypes`, `PageSize`, `CollectorNumberField`, `RarityField`, `ApiVersion`) are unchanged.

## Added

| Key (JSON / environment) | Secret | Where set | Default | Rule |
|---|---|---|---|---|
| `Tcgplayer:GatewayUrl` / `Tcgplayer__GatewayUrl` | no | `appsettings.json` | `https://tcgplayer-gateway-production.up.railway.app/` | When present, an absolute `https` URL, or startup fails naming the key |
| `Tcgplayer:GatewayKey` / `Tcgplayer__GatewayKey` | **yes** | user secrets (local, normally unused), Container App secret `tcgplayer-gateway-key` → `Tcgplayer__GatewayKey=secretref:tcgplayer-gateway-key` | none | Never committed, logged or shown |

`IsConfigured` is true only when both are non-blank. When false, "Get new orders" reports "isn't set up here" and sends nothing (spec FR-005).

## Removed

| Key | What happens if it is still set |
|---|---|
| `Tcgplayer:PublicKey`, `Tcgplayer:PrivateKey`, `Tcgplayer:AccessToken` | Never read (spec FR-006). Removed from stage at rollout (spec FR-015). |
| `Tcgplayer:CallsPerMinute` | Never read; the gateway owns the limit. |
| `Tcgplayer:BaseUrl` | Never read, so a leftover TCGplayer address cannot send traffic around the gateway (spec FR-001). |

## Development and E2E (in-memory, override everything)

| Key | Value |
|---|---|
| `Tcgplayer:GatewayUrl` | `SyntheticTcgplayerHandler.BaseUrl` (`https://tcgplayer-synthetic.invalid/`) |
| `Tcgplayer:GatewayKey` | `SyntheticTcgplayerHandler.GatewayKey` (`synthetic-gateway-key`) |

The synthetic handler is the client's primary handler there, so no request leaves the process (spec FR-011).
