# Contract: Deployment workflows and the image

**Feature**: 019 | **Date**: 2026-09-22 | **Amended**: 2026-12-23 (stage retired; a merge starts the production deploy)

The interfaces this feature exposes that are not HTTP: the container image's command line, and the
deployment workflow.

## Image command line

One image serves every purpose. `ENTRYPOINT` is `dotnet LootSingles.Api.dll` with **no `CMD`**, so
the argument selects the behaviour.

| Arguments | Behaviour | Exit |
|---|---|---|
| *(none)* | Serves HTTP on port 8080 | Runs until stopped |
| `migrate` | Applies pending EF Core migrations, logs their names, returns | `0` success, `1` failure |
| `bootstrap-admin` | Creates the first manager account (existing behaviour, unchanged) | `0` success, `1` failure |

**Guarantees**

- `migrate` is **idempotent**: running it against an up-to-date database succeeds and applies
  nothing.
- No command echoes the connection string, the identity client id, or any credential — on success or
  on failure (FR-019, FR-022). The existing `DatabaseConfigurationTests` establishes this expectation
  for the missing-connection-string case; `migrate` extends it.
- `migrate` dispatches before the HTTP pipeline is built, mirroring the existing `bootstrap-admin`
  branch in `Program.cs`. It never starts a listener.
- The image runs as a **non-root** user and contains no secret. The registry is public, so anything
  baked into the image is public.

## `deploy-production.yml`

| Aspect | Value |
|---|---|
| Trigger | Push to `main`, unless only Markdown, `docs/` or `specs/` changed; manual dispatch, refused for any other branch |
| Approval | Whatever the `production` GitHub environment requires; the workflow adds none |
| Concurrency | Group `deploy-production`, `cancel-in-progress: false` |
| Environment | `production`, branch-restricted to `main` |

**Sequence**: quality gate against the merge commit → build and push `sha-<commit>` → **record the
running image** → run the migrate job and wait → update the Container App → post-deployment check →
**on any failure, redeploy the recorded image**.

The image is recorded *before* the migration, so a failure anywhere after that point has something to
restore. Reactivating a previous revision would be simpler but does not work in single-revision mode
(research.md §12).

**Guarantees**

- A merge starts the deployment by itself, unless it changes only documentation (FR-008, SC-002).
- The quality gate runs against the merged result, which no pull request tested, and nothing is
  built or deployed unless it passes (FR-010).
- No branch other than `main` can reach production (FR-011, SC-003).
- Production runs the image built from that commit in the same run (FR-014).
- Migration completes before the new version serves traffic (FR-015).

## Post-deployment check

| Check | Proves |
|---|---|
| `GET /health` → 200 | The process started and serves HTTP |
| `GET /api/unknown` → 404 | Fallback ordering; an API route is not returning HTML |
| `GET /api/orders` → 401 | Authentication is wired and the endpoint is protected |
| `GET /` → HTML containing `id="root"` | The web build was copied into the image |
| `GET /health/database` → 200 | The **application's** identity reaches the database (FR-024) |

## Secrets contract

**There were none until feature 020.** Entra-only authentication means the connection string carries
no password, so the database and the registry need no secret:

```
Server=…;Authentication=Active Directory Managed Identity;User Id=<clientId>;Database=…
```

It is an ordinary environment variable, not a secret — no Key Vault, no GitHub secret, nothing to
rotate. Azure sign-in uses OIDC federated credentials scoped to the container app and
migrate job specifically (FR-006). The GitHub environment holds plain variables:
subscription, tenant and client ids, resource group, app and job names, and the public URL.

The bootstrap PIN is credential-shaped too, but it exists for one job run and is changed at first
sign-in (FR-032).

**Feature 022 replaced feature 020's three TCGplayer secrets with one.** The production
container app holds one Container Apps secret, the key for Loot's TCGplayer gateway. The gateway
holds the TCGplayer credentials, not this app.

| Secret | Holds | Referenced by |
|---|---|---|
| `tcgplayer-gateway-key` | production's gateway key | `Tcgplayer__GatewayKey=secretref:tcgplayer-gateway-key` |

`Tcgplayer__GatewayUrl` is a plain setting, not a secret. The secret is created by hand in the
portal and never appears in the repository, the image, a GitHub
secret or a workflow. The three old secrets (`tcgplayer-public-key`, `tcgplayer-private-key` and
`tcgplayer-access-token`) are removed at rollout. The steps are in
[`specs/022-tcgplayer-gateway/quickstart.md`](../../022-tcgplayer-gateway/quickstart.md) section B,
and the contract is `specs/022-tcgplayer-gateway/contracts/configuration.md`. Until the key is set
the app runs normally and TCGplayer import reports that it is not set up.
