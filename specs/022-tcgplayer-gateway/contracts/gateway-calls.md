# Contract: This App → TCGplayer Gateway

**Feature**: `022-tcgplayer-gateway` | Research: [R1](../research.md#r1-the-gateways-contract-as-far-as-this-app-is-concerned), [R4](../research.md#r4-mapping-gateway-refusals-to-the-existing-failure-categories)

Replaces the "token" call (#1) and the transport of calls #2–#8 in [`specs/020-tcgplayer-api-import/contracts/tcgplayer-upstream.md`](../../020-tcgplayer-api-import/contracts/tcgplayer-upstream.md). What the calls ask for, their paging and what is read from the answers are unchanged (spec FR-003). The gateway's own contract is `tcgplayer-gateway/specs/001-prioritized-pass-through/contracts/gateway-http.md`.

## Every request

```http
GET {Tcgplayer:GatewayUrl}{Tcgplayer:ApiVersion}/{020 call path}?{020 call query} HTTP/1.1
X-Gateway-Key: {Tcgplayer:GatewayKey}
X-Gateway-Priority: interactive
User-Agent: LootSinglesFulfillment/{version} (Loot Investments LLC)
Accept: application/json
```

- Only `GET`. No `Authorization`, no `X-Tcg-Access-Token`, no `POST /token`.
- `X-Gateway-Key` and `X-Gateway-Priority` are set only when the request's scheme, host and port equal `GatewayUrl`'s.
- The `User-Agent` reaches the gateway only; the gateway drops it and sends its own to TCGplayer (amended 020 FR-022).
- Each request counts once in `TcgplayerCallCounter` when sent.
- Each attempt is bounded to **125 s**, response body included ([R5](../research.md#r5-the-attempt-timeout)).

## The 7 calls (unchanged paths, all on the gateway allowlist)

| 020 call | Path | Gateway template |
|---|---|---|
| #2 store key | `stores/self` | `/stores/self` |
| #3 manifest | `stores/{storeKey}/orders/manifest` | `/stores/{storeKey}/orders/manifest` |
| #4 search | `stores/{storeKey}/orders?orderStatusIds=…&pickupStatusIds=…&orderTypeIds=…&offset=…&limit=…` | `/stores/{storeKey}/orders` |
| #5 details | `stores/{storeKey}/orders/{n1,n2,…}` | `/stores/{storeKey}/orders/{orderNumbers}` |
| #6 items | `stores/{storeKey}/orders/{n}/items?includeItemDetails=true&offset=…&limit=…` | `/stores/{storeKey}/orders/{orderNumber}/items` |
| #7 SKUs | `catalog/skus/{ids}` | `/catalog/skus/{skuIds}` |
| #8 products | `catalog/products/{ids}?getExtendedFields=true` | `/catalog/products/{productIds}` |

## Answers → feed failure

First match wins.

| Answer | `TcgplayerFeedFailure` | `GatewayRefusal` logged |
|---|---|---|
| 2xx | none (body read as today) | – |
| 404 on #7 / #8 | none (empty results, as today) | – |
| problem+json `code` `unknown_app_key` | `AccessRefused` | `UnknownAppKey` |
| problem+json `code` `path_not_allowed` | `AccessRefused` | `PathNotAllowed` |
| problem+json `code` `priority_not_allowed` | `AccessRefused` | `PriorityNotAllowed` |
| problem+json `code` `tcgplayer_auth_refused` | `AccessRefused` | `TcgplayerAuthRefused` |
| problem+json `code` `queue_full` | `Unavailable` | `QueueFull` |
| problem+json `code` `queue_timeout` | `Unavailable` | `QueueTimeout` |
| problem+json `code` `shutting_down` | `Unavailable` | `ShuttingDown` |
| problem+json `code` `tcgplayer_unreachable` | `Unavailable` | `TcgplayerUnreachable` |
| 401, 403 (TCGplayer's own, or a problem with no known code) | `AccessRefused` | – |
| 429, 5xx (as above) | `Unavailable` | – |
| other non-2xx | `ResponseInvalid` | – |
| network error, or no complete answer within 125 s | `Unavailable` | – |

- The problem body is read only when `Content-Type` is `application/problem+json`, at most 4 KB, and only its `code` member. A body that can't be read falls through to the status rows. No other member is read, kept or logged.
- `GatewayRefusal` travels on `TcgplayerFeedException` and appears in the attempt's completion log entry as `GatewayRefusal={GatewayRefusal}` (spec FR-014). It is not stored in the database or shown to employees.
