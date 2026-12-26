# Contract: TCGplayer Configuration

> **Superseded in part by feature 022.** The app now calls Loot's TCGplayer gateway. `Tcgplayer:PublicKey`, `Tcgplayer:PrivateKey`, `Tcgplayer:AccessToken` and `Tcgplayer:BaseUrl` are no longer read; `Tcgplayer:GatewayUrl` and the secret `Tcgplayer:GatewayKey` replace them. See `specs/022-tcgplayer-gateway/contracts/configuration.md`. The rest of this contract still holds.

**Feature**: `020-tcgplayer-api-import`. Configuration section `Tcgplayer` is bound once at startup into `TcgplayerOptions`, following the `LockoutOptions` precedent of binding manually and validating by hand.

| Key | Secret? | Default | Notes |
|---|---|---|---|
| `Tcgplayer:PublicKey` | **Yes** | none | The **existing** client id. |
| `Tcgplayer:PrivateKey` | **Yes** | none | The **existing** client secret. |
| `Tcgplayer:AccessToken` | **Yes** | none | The store's **existing** access token, sent as `X-Tcg-Access-Token`. |
| `Tcgplayer:StoreKey` | No | none | Optional. When unset, resolved once with `GET /stores/self`. |
| `Tcgplayer:OrderTypes` | No | `["Normal"]` | Order type **names** that can be open (FR-004); Direct orders are not. Resolved through the manifest's `orderTypes`. `Tcgplayer__OrderTypes__0`, … |
| `Tcgplayer:CallsPerMinute` | No | `120` | Per process. Startup **fails** if the value is below 1 or above **150**, so two processes overlapping during a release can never exceed the agreement's 300, whatever is configured. |
| `Tcgplayer:PageSize` | No | `50` | Search and item paging. |
| `Tcgplayer:CollectorNumberField` | No | `Number` | The catalog `extendedData` name (research.md §6, to be verified live). |
| `Tcgplayer:RarityField` | No | `Rarity` | As above. |
| `Tcgplayer:BaseUrl` | No | `https://api.tcgplayer.com/` | Tests point this at the stub. |
| `Tcgplayer:ApiVersion` | No | `v1.39.0` | Path prefix for every API call except the token request. |

Which statuses are imported is not configuration: a manager chooses it on the Import page (`specs/023-order-types/spec.md`).

The order type list:

- is matched **exactly** (case and spacing) against the manifest each import. A configured name the manifest lacks stops the import with `tcgplayerResponseInvalid`, naming it. The import never falls back to a wider search;
- falls back to its default when the key is absent, and fails startup when the key is present but every entry is blank, so it can never be empty;
- fails startup when the key is set as a single value instead of a list (for example `Tcgplayer__OrderTypes=Normal` without `__0`), with a message naming the key and showing the list form `Tcgplayer__OrderTypes__0`. A single value is never silently ignored.

It is sent as the order search's `orderTypeIds` filter, always together with `orderStatusIds` and `pickupStatusIds` from the store's choice. Orders of a type the store has turned off are then skipped by their delivery type (contracts/tcgplayer-upstream.md).

## Configured vs not configured

- **Configured** means all three secrets are present and non-blank. If any is missing, the feature is **not configured**:
  - the app still starts;
  - PDF import works;
  - "Get new orders" returns `tcgplayerNotConfigured` without making any call.
- Development, CI and E2E have no real keys. E2E and integration tests supply **fake** values plus a stub handler.

## Where values live

| Environment | Secrets | Non-secrets |
|---|---|---|
| Local development | `dotnet user-secrets set "Tcgplayer:PublicKey" "…" --project backend/src/LootSingles.Api` (and the other two) | `appsettings.json` defaults |
| Production | Container Apps **secrets** `tcgplayer-public-key`, `tcgplayer-private-key` and `tcgplayer-access-token`, referenced by the env vars `Tcgplayer__PublicKey=secretref:tcgplayer-public-key`, etc. | Env vars, set by hand in the portal like every other setting (019 runbook) |
| Repository, tests, fixtures, logs, AI tools | **Never** | n/a |

The credential-pattern scan run by `DeploymentConfigurationTests` and the PR quality gate is extended with `PrivateKey`, `client_secret` and `X-Tcg-Access-Token` assignment patterns (FR-023, SC-008). Test code uses obviously fake values such as `fake-public-key`, built so they don't match the scan, following the 019 precedent (`ff87871`).
