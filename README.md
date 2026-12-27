# Loot Singles Fulfillment

An internal fulfillment tool for **Loot Card Shop**, focused on helping employees accurately pick TCGplayer trading-card singles orders.

## Problem Being Solved

Today, pickers work from printed TCGplayer invoices. This can lead to mistakes such as:

- Wrong card
- Wrong quantity
- Missing item
- Wrong variant
- Same card pulled from the wrong set

Some of these fulfillment issues are only discovered after the order has shipped, when the customer contacts Loot.

## V1

V1 replaces the printed invoice for the **picking** portion of fulfillment with a purpose-built, responsive digital experience. At a high level, V1 provides:

- A responsive picking experience for both desktop and mobile phone
- Employee login (individual accounts)
- An order queue
- **Choose Order** and **Pick Next Order** workflows
- Exclusive order claiming, so multiple employees can pick concurrently without collisions
- Set-aware picking, grouped to match Loot's physical storage organization
- Highly prominent treatment of quantity greater than one
- Prominent variant and card detail information
- Picking issue reporting, so reality is always represented accurately
- Pick completion history
- Card imagery, shown only when confidently matched

> **No image is better than the wrong image.**

## Current Status

V1 implementation is underway, following the workflow described in [`CLAUDE.md`](CLAUDE.md). The [`specs/`](specs/) directory is the living source of truth for what's built, in progress, or planned: each feature has its own numbered folder with a specification and its tickets (a technical plan and `tasks.md` in features up to 022), which reflect its actual, real-time completion state. Merged features live on `main`; anything not yet merged is visible as an open pull request on GitHub.

## Approved Technology Stack

- Responsive Progressive Web App (PWA)
- React
- TypeScript
- ASP.NET Core Web API
- C#
- Entity Framework Core
- Azure SQL Database
- Azure Container Apps (one container serves both the API and the built web app; see Deployment)
- xUnit
- Vitest
- React Testing Library
- Playwright

## Development Setup

### Database configuration

Normal manual and hosted development uses an externally managed Azure SQL database named
`loot-singles-dev`. The application has no local database or alternate-provider fallback. Automated
tests use disposable SQL Server containers and never use this development database.

Set the required configuration in ASP.NET Core Secret Manager; replace the placeholder at the
prompt and never place the resulting value in a tracked file:

```powershell
dotnet user-secrets set "ConnectionStrings:LootSingles" "<authorized Azure SQL connection string>" --project backend/src/LootSingles.Api
```

Prefer Microsoft Entra authentication for developers and managed identity for hosted workloads so
the connection contains no password. The same key may be supplied by approved hosted configuration
or as environment variable `ConnectionStrings__LootSingles`. Missing, blank, unauthorized,
firewall-blocked, paused, or otherwise unreachable configuration fails explicitly; startup never
falls back to another database.

Use the configured value with EF Core tooling:

```powershell
dotnet ef database update --project backend/src/LootSingles.Infrastructure --startup-project backend/src/LootSingles.Api
```

### Local ports: development and end-to-end are separate

The two stacks are deliberately isolated so the Playwright suite can run while you are doing
manual testing — separate servers and separate databases, nothing shared:

| Stack | API | Web | Database |
|---|---|---|---|
| Development (`scripts/start-dev.ps1`) | 7166 (https) and 5098 (http) | 5173 | Your configured Azure SQL |
| End-to-end (`npx playwright test`) | 5199 (`LootSingles.E2EHost`) | 5174 | Disposable SQL Server container |

The E2E stack starts and seeds itself, so run the suite without starting anything first. It never
reuses a dev server: if 5174 is already taken the run fails rather than silently proxying to the
development API.

### Bootstrap the first Manager/Admin

An empty database has no default credentials. Configure the first manager through temporary Secret
Manager values, run the one-shot command, and then remove the PIN secret:

```powershell
dotnet user-secrets set "BootstrapAdmin:Username" "manager" --project backend/src/LootSingles.Api
dotnet user-secrets set "BootstrapAdmin:DisplayName" "Fulfillment Manager" --project backend/src/LootSingles.Api
dotnet user-secrets set "BootstrapAdmin:Pin" "<4-digit PIN>" --project backend/src/LootSingles.Api

dotnet run --project backend/src/LootSingles.Api -- bootstrap-admin

dotnet user-secrets remove "BootstrapAdmin:Username" --project backend/src/LootSingles.Api
dotnet user-secrets remove "BootstrapAdmin:DisplayName" --project backend/src/LootSingles.Api
dotnet user-secrets remove "BootstrapAdmin:Pin" --project backend/src/LootSingles.Api
```

The command applies pending migrations and creates one active `ManagerAdmin` only when the employee
table is empty. It exits without starting the web server. If any employee already exists, it refuses
without modifying the database; use an authenticated Manager/Admin account and the employee-management
API for all later accounts. Hosted automation may supply the same temporary values as
`BootstrapAdmin__Username`, `BootstrapAdmin__DisplayName`, and `BootstrapAdmin__Pin`, then must remove
them after a successful bootstrap. Never use a shared or well-known PIN.

### Cost-safe Azure SQL development plan

Provisioning is deliberately outside this repository and requires separate approval. Before any
approved provisioning, reverify offer availability in the target subscription and region. As of
2026-08-22, Microsoft's Azure SQL Database free offer documents a monthly allowance per eligible
database of 100,000 serverless vCore seconds, 32 GB of data storage, and 32 GB of backup storage.
Select **Auto-pause the database until next month** when the free limit is reached; do not select
continued paid usage. Monitor the portal's free-amount remaining/consumed metrics. Exhausting the
allowance makes the database unavailable until the next calendar month and is an expected
development state, not a reason to enable billing.

Keep networking default-deny. If public access is separately approved, allow only the developer's
current IP and remove it after use. Do not broadly enable access from Azure services. Prefer a
private endpoint or scoped virtual-network path for hosted access. Clients require outbound TCP
1433. Configure a Microsoft Entra administrator and grant only the required database permissions;
prefer developer Entra identity locally and managed identity when hosted.

References: [Azure SQL free offer](https://learn.microsoft.com/en-us/azure/azure-sql/database/free-offer?view=azuresql),
[free-offer FAQ](https://learn.microsoft.com/en-us/azure/azure-sql/database/free-offer-faq?view=azuresql),
[network controls](https://learn.microsoft.com/en-us/azure/azure-sql/database/network-access-controls-overview?view=azuresql),
[Microsoft Entra authentication](https://learn.microsoft.com/en-us/azure/azure-sql/database/authentication-aad-overview?view=azuresql),
and [Secret Manager](https://learn.microsoft.com/en-us/aspnet/core/security/app-secrets?view=aspnetcore-10.0).

Restore the repository-local .NET tools after cloning:

```powershell
dotnet tool restore
```

Format all backend C# code with CSharpier:

```powershell
dotnet csharpier format backend
```

Verify formatting without changing files:

```powershell
dotnet csharpier check backend
```

Format frontend TypeScript, CSS, JSON, and Markdown with Prettier:

```powershell
npm --prefix frontend run format
```

Verify frontend formatting without changing files:

```powershell
npm --prefix frontend run format:check
```

## Deployment

The app runs on Azure Container Apps in one environment, production:
https://fulfillment.lootcardshop.com. Every merge to `main` deploys to it
automatically, unless it changes only documentation (Markdown files, `docs/` or `specs/`).

One container image serves both the API and the built web app from a single address, because the
session cookie is `SameSite=Strict` and a browser will not send it to another origin (PRD §40.8,
amendment A17).

The workflows live in [`.github/workflows/`](.github/workflows/):

- `deploy-production.yml`: on a merge to `main`, runs the quality gate, builds and publishes the
  image, applies migrations, updates production, checks the live site and its database connection,
  and restores the previous image if anything fails after the migration starts.
- `pr-quality-gate.yml`: the checks every pull request must pass, reused by the production deploy.

There is no environment between a merge and the shop, so try a change locally before merging it.
Migrations must stay additive: a rollback restores the previous image, never the schema.

How to release, how everything in Azure was set up, and what to do when something breaks are in the
runbook, [`specs/019-automated-deployment/quickstart.md`](specs/019-automated-deployment/quickstart.md):
Part H covers releasing and Part F covers troubleshooting.

### Run the container locally

The same image that ships can be built and run on a developer machine with Docker:

```powershell
docker build -t loot-singles:local .
docker run --rm -p 8080:8080 -e "ConnectionStrings__LootSingles=<authorized connection string>" loot-singles:local
```

Then open http://localhost:8080. The image takes one optional argument: none serves the app,
`migrate` applies pending migrations and exits, and `bootstrap-admin` creates the first manager and
exits. `/health` answers without touching the database. `/health/database` exists only when
`HealthChecks__ExposeDatabaseEndpoint=true` is set, as it is in production.

## TCGplayer Integration

The normal way orders enter the application is TCGplayer's Seller API. An employee presses **Update orders** on the Import page. The application first checks every order it already has and takes off the ones finished or cancelled on TCGplayer, so their status is managed only there: shipping orders that are **Shipped**, **Delivered** or **Cancelled**, and pickups that are **Ready for Pickup**, **Picked Up** or **Cancelled**. It also corrects their type, customer order time and customer name. Then it pulls the store's open orders and imports the ones it does not already have. Which orders those are is chosen on the same page: shipping orders in TCGplayer's **Ready To Ship** and **Processing**, and in-store pickups in **Received**. The store starts with Ready To Ship and Received. Everyone can see the choice, only a manager can change it, and it applies from the next update. Nothing polls in the background. An API-imported order stores the customer's name, which is deleted when the order is deleted or leaves the list, and no other customer field. It stores no packing slip and no customer address, so packers print that slip from the TCGplayer seller portal, and its card images come from TCGplayer's own product data rather than a catalog provider.

Uploading TCGplayer packing-slip PDFs remains as the fallback for when the API is unavailable. A packing slip doesn't say which kind of orders it holds, so the employee chooses in-store pickup or shipping for the whole file. It parses defensively and rejects what it cannot read with confidence, and orders imported this way keep their stored slip until TCGplayer says they are finished or cancelled.

TCGplayer order data is authoritative. Both paths sit behind an import boundary, so neither is tied to the picker workflow.

Loot's API access is governed by TCGplayer's API Terms and Conditions and a signed addendum, and breaking the terms can end access. The rules every change must follow are in [`CLAUDE.md`](CLAUDE.md#tcgplayer-api-agreement). The application does not call TCGplayer directly. It calls Loot's TCGplayer gateway, which holds the TCGplayer credentials, throttles calls and identifies them. The app needs only `Tcgplayer:GatewayUrl` and the secret `Tcgplayer:GatewayKey`. Setting them up on production is in [`specs/022-tcgplayer-gateway/quickstart.md`](specs/022-tcgplayer-gateway/quickstart.md) section B.

## Card Catalog Enrichment

Current provider direction, subject to change:

| Game | Provider |
|---|---|
| Magic: The Gathering | Scryfall |
| Pokémon Trading Card Game | Pokémon TCG API |
| Disney Lorcana | Lorcast |
| One Piece Card Game | TBD |

TCGplayer order data remains authoritative. Catalog enrichment is supplemental and must never silently overwrite or override it.

## Product Owner

The Loot Card Shop owner is the Product Owner. Confirmed Product Owner decisions override earlier assumptions, including anything documented here.

## Discovery State

This project has a number of open questions documented in the PRD (see [`docs/prd/Loot_Singles_Fulfillment_PRD_v0.8.md`](docs/prd/Loot_Singles_Fulfillment_PRD_v0.8.md), Sections 41–42). These remain **unresolved** and must not be silently converted into implementation assumptions.

## Documentation

- [Product Requirements Document](docs/prd/Loot_Singles_Fulfillment_PRD_v0.8.md)
- [AI-Assisted Development Workflow](docs/development/ai-assisted-development-workflow.md)
- [`CLAUDE.md`](CLAUDE.md) — project rules for AI-assisted development
