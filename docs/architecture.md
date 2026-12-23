# Loot Singles Fulfillment Architecture

<!-- The current shape of the system across all features. Per-feature decisions live in specs/NNN-*/spec.md (plan.md before 022). The "why" behind choices lives in docs/adr/. Update this when components or their connections change. -->

**Last updated:** 2026-12-23

## Overview

One ASP.NET Core application serves both the API and the built React app from a single origin. Orders come in from TCGplayer (API, or a packing-slip PDF as the fallback), are stored in SQL Server, then claimed, picked and packed by signed-in employees.

```mermaid
flowchart LR
    Employee --> UI[React app]
    UI --> API[ASP.NET Core API]
    API --> DB[(Azure SQL)]
    API --> TCG[TCGplayer Seller API]
    API --> Cat[Card catalogs]
```

## Components

| Component | Responsibility | Location |
|-----------|----------------|----------|
| Web app | Every employee screen, on phone and desktop | `frontend/src` (React, TypeScript, Vite) |
| API | HTTP endpoints, sign-in, hosting the web app, composition | `backend/src/LootSingles.Api` |
| Application | Use cases: import, claiming, picking, packing, deletion, employees. Defines the interfaces infrastructure implements | `backend/src/LootSingles.Application` |
| Domain | Orders, lines, picking issues, employees | `backend/src/LootSingles.Domain` |
| Infrastructure | EF Core persistence, TCGplayer client, PDF parsing, catalog providers, PIN hashing | `backend/src/LootSingles.Infrastructure` |

Project references point inward: Api → Infrastructure → Application → Domain.

## Data

EF Core migrations are in `backend/src/LootSingles.Infrastructure/Persistence/Migrations`. An order has lines, each with a pick outcome and any picking issues. A PDF-imported order also has one stored packing slip, reachable only from packing, with every retrieval logged. Deleting an order is soft, and removes its slip.

## External Integrations

| Service | Used for | Auth | Failure behavior |
|---------|----------|------|------------------|
| TCGplayer Seller API | Importing open orders, and card images for those orders | Loot's keys and store access token, from configuration | The import reports the problem; PDF upload is the fallback. Calls are throttled under the 300 per minute limit |
| Scryfall, TCGdex, Lorcast | Card images for PDF-imported orders | None | No confident match, or no answer: no image is shown |

In Development and in end-to-end tests TCGplayer is replaced by a synthetic source, so nothing leaves the machine.

## Cross-Cutting Concerns

- **Auth:** individual employee accounts with hashed PINs and lockout; an HttpOnly, SameSite=Strict session cookie. The single origin exists because of that cookie.
- **Concurrency:** claiming is exclusive and enforced by the server and database.
- **Config and secrets:** .NET user secrets locally, Container Apps settings when hosted. Never in the repo.
- **Logging:** `ILogger<T>` to stdout only, with no customer data (constitution Principle XI).
- **Error handling:** expected failures are typed results, not exceptions.

## Deployment

One container image on Azure Container Apps. A merge to `main` deploys to stage; production is a manual, approved release of an image stage already built. Details: the README's Deployment section and `specs/019-automated-deployment/quickstart.md`.

## Key Decisions

See `docs/adr/README.md`. Earlier decisions are in each feature's `research.md` and `plan.md`.
