# Quickstart: TCGplayer Calls Through the Gateway

**Feature**: `022-tcgplayer-gateway`

Section A is what the automated suites prove. Section B is the owner's rollout on stage, done by hand: no agent makes a live gateway or TCGplayer call or reads one's answer (CLAUDE.md, "TCGplayer API Agreement").

## A. Automated validation (no network)

1. Backend: `dotnet test backend/LootSingles.sln` (all green). The 022 tests prove:
   - every request goes to `GatewayUrl` with `X-Gateway-Key` and `X-Gateway-Priority: interactive`, and never carries `Authorization` (FR-001, FR-002, SC-006);
   - the key is not sent to any other host (research R8);
   - the same synthetic data imports to the same results (FR-003, SC-002);
   - each gateway refusal code lands in the right category, and the completion log names it (FR-007, FR-008, FR-014, SC-003);
   - a missing `GatewayUrl` or `GatewayKey` reports "not set up" and sends nothing (FR-005);
   - leftover `PublicKey`/`PrivateKey`/`AccessToken`/`BaseUrl` settings are ignored (FR-006, FR-001);
   - a request the gateway holds longer than 30 s is not cut off by the app (FR-009).
2. Frontend: `npm test` and `npm run build` in `frontend/` (no frontend code changes; messages are unchanged).
3. E2E: the Playwright suite, including `tcgplayer-import.spec.ts`'s outage case and its new gateway-credentials-refused case (FR-007, FR-011, FR-012).
4. Local run: start the API in Development and press **Get new orders**: the synthetic orders import, nothing leaves the machine (FR-011).

## B. Stage rollout (owner, by hand)

Do these before merging to `main`, because the merge deploys to stage. The order keeps "Get new orders" working throughout, provided steps 1–3 are done before the merge.

1. **Make the key and its hash** in PowerShell, using the block from the gateway's `docs/deploy.md`, "Compute an app-key hash". Keep the key out of chat, files and tickets.
2. **Register stage with the gateway (Railway, tcgplayer-gateway service variables)**: take the next free app number `{n}` and add
   - `Gateway__Apps__{n}__Name` = `loot-singles-fulfillment-stage`
   - `Gateway__Apps__{n}__MaxPriority` = `interactive`
   - `Gateway__Apps__{n}__KeyHashes__0` = the hash
   
   Apply so Railway redeploys; after it is active, check `/status` lists the new app (gateway `docs/deploy.md`, "Add or revoke an app key").
3. **Add the key to the stage Container App (Azure portal)**: Secrets → add `tcgplayer-gateway-key` with the key. Environment variables → add `Tcgplayer__GatewayKey` = reference secret `tcgplayer-gateway-key`. `Tcgplayer__GatewayUrl` comes from `appsettings.json`; set it only if the gateway's address changes. Saving creates a new revision still running the old image, which ignores these settings.
4. **Merge** the 022 PR to `main`; stage deploys.
5. **Check an import on stage**: press **Get new orders**. Expected: the usual results. In the gateway's logs (Railway) the requests appear under `loot-singles-fulfillment-stage` with priority `interactive`. If it reports a connection problem, the stage log's completion entry names the `GatewayRefusal` (for example `UnknownAppKey` means the key and hash don't match). Right after a gateway redeploy the gateway holds all calls for 60 s; an import then may report a temporary outage, so retry after a minute.
6. **Remove the old TCGplayer secrets from stage** (spec FR-015): delete the environment variables `Tcgplayer__PublicKey`, `Tcgplayer__PrivateKey`, `Tcgplayer__AccessToken`, then the secrets `tcgplayer-public-key`, `tcgplayer-private-key`, `tcgplayer-access-token`. Also delete `Tcgplayer__CallsPerMinute` or `Tcgplayer__BaseUrl` if either was set. Press **Get new orders** once more to confirm.
7. **Production**, when it exists: repeat steps 1–3, 5 and 6 with its own key and the name `loot-singles-fulfillment-production`.
