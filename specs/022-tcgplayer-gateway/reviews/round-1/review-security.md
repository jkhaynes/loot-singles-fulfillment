VERDICT: PASS

## Findings
None.

## Notes
1. [Minor] `backend/src/LootSingles.Infrastructure/Tcgplayer/TcgplayerServiceCollectionExtensions.cs:43-76`: the TCGplayer client sets no primary handler outside Development, so it keeps .NET's default of following redirects. Redirects are followed below `TcgplayerGatewayHandler`, and .NET strips only `Authorization` when it follows one, so `X-Gateway-Key` would be re-sent to whatever https host a 3xx names. The comment in `TcgplayerGatewayHandler.cs` ("the key can never reach another host") and quickstart A1 therefore claim more than the code guarantees. I found no usable path today: the gateway source copies only the status, content headers and `Retry-After`, so TCGplayer's `Location` never reaches this app, and whoever controls the gateway host already receives the key. A primary handler with `AllowAutoRedirect = false`, as the gateway itself uses, would make the claim true. This is from reading the code; no redirect was run.
2. Until the owner does T026 (quickstart B6), the three old TCGplayer secrets stay in the production container app. The app no longer reads them. This is the order FR-015 asks for.

Checked, no problem found:
- Secrets: the CI credential pattern, run over the tracked files, has no match. The only gateway key in the diff is the synthetic one. The CI change widens the scan to `GatewayKey`.
- Key handling: `GatewayUrl` must be https, the key is added only for the gateway's scheme, host and port, and no new log line or exception message includes it. There is no override of HttpClient's default header redaction.
- Refusal parsing: only a known `code` is mapped to a fixed enum name. No other text from the gateway's answer is logged or shown.
- Routing: the retired key, token and `BaseUrl` settings are no longer read. Development replaces the primary handler, so no request leaves the process.
- Access: `ImportsController` still requires sign-in, and the change adds no endpoint.
- Dependencies: no project, package or Dockerfile change.
